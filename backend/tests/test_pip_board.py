"""The PIP rules (``services/pip_board.py``), through the API.

Target -> both PIPs assigned -> coordinators answer -> the PM decides. Who may
do what, the Internal PIP as the coordinators' sum, and the history.

Run with:  cd backend && pytest tests/test_pip_board.py -q
"""
import os
import sys

import pytest

DB_PATH = "/tmp/uep_pip_board_pytest.db"
os.environ["DATABASE_URL"] = f"sqlite:///{DB_PATH}"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402

from app.core import jalali  # noqa: E402
from app.core.database import SessionLocal  # noqa: E402
from tests.conftest import create_schema, login_as_role, login_form, seed_plan  # noqa: E402

API = "/api/v1"
PASSWORD = "Test-Fixture-Passphrase"
STREAMS = ("DT", "ICT", "CRA")
NOW = jalali.current_shamsi_period()
NEXT = jalali.next_period(*NOW)


def _login(client, username, password=PASSWORD) -> dict:
    r = client.post(f"{API}/auth/login", data=login_form(client, username, password))
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.cookies['uep_session']}"}


@pytest.fixture(scope="module")
def people():
    """Two coordinators with a province each, two contractors, one site done
    this month and one still open."""
    if os.path.exists(DB_PATH):
        os.remove(DB_PATH)
    create_schema()
    from app.main import app
    from app.models.reference import Contractor, Province, User
    from app.models.workitem import Assignment, Site, WorkItem

    with TestClient(app) as client:
        admin = _login(client, "admin", "Admin@12345")
        token = admin["Authorization"].split()[1]
        who = {"client": client, "admin": admin, "pm": login_as_role(client, token, "PM"),
               "viewer": login_as_role(client, token, "Viewer")}
        roles = {r["name"]: r["id"] for r in client.get(f"{API}/reference/roles", headers=admin).json()}
        with SessionLocal() as db:
            firms = [Contractor(name="Firm A", type="drive_test"), Contractor(name="Firm B", type="drive_test")]
            db.add_all(firms)
            db.commit()
            a, b = (f.id for f in firms)
        for name, role, firm in (("c1", "Coordinator", None), ("c2", "Coordinator", None),
                                 ("a", "Contractor", a), ("b", "Contractor", b)):
            r = client.post(f"{API}/admin/users", headers=admin, json={
                "username": f"pb_{name}", "password": PASSWORD, "first_name": name, "family_name": "PB",
                "role_id": roles[role], "contractor_id": firm, "sees_all_provinces": True, "province_ids": []})
            assert r.status_code == 201, r.text
            who[name] = _login(client, f"pb_{name}")
        with SessionLocal() as db:
            for p in db.query(Province).all():
                p.coordinator_user_id = None
            ids = {}
            for name in ("c1", "c2"):
                ids[name] = db.query(User).filter_by(username=f"pb_{name}").one().id
                db.add(Province(name=f"Province {name}", coordinator_user_id=ids[name]))
            db.flush()
            home = db.query(Province).filter_by(name="Province c1").one()
            for n, done in ((1, True), (2, False)):
                site = Site(site_code=f"PB-{n}", province_id=home.id)
                db.add(site)
                db.flush()
                wi = WorkItem(site_id=site.id, site_type="Target", current_stage="New",
                              last_stage="راه اندازی دائم", dt_status="Done" if done else "Pending",
                              dt_date_gregorian=jalali.from_shamsi_date(*NOW, 1) if done else None,
                              dt_sc_contractor_id=a)
                db.add(wi)
                db.flush()
                db.add(Assignment(work_item_id=wi.id, assignment_type="official", contractor_id=a, is_active=True,
                                  assigned_at=jalali.from_shamsi_date(*NOW, 1)))
            db.commit()
        who["ids"] = {**ids, "a": a, "b": b}
        yield who


@pytest.fixture
def world(people):
    """Every test starts with nothing planned."""
    from app.models.acceptance_plan import AcceptanceMonthlyTarget
    from app.models.coordinator_pip import CoordinatorPip
    from app.models.monthly_plan import ContractorMonthlyPlan

    with SessionLocal() as db:
        for table in (CoordinatorPip, ContractorMonthlyPlan, AcceptanceMonthlyTarget):
            db.query(table).delete()
        db.commit()
    return people


def _post(world, who, path, **body):
    return world["client"].post(f"{API}/pip/{path}", headers=world[who],
                                json={"year": NEXT[0], "month": NEXT[1], **body})


def _board(world, who, period=NEXT) -> dict:
    r = world["client"].get(f"{API}/pip/board", headers=world[who], params={"year": period[0], "month": period[1]})
    assert r.status_code == 200, r.text
    return r.json()


def _all_numbers(world, count=10) -> list[dict]:
    return [{"side": side, "id": world["ids"][k], "stream": s, "count": count}
            for side, keys in (("coordinator", ("c1", "c2")), ("contractor", ("a", "b")))
            for k in keys for s in STREAMS]


def _assign(world, count=10) -> None:
    r = _post(world, "pm", "assign", numbers=_all_numbers(world, count))
    assert r.status_code == 204, r.text


def _of(rows, who_id) -> dict:
    return next(r for r in rows if r["id"] == who_id)["streams"]


def _internal(stream, period=NEXT) -> int | None:
    from app.services import acceptance_plan

    with SessionLocal() as db:
        target = acceptance_plan.get_current_target(db, *period, stream)
        return target.target_count if target else None


def test_the_whole_month(world):
    ids = world["ids"]
    # 1. The contractor's target only fills in the PM's number.
    assert _post(world, "a", "target", DT=21, ICT=7, CRA=5).status_code == 204
    firm = _of(_board(world, "pm")["contractors"], ids["a"])["DT"]
    assert (firm["asked"], firm["start"], firm["pip"]) == (21, 21, None)
    assert _post(world, "a", "target", DT=22, ICT=7, CRA=5).status_code == 400

    # 2. Both PIPs go out together; the contractors' are approved at once.
    _assign(world)
    board = _board(world, "pm")
    assert board["assigned"] is True
    assert _of(board["contractors"], ids["a"])["DT"]["pip"] == 10
    assert _of(board["coordinators"], ids["c1"])["DT"]["status"] == "Assigned"
    assert [_internal(s) for s in (*STREAMS, "ACCEPTANCE")] == [20, 20, 20, None]
    assert _post(world, "pm", "assign", numbers=_all_numbers(world)).status_code == 400

    # 3. One coordinator confirms, the other asks for less in one stream.
    confirm = [{"stream": s} for s in STREAMS]
    assert _post(world, "c1", "answer", answers=confirm).status_code == 204
    assert _post(world, "c1", "answer", answers=confirm).status_code == 400
    ask = [{"stream": "DT", "count": 6, "comment": "Site access is closed"}, *confirm[1:]]
    assert _post(world, "c2", "answer", answers=ask).status_code == 204
    asked = _of(_board(world, "pm")["coordinators"], ids["c2"])["DT"]
    assert (asked["pip"], asked["status"], asked["asked"], asked["comment"]) == (
        10, "Commented", 6, "Site access is closed")
    assert _internal("DT") == 20, "a comment changes nothing"

    # 4. The PM's number is approved at once and the Internal PIP follows.
    decide = [{"side": "coordinator", "id": ids["c2"], "stream": "DT", "count": 7},
              {"side": "contractor", "id": ids["b"], "stream": "DT", "count": 9}]
    assert _post(world, "pm", "decide", numbers=decide).status_code == 204
    board = _board(world, "pm")
    assert _of(board["coordinators"], ids["c2"])["DT"]["status"] == "Approved"
    assert _of(board["contractors"], ids["b"])["DT"]["pip"] == 9
    assert _internal("DT") == 17


def test_only_the_pm_sets_pips(world):
    for who in ("admin", "viewer", "c1", "a"):
        for path in ("assign", "decide"):
            assert _post(world, who, path, numbers=_all_numbers(world)).status_code == 403, (who, path)
        assert _post(world, who, "remind").status_code == 403


def test_nobody_answers_for_a_coordinator(world):
    _assign(world)
    for who in ("pm", "viewer"):  # no PIP of their own
        assert _post(world, who, "answer", answers=[{"stream": "DT"}]).status_code == 400
    assert _post(world, "a", "answer", answers=[{"stream": "DT"}]).status_code == 403
    assert _post(world, "c1", "answer", answers=[{"stream": "DT"}]).status_code == 204
    other = _of(_board(world, "pm")["coordinators"], world["ids"]["c2"])["DT"]
    assert other["status"] == "Assigned"


def test_another_number_needs_a_comment(world):
    _assign(world)
    for bad in ({"count": 5}, {"count": 5, "comment": "  "}, {"comment": "Too many"}):
        assert _post(world, "c1", "answer", answers=[{"stream": "DT", **bad}]).status_code == 422


def test_a_contractor_sees_its_own_pip_and_never_the_internal_one(world):
    _assign(world)
    board = _board(world, "a")
    assert board["coordinators"] == []
    assert [c["id"] for c in board["contractors"]] == [world["ids"]["a"]]
    assert _board(world, "admin")["coordinators"] == [], "Admin has no Internal PIP access"


def test_only_dt_contractors_have_a_pip(world):
    """A site contractor is left out; one that CPM also names as a site's DT
    contractor is in; one with an old PIP stays until the PM sets it to 0."""
    from app.models.reference import Contractor
    from app.models.workitem import WorkItem

    with SessionLocal() as db:
        site, both, old = (Contractor(name=n, type="site") for n in ("Builder", "Builder and DT", "Old PIP"))
        db.add_all([site, both, old])
        db.flush()
        ids = site.id, both.id, old.id
        item = db.query(WorkItem).filter_by(dt_sc_contractor_id=world["ids"]["b"]).first() or db.query(WorkItem).first()
        item_id, before = item.id, item.dt_sc_contractor_id
        item.dt_sc_contractor_id = both.id
        item.site_contractor_id = site.id
        db.commit()
    seed_plan(ids[2], *NEXT, 7)
    try:
        shown = {c["id"] for c in _board(world, "pm")["contractors"]}
        assert shown & set(ids) == {ids[1], ids[2]}
    finally:
        with SessionLocal() as db:
            db.get(WorkItem, item_id).dt_sc_contractor_id = before
            db.get(WorkItem, item_id).site_contractor_id = None
            for cid in ids:
                db.query(Contractor).filter_by(id=cid).update({"active": False})
            db.commit()


def test_assigning_covers_everybody_and_only_this_or_next_month(world):
    assert _post(world, "pm", "assign", numbers=_all_numbers(world)[:-1]).status_code == 400
    assert _post(world, "pm", "decide", numbers=_all_numbers(world)[:1]).status_code == 400, "nothing assigned"
    far = jalali.next_period(*NEXT)
    r = _post(world, "pm", "assign", numbers=_all_numbers(world), year=far[0], month=far[1])
    assert r.status_code == 400


def test_every_change_is_kept(world):
    from app.models.acceptance import AuditLog
    from app.models.coordinator_pip import CoordinatorPip

    _assign(world)
    _post(world, "c1", "answer", answers=[{"stream": "DT", "count": 4, "comment": "Permits"}])
    one = [{"side": "coordinator", "id": world["ids"]["c1"], "stream": "DT", "count": 5}]
    _post(world, "pm", "decide", numbers=one)
    _post(world, "pm", "decide", numbers=one)  # the same number again is no change
    with SessionLocal() as db:
        rows = db.query(CoordinatorPip).filter_by(coordinator_id=world["ids"]["c1"], stream="DT").order_by(
            CoordinatorPip.version).all()
        assert [(r.count, r.status, r.asked_count, r.comment, r.is_current) for r in rows] == [
            (10, "Assigned", None, None, False), (10, "Commented", 4, "Permits", False),
            (5, "Approved", 4, "Permits", True)]
        assert all(r.set_by and r.set_at for r in rows)
        last = db.query(AuditLog).filter_by(entity_type="CoordinatorPip", entity_id=rows[-1].id).order_by(
            AuditLog.id.desc()).first()
        assert (last.old_value["count"], last.new_value["count"]) == (10, 5)


def test_an_old_month_keeps_its_internal_pip(world):
    from app.models.reference import User
    from app.services import acceptance_plan

    with SessionLocal() as db:
        acceptance_plan.set_target(db, year=NOW[0], month=NOW[1], target_count=99, stream="DT",
                                   user=db.query(User).filter_by(username="test_pm").one())
        db.commit()
    _assign(world)
    assert _internal("DT", NOW) == 99


def test_the_work_behind_the_numbers(world):
    board = _board(world, "pm", NOW)
    for row in (_of(board["contractors"], world["ids"]["a"]), _of(board["coordinators"], world["ids"]["c1"])):
        assert (row["DT"]["done"], row["DT"]["holds"]) == (1, 1)
    assert _of(board["coordinators"], world["ids"]["c2"])["DT"]["holds"] == 0
    assert (board["day"], board["days"]) == (jalali.to_shamsi_date(jalali.tehran_today())[2], jalali.days_in_month(*NOW))
    # The contractor reads the same figures about itself.
    assert _of(_board(world, "a", NOW)["contractors"], world["ids"]["a"]) == _of(board["contractors"], world["ids"]["a"])


def test_home_and_notifications_follow(world):
    def todo(who) -> dict:
        from app.models.reference import User
        from app.services.action_queues import board as boards
        from app.services.action_queues.context import QueueContext, board_role
        from app.services.action_queues.registry import queues_for

        name = {"pm": "test_pm"}.get(who, f"pb_{who}")
        with SessionLocal() as db:
            user = db.query(User).filter_by(username=name).one()
            return {s.queue.key: s.count for s in boards.queue_summaries(QueueContext(db, user), queues_for(board_role(user)))}

    def bell(who) -> list[str]:
        r = world["client"].get(f"{API}/me/notifications/feed", headers=world[who])
        return [i["key"] for i in r.json()["items"] if i["kind"] == "pip_to_answer"]

    assert todo("a")["plan_submit"] == 3
    _assign(world)
    assert (todo("a")["plan_submit"], todo("c1")["pip_answer"], len(bell("c1"))) == (0, 3, 1)
    _post(world, "c1", "answer", answers=[{"stream": "DT", "count": 1, "comment": "No"}, {"stream": "ICT"}, {"stream": "CRA"}])
    assert (todo("c1")["pip_answer"], todo("pm")["plans_approve"], bell("c1")) == (0, 1, [])
    assert _post(world, "pm", "remind").status_code == 204
    assert (len(bell("c2")), bell("c1")) == (1, [])


# ---------------------------------------------------------------- the calendar
def test_shamsi_months_are_the_length_the_calendar_says():
    assert [jalali.days_in_month(NOW[0], m) for m in range(1, 12)] == [31] * 6 + [30] * 5
    assert jalali.days_in_month(NOW[0], 12) in (29, 30)


def test_tehran_today_follows_the_tehran_clock(monkeypatch):
    """23:00 UTC on a day is already the next day in Tehran (UTC+03:30)."""
    from datetime import date, datetime, timezone

    class FrozenUTC(datetime):
        @classmethod
        def now(cls, tz=None):
            moment = datetime(2026, 10, 7, 23, 0, tzinfo=timezone.utc)
            return moment.astimezone(tz) if tz else moment

    monkeypatch.setattr(jalali, "datetime", FrozenUTC)
    assert jalali.tehran_today() == date(2026, 10, 8)
