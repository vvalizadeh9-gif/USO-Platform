"""UEP-38: a contractor's Drive test and Acceptance figures, and the short SLA
due-soon window.

Run with:  cd backend && pytest tests/test_uep38_contractor_dashboards.py -q
"""
import os
import sys
from datetime import date, datetime, timedelta, timezone

import pytest

DB_PATH = "/tmp/uep_38_contractor_pytest.db"
os.environ["DATABASE_URL"] = f"sqlite:///{DB_PATH}"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402

from app.core.database import SessionLocal  # noqa: E402
from app.services.action_queues.sla import SlaKind, window_for  # noqa: E402
from app.services.action_queues.types import CONTRACTOR, PM  # noqa: E402
from tests.conftest import create_schema, login_form  # noqa: E402

API = "/api/v1"
ONAIR = "راه_اندازی_دائم"
PASSWORD = "Test-Fixture-Passphrase"
ASSIGNED_ON = date(2026, 1, 1)
#: Days from assignment to DT date, one on each side of every band edge.
DAYS = (0, 7, 8, 14, 15, 21, 22, 30, 31, 60, 61, 90, 91)
BANDS = {"d_1w": 2, "d_2w": 2, "d_3w": 2, "d_1m": 2, "d_2m": 2, "d_3m": 2, "d_gt3m": 1}


def _login(client, username, password=PASSWORD) -> dict:
    r = client.post(f"{API}/auth/login", data=login_form(client, username, password))
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.cookies['uep_session']}"}


def _user(client, admin, username, role, contractor_id=None) -> dict:
    roles = client.get(f"{API}/reference/roles", headers=admin).json()
    r = client.post(f"{API}/admin/users", headers=admin, json={
        "username": username, "password": PASSWORD, "first_name": username, "family_name": role,
        "role_id": next(x["id"] for x in roles if x["name"] == role),
        "contractor_id": contractor_id, "sees_all_provinces": True, "province_ids": []})
    assert r.status_code == 201, r.text
    return _login(client, username)


def _seed() -> int:
    from app.models.reference import Contractor, Province
    from app.models.workitem import Assignment, Site, Village, WorkItem

    db = SessionLocal()
    province = Province(name="U38 Province")
    own = Contractor(name="U38 Co", type="drive_test")
    db.add_all([province, own])
    db.flush()

    def site(n: int, *, done_after: int | None = None, assigned: bool = True) -> None:
        row = Site(site_code=f"U38-{n}", province_id=province.id)
        db.add(row)
        db.flush()
        done = done_after is not None
        wi = WorkItem(
            site_id=row.id, site_type="Target", last_stage=ONAIR, current_stage="New",
            dt_sc_contractor_id=own.id, dt_status="Done" if done else None,
            dt_date_gregorian=ASSIGNED_ON + timedelta(days=done_after) if done else None,
        )
        db.add(wi)
        db.flush()
        if assigned:
            db.add(Assignment(
                work_item_id=wi.id, assignment_type="official", contractor_id=own.id,
                assigned_at=datetime(2026, 1, 1, 9, tzinfo=timezone.utc), is_active=True))
        db.add(Village(work_item_id=wi.id, village_code=f"U38V-{n}", village_name=f"V{n}",
                       target_classification="هدف", ict_status="NotFiled", cra_status="NotFiled"))

    for n, days in enumerate(DAYS):
        site(n, done_after=days)
    site(100)                                  # assigned, pending
    site(101, assigned=False, done_after=3)    # done, never assigned in app
    db.commit()
    contractor_id = own.id
    db.close()
    return contractor_id


@pytest.fixture(scope="module")
def who():
    if os.path.exists(DB_PATH):
        os.remove(DB_PATH)
    create_schema()
    from app.main import app

    with TestClient(app) as client:
        admin = _login(client, "admin", "Admin@12345")
        contractor_id = _seed()
        yield (client, _user(client, admin, "u38co", "Contractor", contractor_id),
               _user(client, admin, "u38pm", "PM"))


def _get(client, headers, path, **params):
    r = client.get(f"{API}{path}", headers=headers, params=params)
    assert r.status_code == 200, r.text
    return r.json()


def test_totals_and_duration_band_edges(who):
    client, own, _ = who
    body = _get(client, own, "/drive-test/overview")
    assert (body["total_assigned"], body["total_dt_done"], body["total_pending"]) == (15, 14, 1)
    assert {b["key"]: b["value"] for b in body["by_duration"]} == BANDS
    assert body["no_assignment_date"] == 1
    assert body["by_province"] == [{
        "province_id": body["by_province"][0]["province_id"], "name": "U38 Province",
        "assigned": 15, "dt_done": 14, "pending": 1}]


def test_assigned_flow_reconciles_to_the_tiles(who):
    client, own, _ = who
    flow = _get(client, own, "/drive-test/flow")
    assert flow["basis"] == "assigned"
    parts = [flow["opening"], *flow["months"], flow["not_placed"]]
    assert sum(p.get("on_air", p.get("on_aired", 0)) for p in parts) == 15
    assert sum(p["dt_done"] for p in parts) == 14


@pytest.mark.parametrize("bucket,total", [
    ("assigned_all", 15), ("assigned_done", 14), ("assigned_pending", 1)])
def test_drill_throughs_open_the_same_count(who, bucket, total):
    client, own, pm = who
    assert _get(client, own, "/drive-test/sites", bucket=bucket)["total"] == total
    r = client.get(f"{API}/drive-test/sites", headers=pm, params={"bucket": bucket})
    assert r.status_code == 422


def test_staff_payloads_gain_nothing(who):
    client, _, pm = who
    overview = _get(client, pm, "/drive-test/overview")
    assert "total_assigned" not in overview and "by_duration" not in overview
    assert "basis" not in _get(client, pm, "/drive-test/flow")
    assert "in_acceptance" not in _get(client, pm, "/acceptance/overview")["kpis"]


def test_in_acceptance_is_the_set_its_drill_lists(who):
    client, own, _ = who
    kpis = _get(client, own, "/acceptance/overview")["kpis"]
    assert kpis["in_acceptance"] == 14
    drill = _get(client, own, "/acceptance/sites", metric="in_acceptance")
    assert drill["total"] == 14


def test_short_sla_is_due_soon_with_a_day_left_for_contractors_only():
    week = timedelta(days=7)
    assert window_for(week, SlaKind.CONFIGURED, 2, CONTRACTOR) == timedelta(days=1)
    assert window_for(week, SlaKind.CONFIGURED, 14, CONTRACTOR) == week
    assert window_for(week, SlaKind.CONFIGURED, 2, PM) == week
