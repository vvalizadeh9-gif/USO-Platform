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


def test_ongoing_sites_by_the_contractor_that_has_them(client, world):
    pending = _get(client, world["admin"])["pending"]
    assert [(c["id"], c["name"], c["sites"], c["villages"]) for c in pending["contractors"]] == [
        (world["alfa"], "Alfa DT", 1, 1), (world["beta"], "Beta DT", 1, 1),
    ]
    for contractor in pending["contractors"]:
        waited = sum(row["counts"][f"og:{contractor['id']}"]["sites"] for row in pending["ages"])
        assert waited == contractor["sites"]
        panel = client.get(f"{URL}/drill", headers=world["admin"], params={
            "root": "pending", "f": ["state:og", f"contractor:{contractor['id']}"]}).json()
        assert panel["count"]["sites"] == contractor["sites"]
    own = _get(client, world["alfa_user"])["pending"]["contractors"]
    assert [c["id"] for c in own] == [world["alfa"]]


def test_says_when_the_data_came_in(client, world):
    from app.models.acceptance import CpmImportBatch

    assert "data_from" in _get(client, world["admin"])
    with SessionLocal() as db:
        db.add(CpmImportBatch(filename="cpm.xlsx", created_at=datetime(2026, 12, 9, 4, 30, tzinfo=timezone.utc)))
        db.commit()
    assert _get(client, world["admin"])["data_from"].startswith("2026-12-09T04:30")


def test_the_sites_of_an_on_air_month_match_the_chart(client, world):
    body = _get(client, world["admin"])
    period = next(p for p in body["periods"] if p["is_open"])
    params = {"root": "onair", "f": [f"on_air_month:{period['year']}-{period['month']:02d}"]}
    panel = client.get(f"{URL}/drill", headers=world["admin"], params=params).json()
    assert panel["count"] == period["on_air"]
    assert client.get(f"{URL}/drill/export", headers=world["admin"], params=params).status_code == 200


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


def test_a_contractor_counts_from_the_assignment_and_never_reads_on_air(client, world):
    assert _get(client, world["alfa_user"])["counted_from"] == "assignment"
    assert _get(client, world["admin"])["counted_from"] == "on_air"
    r = client.get(f"{URL}/drill", headers=world["alfa_user"], params={"root": "onair"})
    assert r.status_code == 200, r.text
    assert "on air" not in r.text.lower()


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
    assert [s["key"] for s in r.json()["sections"]][:2] == ["province", "category"]


@pytest.mark.parametrize("who", ["admin", "alfa_user"])
def test_drill_names_the_sites_longest_wait_first(client, world, who):
    """Whoever opens a figure sees its site IDs, pending ones by their wait."""
    r = client.get(f"{URL}/drill", headers=world[who], params={"root": "pending"})
    body = r.json()
    assert len(body["sites"]) == body["count"]["sites"] > 0
    assert all(site["site_code"] and site["state"] != "dn" for site in body["sites"])
    days = [site["days"] for site in body["sites"] if site["days"] is not None]
    assert days == sorted(days, reverse=True)


def test_drill_names_drive_tested_sites_latest_first(client, world):
    sites = client.get(f"{URL}/drill", headers=world["admin"], params={"root": "dtdone"}).json()["sites"]
    tested = [site["tested_on"] for site in sites if site["tested_on"]]
    assert tested and tested == sorted(tested, reverse=True)
    assert all(site["days"] is None for site in sites)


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
    assert described.startswith("Drive-tested › Done in ")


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


# ---------------------------------------------------------------- the basket (UEP-74)
#
# Every case is a site of 1403 held by Gamma or Delta, so the months are whole
# and closed whatever day the suite runs; the open month is checked apart.
def _day(month, day, year=1403):
    return jalali.from_shamsi_date(year, month, day)


@pytest.fixture(scope="module")
def basket(client, world):
    from app.models.reference import Contractor, Province
    from app.models.workitem import Assignment, Site, Village, WorkItem

    db = SessionLocal()
    gamma = Contractor(name="Gamma DT", type="drive_test", active=True)
    delta = Contractor(name="Delta DT", type="drive_test", active=True)
    gilan = Province(name="Gilan")
    db.add_all([gamma, delta, gilan])
    db.flush()
    site = Site(site_code="DB-BASKET", province_id=gilan.id)
    db.add(site)
    db.flush()

    def item(tag, *given, cpm=None, launch=None, tested=None, done=None, live=-1, villages=1):
        """``given``: (contractor, day) in order; ``live`` indexes the active one."""
        done = tested is not None if done is None else done
        wi = WorkItem(site_id=site.id, site_type=tag, last_stage=ONAIR, current_stage="New",
                      dt_status="Done" if done else "Ongoing", dt_date_gregorian=tested,
                      dt_sc_contractor_id=cpm and cpm.id, launch_date_gregorian=launch)
        db.add(wi)
        db.flush()
        for n in range(villages):
            db.add(Village(work_item_id=wi.id, village_code=f"{tag}-{n}", target_classification=TARGET))
        for i, (who, day) in enumerate(given):
            db.add(Assignment(
                work_item_id=wi.id, assignment_type="official", contractor_id=who.id,
                assigned_at=datetime(day.year, day.month, day.day, 9, tzinfo=timezone.utc),
                is_active=live is not None and i == live % len(given),
            ))

    launched = _day(1, 5)
    item("reassigned", (gamma, _day(2, 10)), (delta, _day(5, 3)), launch=launched, villages=3)
    item("new-round", (gamma, _day(2, 10)), (gamma, _day(4, 3)), launch=launched)
    item("undated", cpm=gamma, launch=_day(3, 12), tested=_day(6, 20))
    item("no-dates", cpm=gamma)
    item("first-day", (gamma, _day(2, 4)), launch=launched, tested=_day(7, 1))
    item("last-day", (gamma, _day(2, 4)), launch=launched, tested=_day(7, 30))
    item("same-day", (gamma, _day(9, 9)), launch=launched, tested=_day(9, 9))
    item("recorded-late", (gamma, _day(11, 2)), launch=_day(8, 1), tested=_day(10, 15))
    item("tested-then-given", (gamma, _day(2, 4)), (delta, _day(12, 1)), launch=launched, tested=_day(8, 8))
    item("undone-import", (gamma, _day(3, 3)), (delta, _day(4, 4)), launch=launched, live=0)
    item("withdrawn", (gamma, _day(3, 3)), launch=launched, live=None)
    item("done-undated", (gamma, _day(3, 3)), launch=launched, done=True)
    db.commit()
    ids = {"gamma": gamma.id, "delta": delta.id, "gilan": gilan.id}
    db.close()
    return {
        **ids,
        "gamma_user": _make_user(client, world["admin"], "dash_gamma", "Contractor", ids["gamma"]),
    }


def _baskets(body, unit="sites"):
    return [{k: v[unit] for k, v in p["basket"].items()} for p in body["periods"]]


@pytest.mark.parametrize("year", ["1402", "1403", "1404", None, "all"])
@pytest.mark.parametrize("who", ["gamma", "delta", "alfa", "beta"])
def test_the_basket_closes_every_month(client, world, basket, who, year):
    ids = {**world, **basket}
    params = {"contractor_id": ids[who], **({"year": year} if year else {})}
    body = _get(client, world["admin"], **params)
    for unit in ("sites", "villages"):
        rows = _baskets(body, unit)
        for row in rows:
            assert row["start"] + row["new"] - row["tested"] - row["moved"] == row["end"]
        assert [r["end"] for r in rows[:-1]] == [r["start"] for r in rows[1:]]
        for period in (p for p in body["periods"] if p["is_open"]):
            assert period["basket"]["end"][unit] == body["totals"]["pending"][unit]


def test_the_basket_month_by_month(client, world, basket):
    rows = _baskets(_get(client, world["admin"], contractor_id=basket["gamma"], year="1403"))
    column = {flow: [r[flow] for r in rows] for flow in rows[0]}
    assert column["start"][0] == 1  # no-dates: before the first column
    #                       1  2  3  4  5  6  7  8  9 10 11 12
    assert column["new"] == [0, 5, 2, 0, 0, 0, 0, 1, 1, 0, 0, 0]
    # A test on the first and on the last day both belong to their month.
    assert column["tested"] == [0, 0, 0, 0, 0, 1, 2, 1, 1, 1, 0, 0]
    assert column["moved"] == [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]
    delta = _baskets(_get(client, world["admin"], contractor_id=basket["delta"], year="1403"))
    assert [i + 1 for i, r in enumerate(delta) if r["new"]] == [5]
    assert not any(r["tested"] or r["moved"] for r in delta)


def test_the_basket_counts_villages(client, world, basket):
    body = _get(client, world["admin"], contractor_id=basket["delta"], year="1403")
    assert body["periods"][4]["basket"]["new"] == {"sites": 1, "villages": 3}
    gamma = _get(client, world["admin"], contractor_id=basket["gamma"], year="1403")
    assert gamma["periods"][4]["basket"]["moved"] == {"sites": 1, "villages": 3}


def test_all_years_has_one_basket_per_year(client, world, basket):
    body = _get(client, world["admin"], contractor_id=basket["gamma"], year="all")
    year = next(p for p in body["periods"] if p["year"] == 1403)["basket"]
    assert {k: v["sites"] for k, v in year.items()} == {
        "start": 1, "new": 9, "tested": 6, "moved": 1, "end": 3,
    }


def test_no_basket_without_one_contractor(client, world, basket):
    for params in ({}, {"province_id": basket["gilan"]}, {"year": "all"}):
        assert all(p["basket"] is None for p in _get(client, world["admin"], **params)["periods"])


def test_a_contractor_reads_only_its_own_basket(client, world, basket):
    asked = _get(client, basket["gamma_user"], contractor_id=basket["delta"], year="1403")
    own = _get(client, world["admin"], contractor_id=basket["gamma"], year="1403")
    assert asked["contractor_id"] == basket["gamma"]
    assert _baskets(asked) == _baskets(own)
