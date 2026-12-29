"""UEP-114: the assignment owner, the pasted list, and moving sites.

* The PM chooses one coordinator; the database takes one at a time.
* The owner assigns, undoes and moves in every province, and sees the rest of
  UEP in the own provinces only. Other coordinators read their own progress.
* A pasted list says, line by line, what can be assigned, and why not.

Run with:  cd backend && pytest tests/test_uep114_assignment_owner.py -q
"""
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest

DB_FILE = "/tmp/uep114_owner_pytest.db"
os.environ["DATABASE_URL"] = f"sqlite:///{DB_FILE}"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON, select  # noqa: E402
from sqlalchemy.exc import IntegrityError  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402

from app.core import access, user_status  # noqa: E402
from app.core.database import SessionLocal  # noqa: E402
from app.core.security import create_access_token  # noqa: E402
from app.models.acceptance import AuditLog, Notification  # noqa: E402
from app.models.access import UserFeatureOverride  # noqa: E402
from app.models.health_check import HcAssignment, HcRemediation, HcTask  # noqa: E402
from app.models.reference import Contractor, Province, Role, User  # noqa: E402
from app.models.workitem import Assignment, DriveTest, Site, Village, WorkItem  # noqa: E402
from app.services import cpm_columns as C  # noqa: E402
from app.services.site_lines import read_line, type_key  # noqa: E402
from tests.conftest import create_schema  # noqa: E402

API = "/api/v1"
NOW = datetime.now(timezone.utc)
pg_only = pytest.mark.skipif(not os.environ.get("UEP_TEST_SUITE_URL"), reason="SQLite has no row locks")


# --------------------------------------------------------------------------
# World: two provinces, a coordinator in each, and one of every other role
# --------------------------------------------------------------------------
PEOPLE = {
    "pm": ("PM", None), "north": ("Coordinator", 0), "south": ("Coordinator", 1),
    "viewer": ("Viewer", None), "admin": ("Admin", None), "company": ("Contractor", None),
}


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
        first, second = Contractor(name="Alpha", type="drive_test"), Contractor(name="Beta", type="drive_test")
        db.add_all([first, second])
        db.flush()
        users = {}
        for name, (role, at) in PEOPLE.items():
            users[name] = User(
                username=f"o_{name}", password_hash="x", first_name=name.title(), family_name="Test", role_id=roles[role],
                status=user_status.ACTIVE, sees_all_provinces=at is None and role != "Contractor",
                provinces=[] if at is None else [provinces[at]], contractor_id=first.id if role == "Contractor" else None)
        db.add_all(users.values())
        db.commit()
        out = SimpleNamespace(
            client=TestClient(app), ids={n: u.id for n, u in users.items()}, provinces=[p.id for p in provinces],
            alpha=first.id, beta=second.id, count=0, roles=roles,
            heads={n: {"Authorization": f"Bearer {create_access_token(u.id, {'ver': u.token_version})}"} for n, u in users.items()})
    return out


def _call(world, who, method, path, body=None, **params):
    kw = {"params": params} if params else {}
    if body is not None:
        kw["json"] = body
    return getattr(world.client, method)(f"{API}{path}", headers=world.heads[who], **kw)


def _choose(world, who, by="pm"):
    return _call(world, by, "put", "/assignment-owner", {"user_id": world.ids[who] if who else None})


@pytest.fixture
def owner(world):
    """The coordinator of the north is the owner; nobody is, afterwards."""
    r = _choose(world, "north")
    assert r.status_code == 200, r.text
    yield "north"
    _choose(world, None)


@pytest.fixture
def nobody(world):
    _choose(world, None)


def _site(world, province=1, *, step="new", site_type="New Site", code=None) -> SimpleNamespace:
    """A site at one step of the way, in the south unless told otherwise."""
    world.count += 1
    code = code or f"T{world.count:04d}"
    with SessionLocal() as db:
        site = db.query(Site).filter_by(site_code=code).first() or Site(site_code=code, province_id=world.provinces[province])
        wi = WorkItem(site=site, site_type=site_type, requested_technology="2G", last_stage=C.STAGE_PERM_ONAIR)
        db.add(wi)
        db.flush()
        db.add(Village(work_item_id=wi.id, village_code=str(9000 + world.count), village_name="ده",
                       first_seen_at=NOW - timedelta(days=30)))
        _bring_to(db, world, wi, step)
        db.commit()
        return SimpleNamespace(id=wi.id, code=code)


def _check(db, world, wi, *, result=None, reviewed=False):
    batch = HcAssignment(code=f"HC-{wi.id}-{result}", contractor_id=world.alpha, assigned_by=world.ids["pm"],
                         assigned_at=NOW, status="Open")
    task = HcTask(assignment=batch, work_item_id=wi.id, round_no=1, overall_result=result,
                  completed_at=NOW if result else None, reviewed_at=NOW if reviewed else None)
    db.add(task)
    db.flush()
    return task


def _test(db, world, wi, status):
    db.add(Assignment(work_item_id=wi.id, assignment_type="official", contractor_id=world.beta, assigned_by=world.ids["pm"],
                      assigned_at=NOW, is_active=True))
    if status:
        db.add(DriveTest(work_item_id=wi.id, execution_date=NOW.date(), status=status, submitted_at=NOW, is_active=True))


def _bring_to(db, world, wi, step):
    if step == "off_air":
        wi.last_stage = "Planning"
    elif step == "in_check":
        _check(db, world, wi)
    elif step == "to_confirm":
        _check(db, world, wi, result="Ready")
    elif step in ("fix", "fixed"):
        task = _check(db, world, wi, result="NotReady", reviewed=True)
        db.add(HcRemediation(hc_task_id=task.id, work_item_id=wi.id, opened_at=NOW, closed_at=NOW if step == "fixed" else None,
                             problem_category_id=_category(db)))
    elif step in ("passed", "in_test", "tested"):
        _check(db, world, wi, result="Ready", reviewed=True)
        if step != "passed":
            _test(db, world, wi, "Submitted" if step == "tested" else None)
            wi.dt_status = "Ongoing"
    elif step == "done":
        wi.dt_status = "Done"


def _category(db) -> int:
    from app.models.reference import ProblemCategory

    return db.query(ProblemCategory.id).order_by(ProblemCategory.id).first()[0]


def _check_list(world, who, process, *lines):
    r = _call(world, who, "post", "/assignments/check", {"process": process, "lines": list(lines)})
    assert r.status_code == 200, r.text
    return r.json()["rows"]


def _assign_hc(world, who, *ids):
    return _call(world, who, "post", "/hc/assignments", {"contractor_id": world.alpha, "work_item_ids": list(ids)})


def _assign_dt(world, who, *ids):
    return _call(world, who, "post", "/work-items/assign",
                 {"contractor_id": world.alpha, "work_item_ids": list(ids), "assignment_type": "official"})


# --------------------------------------------------------------------------
# Choosing the owner
# --------------------------------------------------------------------------
def test_the_pm_chooses_and_replaces_the_owner(world, nobody):
    body = _call(world, "pm", "get", "/assignment-owner").json()
    assert body["owner_id"] is None
    assert {p["full_name"] for p in body["coordinators"]} >= {"North Test", "South Test"}
    assert all(set(p) == {"id", "full_name", "provinces"} for p in body["coordinators"])
    assert _choose(world, "north").json()["owner_id"] == world.ids["north"]
    assert _choose(world, "south").json()["owner_id"] == world.ids["south"]
    # The first one stops at once.
    assert "assign_all_provinces" not in _call(world, "north", "get", "/me/access").json()["features"]
    assert _call(world, "south", "get", "/me/access").json()["features"]["assign_all_provinces"] == "edit"
    assert _call(world, "north", "get", "/assignment-owner/name").json() == {"full_name": "South Test"}
    assert _choose(world, None).json()["owner_id"] is None
    assert _call(world, "north", "get", "/assignment-owner/name").json() == {"full_name": None}


@pytest.mark.parametrize("who, code", [("admin", 200), ("north", 403), ("viewer", 403), ("company", 403)])
def test_who_may_choose(world, nobody, who, code):
    assert _choose(world, "north", by=who).status_code == code
    assert _call(world, who, "get", "/assignment-owner").status_code == code


def test_only_an_active_coordinator_can_be_the_owner(world, nobody):
    for who in ("viewer", "company", "pm"):
        assert _choose(world, who).status_code == 422
    assert _call(world, "pm", "put", "/assignment-owner", {"user_id": 999999}).status_code == 422
    assert _call(world, "pm", "put", "/assignment-owner", {}).status_code == 422, "an empty body removes nobody"


def test_every_choice_is_in_the_history(world, owner):
    with SessionLocal() as db:
        last = db.query(AuditLog).order_by(AuditLog.id.desc()).first()
    assert (last.user_id, last.entity_id, last.new_value["feature"], last.new_value["effective"]) == (
        world.ids["pm"], world.ids["north"], "assign_all_provinces", "edit")


def test_the_access_page_cannot_give_it(world, owner):
    south, role = world.ids["south"], world.roles["Coordinator"]
    r = _call(world, "admin", "put", f"/admin/access/users/{south}/overrides/assign_all_provinces", {"level": "edit", "reason": "x"})
    assert r.status_code == 422 and "Assignment owner" in r.json()["detail"]
    r = _call(world, "admin", "put", f"/admin/access/roles/{role}", {"grants": {"assign_all_provinces": "edit"}})
    assert r.status_code == 422
    # Saving the owner's whole Access tab with a reason changes nothing here.
    north = world.ids["north"]
    r = _call(world, "admin", "put", f"/admin/access/users/{north}/overrides",
              {"levels": {"assign_all_provinces": "edit", "hc_assign": "view"}, "reason": "Checked"})
    assert r.status_code == 200, r.text


def test_the_database_takes_one_owner(world, owner):
    with SessionLocal() as db, pytest.raises(IntegrityError):
        db.add(UserFeatureOverride(user_id=world.ids["south"], feature_key="assign_all_provinces", level="edit", reason="x"))
        db.commit()


@pytest.mark.parametrize("change", ["role", "status"])
def test_an_owner_who_leaves_is_no_owner(world, nobody, change):
    _choose(world, "south")
    uid = world.ids["south"]
    if change == "role":
        r = _call(world, "admin", "patch", f"/admin/users/{uid}", {"role_id": world.roles["Viewer"], "sees_all_provinces": True})
    else:
        r = _call(world, "admin", "post", f"/admin/users/{uid}/status", {"status": "Suspended", "reason": "Left"})
    assert r.status_code == 200, r.text
    try:
        assert _call(world, "pm", "get", "/assignment-owner").json()["owner_id"] is None
        assert _choose(world, "south").status_code == 422
    finally:
        with SessionLocal() as db:
            user = db.get(User, uid)
            user.role_id, user.status, user.sees_all_provinces = world.roles["Coordinator"], user_status.ACTIVE, False
            user.provinces = [db.get(Province, world.provinces[1])]
            db.commit()
            world.heads["south"] = {"Authorization": f"Bearer {create_access_token(uid, {'ver': user.token_version})}"}


# --------------------------------------------------------------------------
# What the owner may do, and what the others may not
# --------------------------------------------------------------------------
def test_the_owner_assigns_undoes_and_sees_every_province(world, owner):
    new, passed = _site(world), _site(world, step="passed")
    assert new.id in {r["work_item_id"] for r in _call(world, owner, "get", "/hc/basket").json()}
    assert passed.id in {r["work_item_id"] for r in _call(world, owner, "get", "/hc/queues/dt-assignment").json()}

    made = _assign_hc(world, owner, new.id)
    assert made.status_code == 201, made.text
    batch = made.json()["id"]
    assert batch in {b["id"] for b in _call(world, owner, "get", "/hc/assignments").json()}
    assert _call(world, owner, "get", f"/hc/assignments/{batch}").status_code == 200
    assert _call(world, owner, "post", f"/hc/assignments/{batch}/undo").status_code == 200

    made = _assign_dt(world, owner, passed.id)
    assert made.status_code == 200, made.text
    assert _call(world, owner, "post", f"/work-items/assign/{made.json()['batch_id']}/undo").status_code == 200
    assert _call(world, owner, "post", f"/work-items/{passed.id}/assignment",
                 {"assignment_type": "official", "contractor_id": world.alpha}).status_code == 200


def test_the_owner_opens_a_site_from_the_assign_page(world, owner):
    far = _site(world)
    for path in (f"/hc/sites/{far.id}/card", f"/hc/sites/{far.id}/history"):
        assert _call(world, owner, "get", path).status_code == 200
    _choose(world, None)
    assert _call(world, "north", "get", f"/hc/sites/{far.id}/card").status_code == 404


def test_outside_assigning_the_owner_keeps_the_own_provinces(world, owner):
    far, near = _site(world, step="to_confirm"), _site(world, 0, step="to_confirm")
    seen = {r["work_item_id"] for r in _call(world, owner, "get", "/hc/results").json()}
    assert near.id in seen and far.id not in seen
    listed = {r["id"] for r in _call(world, owner, "get", "/explorer/sites", limit=100).json()["items"]}
    assert near.id in listed and far.id not in listed
    assert _call(world, owner, "get", f"/work-items/{far.id}").status_code == 404
    with SessionLocal() as db:
        task = db.scalar(select(HcTask.id).where(HcTask.work_item_id == far.id))
        assert not db.get(User, world.ids["north"]).sees_all_provinces, "the grant is never written to the account"
    assert _call(world, owner, "post", f"/hc/tasks/{task}/review", {"problem_categories": []}).status_code == 404


def test_another_coordinator_only_reads_the_own_provinces(world, owner):
    here, there = _site(world), _site(world, 0)
    rows = {r["work_item_id"] for r in _call(world, "south", "get", "/hc/basket").json()}
    assert here.id in rows and there.id not in rows
    assert _call(world, "south", "get", "/drive-test/pipeline/summary").status_code == 200
    assert _assign_hc(world, "south", here.id).status_code == 403
    assert _assign_dt(world, "south", here.id).status_code == 403
    for method, path, body in (
        ("post", "/assignments/check", {"process": "hc", "lines": [here.code]}),
        ("get", "/assignments/with-contractors?process=hc", None),
        ("post", "/assignments/move", {"process": "hc", "work_item_ids": [here.id], "contractor_id": world.beta, "reason": "x"}),
        ("post", f"/work-items/{here.id}/assignment", {"assignment_type": "official", "contractor_id": world.alpha}),
    ):
        for who in ("south", "viewer", "company", "admin"):
            assert _call(world, who, method, path, body).status_code == 403, (who, path)


def test_the_pm_assigns_with_or_without_an_owner(world, nobody):
    assert _assign_hc(world, "pm", _site(world).id).status_code == 201
    _choose(world, "north")
    assert _assign_hc(world, "pm", _site(world).id).status_code == 201
    _choose(world, None)


def test_a_replaced_owner_with_an_open_page_is_refused(world, owner):
    site = _site(world)
    _choose(world, "south")
    assert _assign_hc(world, "north", site.id).status_code == 403


def test_the_export_holds_what_the_page_shows(world, owner):
    far = _site(world)
    r = _call(world, owner, "post", "/drive-test/lists/hc-assign/export", {"work_item_ids": [far.id]})
    assert r.status_code == 200
    with SessionLocal() as db:
        rows = [a.new_value["rows"] for a in db.query(AuditLog).order_by(AuditLog.id.desc()).limit(1)]
    assert rows == [1]


# --------------------------------------------------------------------------
# Home and notices
# --------------------------------------------------------------------------
def _home(world, who) -> dict:
    body = _call(world, who, "get", "/me/home").json()
    return {t["queue_key"]: t for t in [*body["rail_tickets"], *(t for g in body["groups"] for t in g["tickets"])]}


def test_home_counts_the_owners_sites_in_every_province(world, owner):
    _site(world), _site(world, step="passed")
    owners, pms, others = _home(world, owner), _home(world, "pm"), _home(world, "south")
    for key in ("hc_assign", "dt_assign"):
        assert owners[key]["count"] == pms[key]["count"] > 0
        assert key not in others
    # Everything else on the owner's Home is of the own provinces.
    assert owners["hc_review"]["count"] < pms["hc_review"]["count"]


def test_the_list_behind_homes_number_opens_on_the_assign_page(world, owner):
    far = _site(world, step="passed")
    rows = _call(world, owner, "get", "/me/queues/dt_assign/items", q=far.code).json()["items"]
    assert [r["url"] for r in rows] == [f"/drive-test?tab=assign&q={far.code}"]
    assert _call(world, "south", "get", "/me/queues/dt_assign/items").status_code == 404


def test_a_returned_site_tells_the_pm_and_the_owner(world, owner):
    site = _site(world, step="passed")
    _assign_dt(world, "pm", site.id)
    r = _call(world, "company", "post", f"/work-items/{site.id}/return-to-coordinator", {"reason": "The road is closed"})
    assert r.status_code == 200, r.text
    with SessionLocal() as db:
        told = {n.user_id for n in db.query(Notification).filter_by(type="AssignmentReturned", related_entity_id=site.id)}
    assert {world.ids["pm"], world.ids["north"]} <= told
    assert world.ids["south"] not in told


# --------------------------------------------------------------------------
# Reading a line
# --------------------------------------------------------------------------
@pytest.mark.parametrize("line, code, kind", [
    ("S1300-New site", "S1300", "new"), ("s1300 - NEW SITE", "S1300", "new"), ("S1300–Upgrade", "S1300", "upgrade"),
    ("S۱۳۰۰-New", "S1300", "new"), ("S1300", "S1300", ""), ("S1300 Upgrade", "S1300", "upgrade"),
    ("EVID-0001-New Site", "EVID-0001", "new"), ("No Site ID-2417001-New site", "NO SITE ID-2417001", "new"),
])
def test_a_line_is_read_generously(line, code, kind):
    assert (code, kind) in read_line(line).cuts


def test_an_empty_line_and_odd_types():
    assert read_line(" - ").cuts == (("", ""),)
    assert type_key("New_Site") == type_key("new site") == "new"
    assert type_key(None) == ""


# --------------------------------------------------------------------------
# Checking a list
# --------------------------------------------------------------------------
WHY = {
    "hc": {"in_check": "In health check with Alpha", "to_confirm": "Its result waits for a check", "fix": "A problem is still open",
           "passed": "Health check is passed", "in_test": "In drive test with Beta", "tested": "Drive test waits for review",
           "done": "Drive test is done", "off_air": "Not on air yet"},
    "dt": {"new": "No health check yet", "in_check": "In health check with Alpha", "to_confirm": "Its result waits for a check",
           "fix": "A problem is still open", "fixed": "Needs another health check", "in_test": "In drive test with Beta",
           "tested": "Drive test waits for review", "done": "Drive test is done", "off_air": "Not on air yet"},
}
READY = {"hc": ("new", "fixed"), "dt": ("passed",)}


@pytest.mark.parametrize("process", ["hc", "dt"])
def test_each_line_says_yes_or_why_not(world, owner, process):
    steps = [*READY[process], *WHY[process]]
    sites = [_site(world, step=step) for step in steps]
    rows = _check_list(world, owner, process, *(f"{s.code}-New site" for s in sites))
    assert [r["work_item_id"] for r in rows] == [s.id for s in sites]
    said = {step: (r["state"], r["reason"]) for step, r in zip(steps, rows, strict=True)}
    assert said == {**{s: ("ready", None) for s in READY[process]}, **{s: ("blocked", why) for s, why in WHY[process].items()}}
    # Whatever the list calls ready, the assignment accepts.
    ready = [r["work_item_id"] for r in rows if r["state"] == "ready"]
    send = _assign_hc if process == "hc" else _assign_dt
    assert send(world, owner, *ready).status_code in (200, 201)


def test_types_repeats_and_unknown_sites(world, owner):
    one, two = _site(world), _site(world, code="TWIN-1")
    twin = _site(world, code="TWIN-1", site_type="Upgrade")
    rows = _check_list(world, owner, "hc", one.code, f"{one.code} New", f"{one.code}-Upgrade", "TWIN-1", "twin-1-upgrade",
                       "TWIN-1-New site", "Nowhere-New site")
    assert [(r["state"], r["reason"], r["work_item_id"]) for r in rows] == [
        ("ready", None, one.id), ("repeated", None, one.id), ("blocked", "This site is New site", None),
        ("blocked", "Two types: add New site or Upgrade", None), ("ready", None, twin.id), ("ready", None, two.id),
        ("blocked", "Not found, check the site ID", None)]
    assert rows[0]["villages"] and rows[0]["province"]


def test_the_list_takes_500_lines_and_no_more(world, owner):
    lines = [f"Q{n}-New site" for n in range(501)]
    assert len(_check_list(world, owner, "hc", *lines[:500])) == 500
    assert _call(world, owner, "post", "/assignments/check", {"process": "hc", "lines": lines}).status_code == 422
    assert _call(world, owner, "post", "/assignments/check", {"process": "hc", "lines": ["x" * 201]}).status_code == 422


def test_the_same_site_twice_is_assigned_once(world, owner):
    site = _site(world)
    r = _assign_hc(world, owner, site.id, site.id)
    assert r.status_code == 201 and len(r.json()["tasks"]) == 1


# --------------------------------------------------------------------------
# Moving sites to another contractor
# --------------------------------------------------------------------------
def _move(world, who, process, contractor, *ids, reason="Alpha has no team there"):
    return _call(world, who, "post", "/assignments/move",
                 {"process": process, "work_item_ids": list(ids), "contractor_id": contractor, "reason": reason})


def test_the_owner_moves_health_checks_together(world, owner):
    sites = [_site(world) for _ in range(3)]
    batch = _assign_hc(world, "pm", *(s.id for s in sites)).json()["id"]
    held = {r["work_item_id"]: r["contractor"] for r in _call(world, owner, "get", "/assignments/with-contractors", process="hc").json()}
    assert all(held[s.id] == "Alpha" for s in sites)

    assert _move(world, owner, "hc", world.beta, sites[0].id, sites[1].id).json() == {"moved": 2}
    with SessionLocal() as db:
        tasks = {t.work_item_id: t.assignment for t in db.query(HcTask).filter(HcTask.work_item_id.in_([s.id for s in sites]))}
        assert [tasks[s.id].contractor_id for s in sites] == [world.beta, world.beta, world.alpha]
        assert tasks[sites[0].id].id == tasks[sites[1].id].id, "one move is one batch"
        assert db.query(AuditLog).order_by(AuditLog.id.desc()).first().new_value["reason"] == "Alpha has no team there"
    # The last site leaves an empty batch, which goes too.
    assert _move(world, owner, "hc", world.beta, sites[2].id).status_code == 200
    with SessionLocal() as db:
        assert db.get(HcAssignment, batch) is None


def test_the_owner_moves_drive_tests(world, owner):
    site = _site(world, step="passed")
    _assign_dt(world, "pm", site.id)
    assert _move(world, owner, "dt", world.beta, site.id).status_code == 200
    with SessionLocal() as db:
        active = db.query(Assignment).filter_by(work_item_id=site.id, is_active=True).one()
        assert active.contractor_id == world.beta
    row = next(r for r in _call(world, "pm", "get", "/assignments/with-contractors", process="dt").json() if r["work_item_id"] == site.id)
    assert row["contractor"] == "Beta"


@pytest.mark.parametrize("process, step", [("hc", "to_confirm"), ("hc", "new"), ("dt", "tested"), ("dt", "passed")])
def test_nothing_moves_when_one_site_cannot(world, owner, process, step):
    good = _site(world, step="in_check" if process == "hc" else "in_test")
    to = world.beta if process == "hc" else world.alpha
    r = _move(world, owner, process, to, good.id, _site(world, step=step).id)
    assert r.status_code == 409, r.text
    held = next(r for r in _call(world, owner, "get", "/assignments/with-contractors", process=process).json() if r["work_item_id"] == good.id)
    assert held["contractor_id"] != to


def test_a_move_needs_another_contractor_and_a_reason(world, owner):
    site = _site(world, step="in_check")
    r = _move(world, owner, "hc", world.alpha, site.id)
    assert r.status_code == 409 and r.json()["detail"] == f"{site.code} is already with Alpha."
    assert _move(world, owner, "hc", world.beta, site.id, reason="  ").status_code == 422
    assert _move(world, owner, "hc", 999999, site.id).status_code == 404


# --------------------------------------------------------------------------
# At the same moment (PostgreSQL)
# --------------------------------------------------------------------------
def _together(*calls) -> list[int]:
    with ThreadPoolExecutor(len(calls)) as pool:
        return sorted(r.status_code for r in pool.map(lambda call: call(), calls))


@pg_only
def test_two_people_assigning_one_site_leave_one_check(world, owner):
    for _ in range(5):
        site = _site(world)
        assert _together(lambda s=site: _assign_hc(world, "pm", s.id), lambda s=site: _assign_hc(world, owner, s.id)) == [201, 409]


@pg_only
def test_two_people_choosing_an_owner_leave_one(world, nobody):
    for _ in range(5):
        assert _together(lambda: _choose(world, "north"), lambda: _choose(world, "south", by="admin")) == [200, 200]
        with SessionLocal() as db:
            assert db.query(UserFeatureOverride).filter_by(feature_key="assign_all_provinces").count() == 1
    access.invalidate()
    _choose(world, None)
