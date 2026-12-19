"""The redesigned Drive Test dashboard (UEP-45): the essentials only.

* Totals are counted in sites and هدف villages.
* Pending = on air − DT done = not started + ongoing + problematic.
* The province and contractor filters narrow, and a contractor account only
  ever sees its own sites, whatever it asks for.
* A past year rebuilds on air / done from their dates and flags the status
  split as today only.
* The drill panel's sections add up to the selection.

Run with:  cd backend && pytest tests/test_dt_dashboard.py -q
"""
import os
import sys

import pytest

os.environ["DATABASE_URL"] = "sqlite:////tmp/uep_dt_dashboard_pytest.db"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON  # noqa: E402

_pg.JSONB = JSON

from datetime import date, datetime, timezone  # noqa: E402

from fastapi.testclient import TestClient  # noqa: E402

from app.core import jalali  # noqa: E402
from app.core.database import SessionLocal  # noqa: E402
from tests.conftest import create_schema, login_form  # noqa: E402
from tests.test_dt_breakdowns import _make_user  # noqa: E402

URL = "/api/v1/drive-test/dashboard"
ONAIR = "راه_اندازی_دائم"
TARGET = "هدف"


@pytest.fixture(scope="module")
def client():
    if os.path.exists("/tmp/uep_dt_dashboard_pytest.db"):
        os.remove("/tmp/uep_dt_dashboard_pytest.db")
    create_schema()
    from app.main import app

    with TestClient(app) as c:
        yield c


def _login(client):
    r = client.post("/api/v1/auth/login", data=login_form(client))
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.cookies['uep_session']}"}


@pytest.fixture(scope="module")
def world(client):
    """Two provinces, two contractors, every state, and villages that are not
    all هدف so the village count has something to leave out."""
    from app.models.reference import Contractor, Province
    from app.models.workitem import Assignment, Site, Village, WorkItem

    admin = _login(client)
    db = SessionLocal()
    alfa = Contractor(name="Alfa DT", type="drive_test", active=True)
    beta = Contractor(name="Beta DT", type="drive_test", active=True)
    kerman, yazd = Province(name="Kerman"), Province(name="Yazd")
    db.add_all([alfa, beta, kerman, yazd])
    db.flush()
    sk = Site(site_code="DB-K", province_id=kerman.id)
    sy = Site(site_code="DB-Y", province_id=yazd.id)
    db.add_all([sk, sy])
    db.flush()

    old = date(2021, 6, 1)  # Khordad 1400
    recent = jalali.tehran_today()

    def item(site, tag, *, dt=None, stage="New", villages=1, contractor=None,
             launch=recent, dt_date=None):
        wi = WorkItem(site_id=site.id, site_type=tag, last_stage=ONAIR, current_stage=stage,
                      dt_status=dt, dt_sc_contractor_id=contractor,
                      launch_date_gregorian=launch, dt_date_gregorian=dt_date,
                      dt_problem_category="Parked" if dt == "Problematic" else None)
        db.add(wi)
        db.flush()
        for n in range(villages):
            db.add(Village(work_item_id=wi.id, village_code=f"{tag}-{n}",
                           target_classification=TARGET))
        db.add(Village(work_item_id=wi.id, village_code=f"{tag}-sat",
                       target_classification="اقماری"))  # never counted
        return wi

    item(sk, "done-old", dt="Done", villages=2, contractor=alfa.id, launch=old, dt_date=old)
    item(sk, "pending-old", villages=3, contractor=alfa.id, launch=old)
    item(sk, "ongoing", dt="Ongoing", villages=1, contractor=alfa.id)
    item(sy, "problem", dt="Problematic", villages=2, contractor=beta.id)
    item(sy, "not-started", villages=1)
    held = item(sy, "beta-held", dt="Ongoing", villages=1)
    db.add(Assignment(work_item_id=held.id, assignment_type="official", contractor_id=beta.id,
                      assigned_at=datetime(2024, 6, 1, tzinfo=timezone.utc), is_active=True))
    db.commit()
    ids = {"alfa": alfa.id, "beta": beta.id, "kerman": kerman.id}
    db.close()
    return {
        "admin": admin,
        "alfa_user": _make_user(client, admin, "dash_alfa", "Contractor", ids["alfa"]),
        **ids,
    }


def _get(client, headers, **params):
    r = client.get(URL, headers=headers, params=params)
    assert r.status_code == 200, r.text
    return r.json()


def test_totals_in_sites_and_villages(client, world):
    t = _get(client, world["admin"])["totals"]
    assert t["on_air"] == {"sites": 6, "villages": 10}
    assert t["dt_done"] == {"sites": 1, "villages": 2}
    assert t["pending"] == {"sites": 5, "villages": 8}


def test_pending_is_not_started_plus_ongoing_plus_problematic(client, world):
    body = _get(client, world["admin"])
    t = body["totals"]
    for unit in ("sites", "villages"):
        parts = t["not_started"][unit] + t["ongoing"][unit] + t["problematic"][unit]
        assert parts == t["pending"][unit] == t["on_air"][unit] - t["dt_done"][unit]
        assert sum(s[unit] for s in body["pending"]["states"].values()) == t["pending"][unit]
        aged = sum(row["counts"][k][unit] for row in body["pending"]["ages"] for k in ("ns", "og", "pr"))
        assert aged == t["pending"][unit]


def test_province_and_contractor_filters(client, world):
    kerman = _get(client, world["admin"], province_id=world["kerman"])["totals"]
    assert kerman["on_air"]["sites"] == 3
    beta = _get(client, world["admin"], contractor_id=world["beta"])["totals"]
    assert beta["on_air"] == {"sites": 2, "villages": 3}


def test_a_contractor_sees_only_its_own_sites(client, world):
    body = _get(client, world["alfa_user"], contractor_id=world["beta"])
    assert body["contractor_id"] == world["alfa"]
    assert body["totals"]["on_air"]["sites"] == 3
    assert [c["id"] for c in body["contractors"]] == [world["alfa"]]


def test_a_past_year_is_rebuilt_from_dates_and_flags_the_split(client, world):
    body = _get(client, world["admin"], year="1400")
    assert body["status_today_only"] is True and body["as_of_today"] is False
    assert body["totals"]["on_air"]["sites"] == 2
    assert body["totals"]["dt_done"]["sites"] == 1
    khordad = next(p for p in body["periods"] if p["month"] == 3)
    assert khordad["on_air"]["sites"] == 2 and khordad["dt_done"]["sites"] == 1
    assert _get(client, world["admin"], year="all")["periods"][0]["label"] == "1397"
    assert client.get(URL, headers=world["admin"], params={"year": "1300"}).status_code == 422


def test_drill_sections_add_up(client, world):
    r = client.get(f"{URL}/drill", headers=world["admin"], params={"root": "pending"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["count"]["sites"] == 5
    for section in body["sections"]:
        assert sum(row["sites"] for row in section["rows"]) == 5, section["key"]
    r = client.get(f"{URL}/drill", headers=world["admin"],
                   params={"root": "pending", "f": ["state:pr"]})
    assert r.json()["count"] == {"sites": 1, "villages": 2}
    assert r.json()["sections"][0]["key"] == "category"


def test_drill_on_air_and_ongoing_sections(client, world):
    """UEP-51: On air breaks down by province only; Ongoing has no stage split."""
    r = client.get(f"{URL}/drill", headers=world["admin"], params={"root": "onair"})
    assert [s["key"] for s in r.json()["sections"]] == ["province"]
    r = client.get(f"{URL}/drill", headers=world["admin"],
                   params={"root": "pending", "f": ["state:og"]})
    keys = [s["key"] for s in r.json()["sections"]]
    assert "stage" not in keys and "province" in keys


def test_open_month_pending_at_end_matches_the_pending_tile(client, world):
    """A site done with no DT date, or on air with no launch date, is in the
    opening balance, so the open month ends on the Pending tile (Bugs.docx)."""
    from app.models.workitem import Site, WorkItem

    db = SessionLocal()
    site = db.query(Site).filter_by(site_code="DB-K").one()
    db.add_all([
        *(WorkItem(site_id=site.id, site_type=f"done-undated-{n}", last_stage=ONAIR,
                   current_stage="New", dt_status="Done",
                   launch_date_gregorian=jalali.tehran_today()) for n in range(2)),
        WorkItem(site_id=site.id, site_type="launch-undated", last_stage=ONAIR, current_stage="New"),
    ])
    db.commit()
    db.close()
    for year in (None, "all"):
        body = _get(client, world["admin"], **({"year": year} if year else {}))
        open_period = next(p for p in body["periods"] if p["is_open"])
        assert open_period["pending_end"] == body["totals"]["pending"], year


def _export_rows(client, headers, **params):
    """The data rows of a panel export (the table starts under row 5)."""
    import io

    from openpyxl import load_workbook

    r = client.get(f"{URL}/drill/export", headers=headers, params=params)
    assert r.status_code == 200, r.text
    ws = load_workbook(io.BytesIO(r.content)).active
    return ws["A2"].value, [row for row in ws.iter_rows(min_row=6, values_only=True) if row[0]]


def test_drill_export_holds_exactly_the_panel_selection(client, world):
    """Bug 19 Dec 2026: the DT done export wrote every done site (47) while the
    month chart showed 18. The export now follows the panel: year, month and
    every breadcrumb filter."""
    from app.models.workitem import Site, WorkItem

    db = SessionLocal()
    site = db.query(Site).filter_by(site_code="DB-Y").one()
    today = jalali.tehran_today()
    db.add_all([
        WorkItem(site_id=site.id, site_type=f"done-now-{n}", last_stage=ONAIR, current_stage="New",
                 dt_status="Done", launch_date_gregorian=today, dt_date_gregorian=today)
        for n in range(3)
    ])
    db.commit()
    db.close()
    y, m = jalali.current_shamsi_period()
    month = f"{y}-{m:02d}"

    cases = [
        {"root": "dtdone"},
        {"root": "dtdone", "f": [f"year_tested:{y}"]},
        {"root": "dtdone", "f": [f"dt_month:{month}"]},
        {"root": "dtdone", "year": "1400"},
        {"root": "pending", "f": ["state:pr"]},
        {"root": "dtdone", "province_id": world["kerman"]},
    ]
    for params in cases:
        drill = client.get(f"{URL}/drill", headers=world["admin"], params=params).json()
        _, rows = _export_rows(client, world["admin"], **params)
        assert len(rows) == drill["count"]["sites"], params

    described, rows = _export_rows(client, world["admin"], root="dtdone", f=[f"dt_month:{month}"])
    assert len(rows) == 3
    assert described.startswith("DT done › Done in ")


def test_year_tested_is_drillable_and_not_repeated(client, world):
    body = client.get(f"{URL}/drill", headers=world["admin"], params={"root": "dtdone"}).json()
    section = next(s for s in body["sections"] if s["key"] == "year_tested")
    assert section["drillable"] is True
    year = section["rows"][0]["key"]
    narrowed = client.get(f"{URL}/drill", headers=world["admin"],
                          params={"root": "dtdone", "f": [f"year_tested:{year}"]}).json()
    assert "year_tested" not in [s["key"] for s in narrowed["sections"]]
    assert narrowed["count"]["sites"] == section["rows"][0]["sites"]


def test_drill_export_refuses_unknown_filters(client, world):
    r = client.get(f"{URL}/drill/export", headers=world["admin"], params={"root": "dtdone", "f": ["nope:1"]})
    assert r.status_code == 422
