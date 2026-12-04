"""UEP-39: a contractor's Monthly plan figures per stream, equal to the
Acceptance dashboard's, and never another company's.

Run with:  cd backend && pytest tests/test_uep39_plan_standing.py -q
"""
import os
import sys
from datetime import date, timedelta

import pytest

DB_PATH = "/tmp/uep_39_plan_pytest.db"
os.environ["DATABASE_URL"] = f"sqlite:///{DB_PATH}"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402

from app.core import jalali  # noqa: E402
from app.core.database import SessionLocal  # noqa: E402
from tests.conftest import create_schema, login_form  # noqa: E402

API = "/api/v1"
ONAIR = "راه_اندازی_دائم"
PASSWORD = "Test-Fixture-Passphrase"
NOW = jalali.current_shamsi_period()
PREVIOUS = jalali.previous_period(*NOW)
#: Any day of the running Shamsi month, and one long before the window.
THIS_MONTH = jalali.from_shamsi_date(*NOW, 1)
LAST_MONTH = jalali.from_shamsi_date(*PREVIOUS, 10)
LONG_AGO = date.today() - timedelta(days=900)
STREAM_KEYS = {"ACCEPTANCE": "village", "ICT": "ict", "CRA": "cra"}


def _login(client, username, password=PASSWORD) -> dict:
    r = client.post(f"{API}/auth/login", data=login_form(client, username, password))
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.cookies['uep_session']}"}


def _contractor(client, admin, username, contractor_id) -> dict:
    roles = client.get(f"{API}/reference/roles", headers=admin).json()
    r = client.post(f"{API}/admin/users", headers=admin, json={
        "username": username, "password": PASSWORD, "first_name": username, "family_name": "C",
        "role_id": next(x["id"] for x in roles if x["name"] == "Contractor"),
        "contractor_id": contractor_id, "sees_all_provinces": True, "province_ids": []})
    assert r.status_code == 201, r.text
    return _login(client, username)


def _village(db, province_id, contractor_id, code, dt_date, *, ict=None, cra=None) -> None:
    from app.models.acceptance import Acceptance
    from app.models.workitem import Site, Village, WorkItem

    site = Site(site_code=f"S-{code}", province_id=province_id)
    db.add(site)
    db.flush()
    wi = WorkItem(site_id=site.id, site_type="Target", last_stage=ONAIR, current_stage="New",
                  requested_technology="2G", dt_sc_contractor_id=contractor_id,
                  dt_status="Done", dt_date_gregorian=dt_date)
    db.add(wi)
    db.flush()
    acc = Acceptance(technology="2G")
    if ict:
        acc.ict_status, acc.ict_date = "Approved", ict
    if cra:
        acc.cra_status, acc.cra_date = "Approved", cra
    village = Village(work_item_id=wi.id, village_code=code, village_name=code,
                      target_classification="هدف")
    village.acceptances = [acc]
    db.add(village)


def _plan(db, contractor_id, stream, period, count) -> None:
    from app.models.monthly_plan import ContractorMonthlyPlan

    db.add(ContractorMonthlyPlan(
        contractor_id=contractor_id, stream=stream, shamsi_year=period[0], shamsi_month=period[1],
        version=1, is_current=True, committed_count=count, status="Approved"))


def _seed() -> tuple[int, int]:
    from app.models.reference import Contractor, Province

    db = SessionLocal()
    province = Province(name="U39 Province")
    own, other = Contractor(name="U39 Own", type="drive_test"), Contractor(name="U39 Other", type="drive_test")
    db.add_all([province, own, other])
    db.flush()
    _village(db, province.id, own.id, "A1", LONG_AGO, ict=LAST_MONTH, cra=THIS_MONTH)
    _village(db, province.id, own.id, "A2", LAST_MONTH, ict=THIS_MONTH)
    _village(db, province.id, own.id, "A3", THIS_MONTH)
    _village(db, province.id, own.id, "A4", None, ict=THIS_MONTH)
    for n in range(5):
        _village(db, province.id, other.id, f"B{n}", LONG_AGO, ict=THIS_MONTH, cra=THIS_MONTH)
    _plan(db, own.id, "ICT", NOW, 8)
    _plan(db, other.id, "ICT", NOW, 99)
    db.commit()
    ids = own.id, other.id
    db.close()
    return ids


@pytest.fixture(scope="module")
def who():
    if os.path.exists(DB_PATH):
        os.remove(DB_PATH)
    create_schema()
    from app.main import app

    with TestClient(app) as client:
        admin = _login(client, "admin", "Admin@12345")
        own, other = _seed()
        yield (client, _contractor(client, admin, "u39own", own),
               _contractor(client, admin, "u39other", other))


def _get(client, headers, path, **params):
    r = client.get(f"{API}{path}", headers=headers, params=params)
    assert r.status_code == 200, r.text
    return r.json()


def _my(client, headers, stream):
    return _get(client, headers, "/pip/my", year=NOW[0], month=NOW[1], stream=stream)


@pytest.mark.parametrize("stream,delivered,pip", [("ACCEPTANCE", 1, None), ("ICT", 2, 8), ("CRA", 1, None)])
def test_running_month_per_stream(who, stream, delivered, pip):
    client, own, _ = who
    month = _my(client, own, stream)["current_month"]
    assert (month["shamsi_year"], month["shamsi_month"]) == NOW
    assert (month["assignment"], month["delivered"], month["pip"]) == (4, delivered, pip)
    assert month["carried_in"] + month["newly_assigned"] == month["assignment"]


@pytest.mark.parametrize("stream", list(STREAM_KEYS))
def test_figures_equal_the_acceptance_dashboard(who, stream):
    client, own, _ = who
    body = _my(client, own, stream)
    dashboard = {(m["shamsi_year"], m["shamsi_month"]): m[STREAM_KEYS[stream]]
                 for m in _get(client, own, "/acceptance/progress", months=6)["months"]}
    assert len(body["history"]) == 6
    for point in body["history"]:
        shown = dashboard[(point["shamsi_year"], point["shamsi_month"])]
        assert (point["delivered"], point["pip"]) == (shown["approved"], shown["contractor_plan"])
    kpis = _get(client, own, "/acceptance/overview")["kpis"]
    assert body["current_month"]["assignment"] == kpis["in_acceptance"]


def test_base_grows_as_drive_tests_are_done(who):
    client, own, _ = who
    history = _my(client, own, "ICT")["history"]
    # A1 (long ago) and A4 (no date) throughout; A2 last month; A3 this month.
    assert [p["assignment"] for p in history] == [2, 2, 2, 2, 3, 4]
    assert [p["in_progress"] for p in history] == [False] * 5 + [True]


def test_a_contractor_sees_only_their_own_company(who):
    client, own, other = who
    mine, theirs = _my(client, own, "ICT"), _my(client, other, "ICT")
    assert (mine["contractor_name"], theirs["contractor_name"]) == ("U39 Own", "U39 Other")
    assert (theirs["current_month"]["assignment"], theirs["current_month"]["pip"]) == (5, 99)
    asked = _get(client, own, "/pip/my", year=NOW[0], month=NOW[1], stream="ICT",
                 contractor_id=theirs["planning"].get("contractor_id") or 2)
    assert asked["current_month"] == mine["current_month"]


def test_drive_test_figures_are_still_the_scorecard(who):
    client, own, _ = who
    month = _my(client, own, "DT")["current_month"]
    row = next(r for r in _get(client, own, "/pip/scorecard", months=1)["months"][-1]["rows"])
    assert (month["assignment"], month["delivered"], month["pip"]) == (
        row["available"], row["delivered"], row["pip"])
