"""UEP-115: the drive test assignment history: who gave which sites to whom,
in one go, and what became of each site.

Run with:  cd backend && pytest tests/test_uep115_assignment_history.py -q
"""
import os
import sys
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest

DB_FILE = "/tmp/uep115_history_pytest.db"
os.environ["DATABASE_URL"] = f"sqlite:///{DB_FILE}"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402

from app.core import user_status  # noqa: E402
from app.core.database import SessionLocal  # noqa: E402
from app.core.security import create_access_token  # noqa: E402
from app.models.reference import Contractor, Province, Role, User  # noqa: E402
from app.models.workitem import Assignment, DriveTest, Site, Village, WorkItem  # noqa: E402
from app.services import cpm_columns as C  # noqa: E402
from tests.conftest import create_schema  # noqa: E402

API = "/api/v1/assignments/drive-tests"
START = datetime(2026, 11, 1, 8, tzinfo=timezone.utc)
PEOPLE = {"pm": ("PM", None), "north": ("Coordinator", 0), "company": ("Contractor", None), "viewer": ("Viewer", None)}


def day(n: float) -> datetime:
    return START + timedelta(days=n)


@pytest.fixture(scope="module")
def world():
    if os.path.exists(DB_FILE):
        os.remove(DB_FILE)
    create_schema()
    from app.core.bootstrap import init_db
    from app.main import app

    init_db()
    with SessionLocal() as db:
        roles = {r.name: r.id for r in db.query(Role)}
        provinces = db.query(Province).order_by(Province.id).limit(2).all()
        firms = [Contractor(name=name, type="drive_test") for name in ("Alpha", "Beta")]
        db.add_all(firms)
        db.flush()
        users = {
            name: User(username=f"h_{name}", password_hash="x", first_name=name.title(), family_name="Test", role_id=roles[role],
                       status=user_status.ACTIVE, sees_all_provinces=role in ("PM", "Viewer"),
                       provinces=[] if at is None else [provinces[at]], contractor_id=firms[0].id if role == "Contractor" else None)
            for name, (role, at) in PEOPLE.items()
        }
        db.add_all(users.values())
        db.commit()
        return SimpleNamespace(
            client=TestClient(app), pm=users["pm"].id, provinces=[p.id for p in provinces], alpha=firms[0].id, beta=firms[1].id, count=0,
            heads={n: {"Authorization": f"Bearer {create_access_token(u.id, {'ver': u.token_version})}"} for n, u in users.items()})


@pytest.fixture(autouse=True)
def empty(world):
    yield
    with SessionLocal() as db:
        for model in (DriveTest, Assignment, Village, WorkItem, Site):
            db.query(model).delete()
        db.commit()


def _site(world, *rows, province=0, dt_status="Ongoing") -> str:
    """A site with its assignments and drive tests, in the order they were made."""
    world.count += 1
    code = f"H{world.count:03d}"
    with SessionLocal() as db:
        wi = WorkItem(site=Site(site_code=code, province_id=world.provinces[province]), site_type="New Site",
                      requested_technology="2G", last_stage=C.STAGE_PERM_ONAIR, dt_status=dt_status)
        db.add(wi)
        db.flush()
        db.add(Village(work_item_id=wi.id, village_code=str(8000 + world.count), village_name="ده", first_seen_at=START))
        for row in rows:
            row.work_item_id = wi.id
            db.add(row)
            db.flush()
        db.commit()
    return code


def given(world, at, *, to=None, active=True, by="pm", **more):
    return Assignment(assignment_type="official", contractor_id=to or world.alpha, assigned_by=world.pm if by else None,
                      assigned_at=at, is_active=active, **more)


def drive_test(at, status, active=True):
    return DriveTest(execution_date=at.date(), submitted_at=at, status=status, is_active=active)


def _history(world, who="pm"):
    r = world.client.get(API, headers=world.heads[who])
    assert r.status_code == 200, r.text
    return r.json()


def _states(world, who="pm"):
    return [{s["site_code"]: s["state"] for s in batch["sites"]} for batch in _history(world, who)]


def test_sites_given_in_one_go_are_one_batch(world):
    second = timedelta(seconds=1)
    codes = [_site(world, given(world, day(0) + i * second)) for i in range(3)]
    later = _site(world, given(world, day(0.5)))
    other = _site(world, given(world, day(0) + second, to=world.beta))
    batches = _history(world)
    assert [[s["site_code"] for s in b["sites"]] for b in batches] == [[later], [other], codes]
    oldest = batches[-1]
    assert (oldest["contractor"], oldest["assigned_by"], oldest["owed"]) == ("Alpha", "Pm Test", 3)
    assert oldest["code"] == f"DT-{oldest['id']}" and oldest["due_at"] > oldest["assigned_at"]
    assert oldest["sites"][0]["villages"][0]["name"] == "ده"


def test_what_became_of_each_site(world):
    rows = {
        "waiting": [given(world, day(0))],
        "review": [given(world, day(0)), drive_test(day(2), "Submitted")],
        "done": [given(world, day(0)), drive_test(day(2), "Approved")],
        "returned": [given(world, day(0), returned_at=day(1), return_reason="Road")],
    }
    codes = {_site(world, *made): state for state, made in rows.items()}
    [batch] = _history(world)
    assert {s["site_code"]: s["state"] for s in batch["sites"]} == codes
    assert (batch["done"], batch["review"], batch["owed"]) == (1, 1, 1)


def test_a_send_back_belongs_to_the_assignment_before_it(world):
    first = [given(world, day(0), active=False), drive_test(day(2), "Rejected", active=False), given(world, day(3), round_no=2)]
    open_site = _site(world, *first)
    assert _states(world) == [{open_site: "sent_back"}]
    again = [given(world, day(0), active=False), drive_test(day(2), "Rejected", active=False), given(world, day(3), round_no=2),
             drive_test(day(5), "Approved")]
    passed = _site(world, *again)
    assert _states(world) == [{open_site: "sent_back", passed: "done"}]


def test_the_aging_counts_to_the_last_answer_and_the_reason_is_the_send_backs(world):
    back = drive_test(day(2), "Rejected")
    back.coordinator_comment = "No CRA folder"
    _site(world, given(world, day(0)), back)
    _site(world, given(world, day(1), returned_at=day(3), return_reason="Road"))
    _site(world, given(world, day(5)), drive_test(day(9), "Approved"))
    answered, handed_back, sent_back = _history(world)
    assert (answered["aging_days"], answered["sites"][0]["reason"]) == (4, None)
    assert (handed_back["aging_days"], handed_back["sites"][0]["reason"]) == (2, "Road")
    # The contractor still has this one, so it counts up to now.
    assert sent_back["aging_days"] == max((datetime.now(timezone.utc) - day(0)).days, 0)
    assert sent_back["sites"][0]["reason"] == "No CRA folder"


def test_a_moved_site_is_in_both_batches(world):
    code = _site(world, given(world, day(0), active=False), given(world, day(4), to=world.beta), drive_test(day(6), "Submitted"))
    assert _states(world) == [{code: "review"}, {code: "moved"}]
    assert [b["owed"] for b in _history(world)] == [0, 0]


def test_a_site_moved_in_its_second_round_is_an_assignment(world):
    code = _site(world, given(world, day(0), active=False), drive_test(day(1), "Returned", active=False),
                 given(world, day(2), round_no=2, active=False), given(world, day(3), to=world.beta, round_no=2))
    assert _states(world) == [{code: "waiting"}, {code: "moved"}]


def test_what_the_cpm_brought_is_done_and_says_so(world):
    code = _site(world, given(world, day(0), by=None, source="import"), dt_status=C.DT_STATUS_DONE)
    [batch] = _history(world)
    assert batch["assigned_by"] == "CPM"
    assert batch["sites"][0] | {"site_code": code, "state": "done"} == batch["sites"][0]


def test_a_coordinator_sees_the_sites_of_their_provinces(world):
    near = _site(world, given(world, day(0)))
    _site(world, given(world, day(0)), province=1)
    assert _states(world, "north") == [{near: "waiting"}]
    assert len(_states(world)[0]) == 2


def test_who_may_not_read_it(world):
    for who in ("company", "viewer"):
        assert world.client.get(API, headers=world.heads[who]).status_code == 403


def test_the_reads_do_not_grow_with_the_sites(world):
    from sqlalchemy import event

    from app.core.database import engine

    def reads():
        seen = []

        def count(*_):
            seen.append(1)

        event.listen(engine, "before_cursor_execute", count)
        _history(world)
        event.remove(engine, "before_cursor_execute", count)
        return len(seen)

    _site(world, given(world, day(0)), drive_test(day(1), "Submitted"))
    reads()  # the first request also reads what stays in memory
    one = reads()
    for i in range(6):
        _site(world, given(world, day(i)), drive_test(day(i + 1), "Submitted"))
    assert reads() == one
