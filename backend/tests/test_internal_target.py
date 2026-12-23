"""The MTN internal target per stream (Internal PIP), as other pages read it.

* The Acceptance Dashboard's target and trend are untouched by a DT target.
* A contractor's trend is its own approved PIP, never the internal target.

Run with:  cd backend && pytest tests/test_internal_target.py -q
"""
import os
import sys

import pytest

os.environ["DATABASE_URL"] = "sqlite:////tmp/uep_internal_target_pytest.db"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402

from app.core import jalali  # noqa: E402
from app.core.database import SessionLocal  # noqa: E402
from tests.conftest import create_schema, login_as_role, login_form  # noqa: E402

PIP = "/api/v1/pip"
ACC = "/api/v1/acceptance"


@pytest.fixture(scope="module")
def client():
    if os.path.exists("/tmp/uep_internal_target_pytest.db"):
        os.remove("/tmp/uep_internal_target_pytest.db")
    create_schema()
    from app.main import app

    with TestClient(app) as c:
        yield c


def _login(client, username="admin", password="Admin@12345"):
    r = client.post("/api/v1/auth/login", data=login_form(client, username, password))
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.cookies['uep_session']}"}


def _contractor_login(client, admin_h):
    from app.models.reference import Contractor

    db = SessionLocal()
    contractor = Contractor(name="Target Reader Co", type="drive_test", active=True)
    db.add(contractor)
    db.commit()
    contractor_id = contractor.id
    db.close()

    roles = client.get("/api/v1/reference/roles", headers=admin_h).json()
    role_id = next(r["id"] for r in roles if r["name"] == "Contractor")
    password = "Test-Fixture-Passphrase"
    r = client.post(
        "/api/v1/admin/users",
        headers=admin_h,
        json={
            "username": "target_contractor",
            "password": password,
            "first_name": "Test",
            "family_name": "Contractor",
            "role_id": role_id,
            "sees_all_provinces": True,
            "province_ids": [],
            "contractor_id": contractor_id,
        },
    )
    assert r.status_code == 201, r.text
    return _login(client, "target_contractor", password)


@pytest.fixture(scope="module")
def actors(client):
    admin_h = _login(client)
    token = admin_h["Authorization"].split()[1]
    return {
        "admin": admin_h,
        "pm": login_as_role(client, token, "PM"),
        "coordinator": login_as_role(client, token, "Coordinator"),
        "contractor": _contractor_login(client, admin_h),
    }


_NOW_YEAR, _NOW_MONTH = jalali.current_shamsi_period()


def _back(n: int) -> tuple[int, int]:
    year, month = _NOW_YEAR, _NOW_MONTH
    for _ in range(n):
        year, month = jalali.previous_period(year, month)
    return year, month


def _set(stream, period, count):
    from app.models.reference import User
    from app.services import acceptance_plan

    with SessionLocal() as db:
        pm = db.query(User).filter_by(username="test_pm").one()
        acceptance_plan.set_target(db, year=period[0], month=period[1], target_count=count,
                                   user=pm, stream=stream)
        db.commit()


# ---------------------------------------------------------------------------
# The Acceptance Dashboard is unchanged
# ---------------------------------------------------------------------------
def test_acceptance_plan_is_shared_and_dt_stays_out_of_it(client, actors):
    period = (_NOW_YEAR, _NOW_MONTH)
    r = client.put(
        f"{ACC}/plan",
        headers=actors["pm"],
        json={"shamsi_year": period[0], "shamsi_month": period[1], "target_count": 777},
    )
    assert r.status_code == 200, r.text
    # A DT target in the same month, set afterwards, with a different number.
    _set("DT", period, 33)

    plan = client.get(f"{ACC}/plan", headers=actors["coordinator"]).json()
    assert plan["current"]["target_count"] == 777
    assert all(h["target_count"] != 33 for h in plan["history"])

    trend = client.get(f"{ACC}/trends?months=3", headers=actors["coordinator"]).json()
    running = next(
        m for m in trend["months"]
        if (m["shamsi_year"], m["shamsi_month"]) == period
    )
    assert running["target_monthly"] == 777


def test_service_defaults_to_acceptance(client, actors):
    from app.services import acceptance_plan

    period = _back(6)
    _set("DT", period, 12)
    db = SessionLocal()
    try:
        assert acceptance_plan.get_current_target(db, *period) is None
        assert acceptance_plan.get_current_target(db, *period, "DT").target_count == 12
    finally:
        db.close()


# ---------------------------------------------------------------------------
# A contractor sees only its own plan
# ---------------------------------------------------------------------------
def _contractor_id():
    from app.models.reference import Contractor

    db = SessionLocal()
    try:
        return db.query(Contractor).filter_by(name="Target Reader Co").one().id
    finally:
        db.close()


def _approve_acceptance_pip(contractor_id, period, count, version=1):
    from app.models.monthly_plan import ContractorMonthlyPlan

    db = SessionLocal()
    db.add(
        ContractorMonthlyPlan(
            contractor_id=contractor_id,
            stream="ACCEPTANCE",
            shamsi_year=period[0],
            shamsi_month=period[1],
            version=version,
            is_current=True,
            committed_count=count,
            status="Approved",
        )
    )
    db.commit()
    db.close()


def test_contractor_cannot_read_acceptance_plan(client, actors):
    r = client.get(f"{ACC}/plan", headers=actors["contractor"])
    assert r.status_code == 403
    assert client.get(f"{ACC}/plan", headers=actors["coordinator"]).status_code == 200


def test_contractor_trend_shows_its_own_pip_not_the_internal_target(client, actors):
    period = _back(7)
    _set("ACCEPTANCE", period, 500)
    cid = _contractor_id()
    _approve_acceptance_pip(cid, period, 9)

    def _row(headers, extra=""):
        r = client.get(f"{ACC}/trends?months=12{extra}", headers=headers)
        assert r.status_code == 200, r.text
        return next(
            m for m in r.json()["months"]
            if (m["shamsi_year"], m["shamsi_month"]) == period
        )

    mine = _row(actors["contractor"])
    assert mine["target_monthly"] == 9

    # Asking for someone else changes nothing for a contractor.
    assert _row(actors["contractor"], "&contractor_id=999999")["target_monthly"] == 9

    # Staff see MTN's target, and the contractor's PIP only when filtered.
    assert _row(actors["coordinator"])["target_monthly"] == 500
    assert _row(actors["coordinator"], f"&contractor_id={cid}")["target_monthly"] == 9


def test_contractor_trend_uses_the_highest_approved_version(client, actors):
    period = _back(8)
    cid = _contractor_id()
    _approve_acceptance_pip(cid, period, 20, version=1)
    _approve_acceptance_pip(cid, period, 15, version=2)
    r = client.get(f"{ACC}/trends?months=12", headers=actors["contractor"])
    row = next(
        m for m in r.json()["months"]
        if (m["shamsi_year"], m["shamsi_month"]) == period
    )
    assert row["target_monthly"] == 15


# ---------------------------------------------------------------------------
# The cumulative plan
# ---------------------------------------------------------------------------
def test_cumulative_plan_is_anchored_on_actual_and_adds_each_month():
    from app.services.acceptance_plan import _cumulative_plan

    first = (1403, 11)
    monthly = {first: 10, (1403, 12): 5, (1404, 2): 7}  # nothing in 1404/1
    before = {first: 40}
    out = _cumulative_plan(monthly, lambda p: before[p])
    assert out[(1403, 11)] == 50
    assert out[(1403, 12)] == 55
    assert out[(1404, 1)] == 55     # a month with no plan adds nothing
    assert out[(1404, 2)] == 62
    assert (1403, 10) not in out    # nothing before the first planned month
    assert _cumulative_plan({}, lambda p: 0) == {}


def test_staff_trend_sums_every_contractors_pip(client, actors):
    from app.models.reference import Contractor

    period = _back(9)
    db = SessionLocal()
    other = Contractor(name="Second PIP Co", type="drive_test", active=True)
    db.add(other)
    db.commit()
    other_id = other.id
    db.close()

    cid = _contractor_id()
    _approve_acceptance_pip(cid, period, 30, version=1)
    _approve_acceptance_pip(cid, period, 25, version=2)   # revised: counts once, at 25
    _approve_acceptance_pip(other_id, period, 12)
    _set("ACCEPTANCE", period, 60)

    def _row(headers, extra=""):
        r = client.get(f"{ACC}/trends?months=12{extra}", headers=headers)
        return next(
            m for m in r.json()["months"]
            if (m["shamsi_year"], m["shamsi_month"]) == period
        )

    staff = _row(actors["coordinator"])
    assert staff["target_monthly"] == 60
    assert staff["pip_monthly"] == 37

    one = _row(actors["coordinator"], f"&contractor_id={other_id}")
    assert one["target_monthly"] == one["pip_monthly"] == 12

    # A contractor gets only its own, in both fields.
    mine = _row(actors["contractor"])
    assert mine["target_monthly"] == mine["pip_monthly"] == 25
