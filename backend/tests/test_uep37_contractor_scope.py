"""UEP-37: what a contractor sees in Insights counts their own sites only.

The proof is the same everywhere: read every Insights endpoint and export as
the user, add work that is none of theirs (the other contractor's sites in the
*same* province, or sites in another province), read it all again, and nothing
may have changed. Plus the What moved ledger, which is counted live.

Run with:  cd backend && pytest tests/test_uep37_contractor_scope.py -q
"""
import io
import os
import sys
from datetime import date, datetime, timedelta, timezone

import pytest

DB_PATH = "/tmp/uep_37_scope_pytest.db"
os.environ["DATABASE_URL"] = f"sqlite:///{DB_PATH}"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402
from openpyxl import load_workbook  # noqa: E402

from app.core import jalali  # noqa: E402
from app.core.database import SessionLocal  # noqa: E402
from tests.conftest import create_schema, login_form  # noqa: E402

API = "/api/v1"
ONAIR = "راه_اندازی_دائم"
PASSWORD = "Test-Fixture-Passphrase"
YEAR, MONTH = jalali.current_shamsi_period()
START = jalali.from_shamsi_date(YEAR, MONTH, 1)
BEFORE = START - timedelta(days=40)
IDS: dict[str, int] = {}
NAMES: dict[str, str] = {}
SEQ = iter(range(1, 10_000))

JSON_ENDPOINTS = (
    "/drive-test/overview", "/drive-test/trend", "/drive-test/flow",
    "/drive-test/plan-delivery", "/drive-test/sites",
    "/acceptance/overview", "/acceptance/sites?metric=onair", "/acceptance/progress",
    "/acceptance/plan", "/acceptance/trends",
    "/kpi/area", "/kpi/lenses", "/kpi/month", "/kpi/contractors", "/kpi/summary",
    "/gaps/overview", "/gaps/map",
    "/pip/overview", "/pip/scorecard",
)
EXPORTS = (
    "/drive-test/sites/export", "/drive-test/export", "/acceptance/sites/export?metric=onair",
    "/acceptance/progress/export", "/kpi/area.xlsx", "/kpi/month.xlsx", "/kpi/export.xlsx",
    "/gaps/villages.xlsx?gap=pending_ict", "/pip/scorecard.xlsx", "/work-items/export",
)
#: Deliberate national benchmarks for staff, not for contractors.
BENCHMARKS = {"/kpi/area", "/kpi/area.xlsx", "/kpi/summary", "/kpi/export.xlsx"}


# ---------------------------------------------------------------------------
# Seed
# ---------------------------------------------------------------------------
def _site(province: str, contractor: str, *, done_on: date | None = None, **item) -> int:
    from app.models.workitem import Site, Village, WorkItem

    n = next(SEQ)
    db = SessionLocal()
    try:
        site = Site(site_code=f"U37-{n}", province_id=IDS[province])
        db.add(site)
        db.flush()
        fields = {"site_type": "Target", "requested_technology": "2G", "last_stage": ONAIR,
                  "current_stage": "New", "dt_sc_contractor_id": IDS[contractor],
                  "dt_status": "Done" if done_on else None, "dt_date_gregorian": done_on, **item}
        wi = WorkItem(site_id=site.id, **fields)
        db.add(wi)
        db.flush()
        db.add(Village(work_item_id=wi.id, village_code=f"U37V-{n}", village_name=f"V{n}",
                       target_classification="هدف", ict_status="NotFiled", cra_status="NotFiled"))
        db.commit()
        return wi.id
    finally:
        db.close()


def _assign(wi: int, contractor: str, day: date, *, active: bool = True) -> None:
    from app.models.workitem import Assignment

    db = SessionLocal()
    db.add(Assignment(work_item_id=wi, assignment_type="official", contractor_id=IDS[contractor],
                      assigned_at=datetime(day.year, day.month, day.day, 9, tzinfo=timezone.utc),
                      is_active=active))
    db.commit()
    db.close()


def _snapshots() -> None:
    """The stored network and province months the dashboard's staff read."""
    from app.models.acceptance import MonthlySnapshot

    py, pm = jalali.previous_period(YEAR, MONTH)
    db = SessionLocal()
    db.query(MonthlySnapshot).delete()  # start-up captures this month by itself
    for year, month in ((py, pm), (YEAR, MONTH)):
        for province in (None, IDS["p1"]):
            db.add(MonthlySnapshot(shamsi_year=year, shamsi_month=month, province_id=province,
                                   total_onair=3322, total_dt_done=0))
    db.commit()
    db.close()


def _login(client, username, password=PASSWORD) -> dict:
    r = client.post(f"{API}/auth/login", data=login_form(client, username, password))
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.cookies['uep_session']}"}


def _user(client, admin, username, role, *, provinces=None, contractor_id=None) -> dict:
    roles = client.get(f"{API}/reference/roles", headers=admin).json()
    r = client.post(f"{API}/admin/users", headers=admin, json={
        "username": username, "password": PASSWORD, "first_name": username, "family_name": role,
        "role_id": next(x["id"] for x in roles if x["name"] == role),
        "contractor_id": contractor_id, "sees_all_provinces": provinces is None,
        "province_ids": provinces or []})
    assert r.status_code == 201, r.text
    return _login(client, username)


@pytest.fixture(scope="module")
def client():
    if os.path.exists(DB_PATH):
        os.remove(DB_PATH)
    create_schema()
    from app.main import app
    from app.models.kpi import ProvinceMapping
    from app.models.reference import Contractor, Province

    with TestClient(app) as c:
        db = SessionLocal()
        # Two mapped provinces that share no regional manager or coordinator.
        maps = db.query(ProvinceMapping).filter(ProvinceMapping.effective_to.is_(None)).order_by(
            ProvinceMapping.province_fa).all()
        one = maps[0]
        two = next(m for m in maps if m.regional_manager != one.regional_manager
                   and m.pso_coordinator != one.pso_coordinator)
        NAMES.update(rm=one.regional_manager, coord=one.pso_coordinator)
        rows = {"a": Contractor(name="Scope A Co", type="drive_test"),
                "b": Contractor(name="Scope B Co", type="drive_test")}
        for key, mapping in (("p1", one), ("p2", two)):
            rows[key] = db.query(Province).filter_by(name=mapping.province_fa).one()
        db.add_all(rows.values())
        db.commit()
        IDS.update({k: row.id for k, row in rows.items()})
        db.close()
        yield c


@pytest.fixture(scope="module")
def who(client):
    admin = _login(client, "admin", "Admin@12345")
    users = {
        "pm": _user(client, admin, "u37pm", "PM"),
        "viewer": _user(client, admin, "u37viewer", "Viewer"),
        "a": _user(client, admin, "u37a", "Contractor", contractor_id=IDS["a"]),
        "b": _user(client, admin, "u37b", "Contractor", contractor_id=IDS["b"]),
        "coord": _user(client, admin, "u37coord", "Coordinator", provinces=[IDS["p1"]]),
        "rm": _user(client, admin, "u37rm", "RegionalManager", provinces=[IDS["p1"]]),
    }
    accounts = {u["username"]: u["id"] for u in client.get(f"{API}/admin/users", headers=admin).json()}
    for key in ("rm", "coord"):
        r = client.put(f"{API}/kpi/mapping/links/{accounts[f'u37{key}']}", headers=users["pm"],
                       json={"kpi_person_name": NAMES[key]})
        assert r.status_code == 200, r.text
    _site("p1", "a")
    _site("p1", "a", done_on=START)
    _site("p1", "b")
    _snapshots()
    return users


# ---------------------------------------------------------------------------
# Reading everything
# ---------------------------------------------------------------------------
def _cells(content: bytes) -> list:
    book = load_workbook(io.BytesIO(content))
    return [(ws.title, [[c for c in row] for row in ws.iter_rows(values_only=True)])
            for ws in book.worksheets]


def _read_all(client, headers) -> dict:
    out = {}
    for path in (*JSON_ENDPOINTS, *EXPORTS):
        r = client.get(f"{API}{path}", headers=headers)
        assert r.status_code in (200, 403), (path, r.status_code, r.text[:300])
        if r.status_code != 200:
            out[path] = r.status_code
        elif path in EXPORTS:
            out[path] = _cells(r.content) if r.content[:2] == b"PK" else r.text
        else:
            out[path] = r.json()
    return out


#: Stamps of when the payload was made.
def _drop_clock(value):
    if isinstance(value, dict):
        return {k: _drop_clock(v) for k, v in value.items() if k not in ("generated_at", "as_of")}
    if isinstance(value, list | tuple):
        return [_drop_clock(v) for v in value]
    if isinstance(value, str) and (value.startswith(("Generated", "Exported")) or value.endswith(" UTC")):
        return ""  # " UTC": the export's "Exported (Gregorian)" value cell, to the minute
    return value


def _changed(before: dict, after: dict) -> list[str]:
    return [p for p in before if _drop_clock(before[p]) != _drop_clock(after[p])]


# ---------------------------------------------------------------------------
# D3.5, D3.6: nothing of anyone else's
# ---------------------------------------------------------------------------
def test_another_contractors_sites_change_nothing_a_contractor_reads(client, who):
    mine, theirs = _read_all(client, who["a"]), _read_all(client, who["b"])
    pm = _read_all(client, who["pm"])
    for _ in range(7):
        _site("p1", "b")
        _site("p1", "b", done_on=START)
    _site("p2", "b")
    after = _read_all(client, who["a"])
    assert _changed(mine, after) == []
    assert "Scope B Co" not in repr(after)
    # The check can see a change: it is there for B and for the PM.
    for path in ("/drive-test/overview", "/drive-test/trend", "/acceptance/overview", "/kpi/area",
                 "/gaps/overview", "/drive-test/export", "/gaps/villages.xlsx?gap=pending_ict"):
        assert path in _changed(theirs, _read_all(client, who["b"])), path
        assert path in _changed(pm, _read_all(client, who["pm"])) or path == "/drive-test/trend"
    for path in ("/kpi/summary", "/kpi/export.xlsx", "/kpi/month", "/kpi/contractors",
                 "/acceptance/plan"):
        assert after[path] == 403, path


@pytest.mark.parametrize("role", ["coord", "rm"])
def test_other_provinces_change_nothing_a_province_scoped_user_reads(client, who, role):
    before = _read_all(client, who[role])
    for _ in range(5):
        _site("p2", "b", done_on=START)
    changed = set(_changed(before, _read_all(client, who[role])))
    assert changed <= BENCHMARKS, changed


def test_no_snapshot_figure_reaches_a_contractor(client, who):
    body = client.get(f"{API}/drive-test/overview", headers=who["a"]).json()
    trend = client.get(f"{API}/drive-test/trend", headers=who["a"]).json()
    assert "3322" not in repr(body) and "3322" not in repr(trend)
    assert trend["months"] == []


def test_staff_still_read_the_snapshot_months(client, who):
    for role in ("pm", "viewer", "coord"):
        trend = client.get(f"{API}/drive-test/trend", headers=who[role]).json()
        assert trend["months"], role
        assert "moved_away" not in (trend["latest_flows"] or {}), role


def test_province_options_are_the_contractors_own(client, who):
    body = client.get(f"{API}/drive-test/overview", headers=who["a"]).json()
    assert [p["id"] for p in body["provinces"]] == [IDS["p1"]]
    r = client.get(f"{API}/drive-test/overview", headers=who["a"], params={"province_id": IDS["p2"]})
    assert r.status_code in (403, 404)


def test_another_companys_name_is_hidden_on_a_site_that_moved(client, who):
    wi = _site("p1", "a", done_on=BEFORE)
    _assign(wi, "b", BEFORE)
    assert "Scope B Co" not in repr(_read_all(client, who["a"]))


# ---------------------------------------------------------------------------
# D3.1, D3.2: the ledger
# ---------------------------------------------------------------------------
def _flows(client, headers) -> dict:
    r = client.get(f"{API}/drive-test/trend", headers=headers)
    assert r.status_code == 200, r.text
    flows = r.json()["latest_flows"]
    assert (flows["opening_remaining"] + flows["new_assignments"] - flows["dt_completed"]
            - flows["moved_away"] == flows["closing_remaining"])
    return flows


def _moves(before: dict, after: dict) -> tuple[int, ...]:
    return tuple(after[k] - before[k] for k in (
        "opening_remaining", "new_assignments", "dt_completed", "moved_away", "closing_remaining"))


@pytest.mark.parametrize("case, expected", [
    ("held", (1, 0, 0, 0, 1)),
    ("done_this_month", (1, 0, 1, 0, 0)),
    ("done_before", (0, 0, 0, 0, 0)),
    ("assigned_this_month", (0, 1, 0, 0, 1)),
    ("assigned_and_done_this_month", (0, 1, 1, 0, 0)),
    ("moved_away", (1, 0, 0, 1, 0)),
    ("assigned_and_moved_this_month", (0, 1, 0, 1, 0)),
    ("moved_away_before", (0, 0, 0, 0, 0)),
    ("submitted_not_approved", (1, 0, 0, 0, 1)),
])
def test_ledger_reconciles(client, who, case, expected):
    before = _flows(client, who["a"])
    if case == "held":
        _site("p1", "a")
    elif case == "done_this_month":
        _assign(_site("p1", "a", done_on=START), "a", BEFORE)
    elif case == "done_before":
        _site("p1", "a", done_on=BEFORE)
    elif case == "assigned_this_month":
        _assign(_site("p1", "b"), "a", START)
    elif case == "assigned_and_done_this_month":
        _assign(_site("p1", "b", done_on=START), "a", START)
    elif case == "moved_away":
        wi = _site("p1", "a")
        _assign(wi, "a", BEFORE, active=False)
        _assign(wi, "b", START)
    elif case == "assigned_and_moved_this_month":
        wi = _site("p1", "b")
        _assign(wi, "a", START, active=False)
        _assign(wi, "b", START)
    elif case == "moved_away_before":
        wi = _site("p1", "a")
        _assign(wi, "a", BEFORE, active=False)
        _assign(wi, "b", BEFORE)
    else:
        from app.models.workitem import DriveTest

        wi = _site("p1", "a")
        db = SessionLocal()
        db.add(DriveTest(work_item_id=wi, status="Submitted", is_active=True))
        db.commit()
        db.close()
    assert _moves(before, _flows(client, who["a"])) == expected


def test_pip_card_is_the_contractors_own(client, who):
    body = client.get(f"{API}/drive-test/plan-delivery", headers=who["a"]).json()
    assert body["committed_contractors"] is None and body["uncommitted_contractors"] is None
    assert body["programme_achievement_percent"] is None
    pm = client.get(f"{API}/drive-test/plan-delivery", headers=who["pm"]).json()
    assert isinstance(pm["committed_contractors"], int)
