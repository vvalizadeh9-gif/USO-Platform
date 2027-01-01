"""Admin › User activity (UEP-48): counts match the audit log for a fixed
fixture.

"Today" is pinned to 20 Azar 1405 (11 Dec 2026). The fixture writes audit rows
straight into ``audit_logs`` at known Tehran times:

    user        rows                                           expected
    act_pm      2 sign-ins (today, yesterday)                  2 sign-ins
                3 UPDATED AcceptanceCase today, 1 home.export  4 actions today
                1 CREATED WorkItem 3 days ago                  1 action
    act_coord   1 LOGIN_FAILED, 1 LOGOUT today                 0 actions, 0 sign-ins
                last_login_at 12 days ago                      quiet (12 days)
    act_viewer  nothing, never signed in                       quiet (never)
    act_rm      1 SUBMITTED 40 days ago                        outside 30 days

Run with:  cd backend && pytest tests/test_user_activity.py -q
"""
import os
import sys
from datetime import date, datetime, time, timedelta, timezone

import pytest

os.environ["DATABASE_URL"] = "sqlite:////tmp/uep_activity_pytest.db"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402

from app.core import jalali  # noqa: E402
from app.core.database import SessionLocal  # noqa: E402
from tests.conftest import create_schema, login_as_role, login_form  # noqa: E402

DB_FILE = "/tmp/uep_activity_pytest.db"
TODAY = date(2026, 12, 11)
API = "/api/v1/admin/activity"


def tehran(day: date, hour: int, minute: int = 0) -> datetime:
    return datetime.combine(day, time(hour, minute), tzinfo=jalali.TEHRAN).astimezone(timezone.utc)


@pytest.fixture(autouse=True)
def _today(monkeypatch):
    monkeypatch.setattr(jalali, "tehran_today", lambda: TODAY)


@pytest.fixture(scope="module")
def client():
    if os.path.exists(DB_FILE):
        os.remove(DB_FILE)
    create_schema()
    from app.main import app

    with TestClient(app) as c:
        yield c


def _admin(client) -> dict:
    response = client.post("/api/v1/auth/login", data=login_form(client))
    return {"Authorization": f"Bearer {response.cookies['uep_session']}"}


def _user(client, admin_h, username: str, role: str) -> int:
    roles = client.get("/api/v1/reference/roles", headers=admin_h).json()
    created = client.post("/api/v1/admin/users", headers=admin_h, json={
        "username": username, "password": "Activity-Passw0rd", "first_name": username,
        "family_name": "Test", "role_id": next(r["id"] for r in roles if r["name"] == role),
        "sees_all_provinces": True, "province_ids": [],
    })
    assert created.status_code == 201, created.text
    return created.json()["id"]


@pytest.fixture(scope="module")
def world(client):
    from app.models.acceptance import AuditLog
    from app.models.reference import User

    admin_h = _admin(client)
    pm_h = login_as_role(client, admin_h["Authorization"].split()[1], "PM")
    viewer_h = login_as_role(client, admin_h["Authorization"].split()[1], "Viewer")
    coord_h = login_as_role(client, admin_h["Authorization"].split()[1], "Coordinator")
    ids = {name: _user(client, admin_h, name, role) for name, role in (
        ("act_pm", "PM"), ("act_coord", "Coordinator"), ("act_viewer", "Viewer"),
        ("act_rm", "RegionalManager"))}
    db = SessionLocal()
    try:
        def row(who, action, at, entity_type="AcceptanceCase", entity_id=None):
            db.add(AuditLog(user_id=ids[who], action=action, module="Test", entity_type=entity_type,
                            entity_id=entity_id, created_at=at, updated_at=at))

        today, yesterday = TODAY, TODAY - timedelta(days=1)
        row("act_pm", "LOGIN_SUCCESS", tehran(today, 8), "User")
        row("act_pm", "LOGIN_SUCCESS", tehran(yesterday, 9), "User")
        for minute in (5, 10, 15):
            row("act_pm", "UPDATED", tehran(today, 9, minute))
        row("act_pm", "home.export", tehran(today, 11), "home_list")
        row("act_pm", "CREATED", tehran(today - timedelta(days=3), 10), "WorkItem")
        # 00:30 Tehran today is still yesterday in UTC: it must land on today.
        row("act_pm", "UPDATED", tehran(today, 0, 30))
        row("act_coord", "LOGIN_FAILED", tehran(today, 7), "User")
        row("act_coord", "LOGOUT", tehran(today, 7, 30), "User")
        row("act_rm", "SUBMITTED", tehran(today - timedelta(days=40), 10))
        coord = db.get(User, ids["act_coord"])
        coord.last_login_at = tehran(today - timedelta(days=12), 10)
        db.get(User, ids["act_pm"]).last_login_at = tehran(today, 8)
        db.get(User, ids["act_rm"]).last_login_at = tehran(today - timedelta(days=2), 8)
        db.commit()
    finally:
        db.close()
    return {"pm": pm_h, "viewer": viewer_h, "coord": coord_h, "admin": admin_h, "ids": ids}


def _summary(client, h, status=200, **params):
    r = client.get(f"{API}/summary", headers=h, params=params)
    assert r.status_code == status, r.text
    return r.json() if status == 200 else r


def _row(body, uid):
    return next(r for r in body["rows"] if r["user_id"] == uid)


def test_only_the_pm(client, world):
    _summary(client, world["pm"])
    for who in ("viewer", "coord", "admin"):
        _summary(client, world[who], status=403)


def test_counts_match_the_audit_rows(client, world):
    body = _summary(client, world["pm"], range="7")
    ids = world["ids"]
    pm = _row(body, ids["act_pm"])
    assert len(body["days"]) == 7 and body["days"][-1]["date"] == TODAY.isoformat()
    # Today: 3 updates + 1 export + the 00:30 update; 3 days ago: 1 create.
    assert pm["cells"] == [0, 0, 0, 1, 0, 0, 5]
    assert pm["signins"] == [0, 0, 0, 0, 0, 1, 1]
    coord = _row(body, ids["act_coord"])
    assert not any(coord["cells"]) and not any(coord["signins"])  # Failed sign-in and sign-out are not actions.
    assert not any(_row(body, ids["act_rm"])["cells"])  # 40 days ago.


def test_last_in_uep_is_the_newest_of_sign_in_and_action(client, world):
    body, ids = _summary(client, world["pm"]), world["ids"]
    pm = _row(body, ids["act_pm"])
    assert pm["last_seen"].startswith(f"{TODAY.isoformat()}T11:00") and pm["ago"] == 0
    assert _row(body, ids["act_coord"])["ago"] == 0  # signed out this morning, so was here
    assert _row(body, ids["act_rm"])["ago"] == 2
    assert (_row(body, ids["act_viewer"])["last_seen"], _row(body, ids["act_viewer"])["ago"]) == (None, None)


def test_ranges_and_custom_validation(client, world):
    assert len(_summary(client, world["pm"], range="30")["days"]) == 30
    custom = _summary(client, world["pm"], range="custom", **{"from": "2026-10-30", "to": "2026-12-11"})
    assert len(custom["days"]) == 43 and sum(_row(custom, world["ids"]["act_rm"])["cells"]) == 1
    _summary(client, world["pm"], status=422, range="custom", **{"from": "2026-08-01", "to": "2026-12-11"})
    _summary(client, world["pm"], status=422, range="custom", **{"from": "2026-12-11", "to": "2026-12-01"})
    _summary(client, world["pm"], status=422, range="custom")
    _summary(client, world["pm"], status=422, range="year")


def _feed(client, h, uid, frm, to, status=200):
    r = client.get(f"{API}/feed", headers=h, params={"user_id": uid, "from": frm.isoformat(), "to": to.isoformat()})
    assert r.status_code == status, r.text
    return r.json()


def test_feed_is_one_person_newest_first_in_plain_words(client, world):
    uid = world["ids"]["act_pm"]
    day = _feed(client, world["pm"], uid, TODAY, TODAY)
    items = day["items"]
    assert len(items) == day["total"] == 5 and day["came"] == "08:00"
    assert [i["time"] for i in items] == sorted((i["time"] for i in items), reverse=True)
    assert items[0]["action"] == "Exported a Home list" and items[1]["action"] == "Updated an acceptance case"
    assert {k["key"]: k["count"] for k in day["kinds"]} == {"dt": 0, "hc": 0, "acc": 4, "out": 1, "other": 0}
    week = _feed(client, world["pm"], uid, TODAY - timedelta(days=6), TODAY)
    assert week["total"] == 6 and week["items"][-1]["day"] == (TODAY - timedelta(days=3)).isoformat()
    _feed(client, world["pm"], uid, TODAY - timedelta(days=200), TODAY, status=422)
    _feed(client, world["pm"], 10**6, TODAY, TODAY, status=404)
    _feed(client, world["viewer"], 1, TODAY, TODAY, status=403)


def test_every_action_has_plain_words():
    from app.core import activity_labels, audit_actions

    assert activity_labels.label("UPDATED", "WorkItem") == ("Updated a site", "change")
    assert activity_labels.label("something.new", None)[0] == "Something new a record"
    verbs = {v for k, v in vars(audit_actions).items() if k.isupper() and isinstance(v, str)}
    unlabelled = verbs - set(activity_labels.VERBS) - activity_labels.SESSION_ACTIONS - {
        audit_actions.SUCCESS, audit_actions.FAILURE, audit_actions.ACCESS_OVERRIDE_EXPIRED}
    assert not unlabelled, unlabelled
