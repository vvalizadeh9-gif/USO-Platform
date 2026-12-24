"""The production audit of December 2026: what stopped the go-live, kept fixed.

* a CPM file with a changed site type and a launch date imports, and accepting
  the change keeps the date;
* the import opens the acceptance cases itself, in groups, so the first Home
  after it does not;
* a drive test is decided once;
* a fix can move to a team that already closed one on the same check;
* a contractor sees every unanswered health check, however old;
* the same save twice at once is a 409 with a sentence, not a server error.
"""
import json
import os
import sys
from datetime import date, datetime, timedelta, timezone

import openpyxl
import pytest

DB = "/tmp/uep_production_audit_pytest.db"
os.environ["DATABASE_URL"] = f"sqlite:///{DB}"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON, event, func, select  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402

from app.core.database import SessionLocal, engine  # noqa: E402
from tests.conftest import create_schema, login_as_role, login_form, sample_cpm_path  # noqa: E402

SRC = sample_cpm_path()
NOW = datetime.now(timezone.utc)


@pytest.fixture(scope="module")
def client():
    if os.path.exists(DB):
        os.remove(DB)
    create_schema()
    from app.main import app

    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="module")
def admin(client):
    r = client.post("/api/v1/auth/login", data=login_form(client))
    return r.cookies["uep_session"]


@pytest.fixture(scope="module")
def pm(client, admin):
    return login_as_role(client, admin, "PM")


@pytest.fixture(scope="module")
def imported(client):
    """The first import, with how many statements the cases took."""
    if not SRC:
        pytest.skip("no sample CPM workbook available")
    from app.services.cpm_import import CpmImportService

    case_inserts = []

    def note(_conn, _cur, statement, *_):
        if statement.startswith(("INSERT INTO acceptance_cases", "INSERT INTO acceptance_case_events")):
            case_inserts.append(statement)

    event.listen(engine, "after_cursor_execute", note)
    try:
        with SessionLocal() as db:
            CpmImportService(db, user_id=1).import_file(SRC, "first.xlsx")
    finally:
        event.remove(engine, "after_cursor_execute", note)
    return case_inserts


def test_the_import_opens_every_case_in_groups(imported):
    from app.models.acceptance_case import AcceptanceCase
    from app.services.acceptance_cases import sync

    with SessionLocal() as db:
        cases = db.scalar(select(func.count(AcceptanceCase.id)))
        owed = 2 * len(sync.universe_villages(db))
        assert cases == owed
        assert sync.ensure_cases(db) == 0  # nothing left for the first Home
    if cases > 20:
        assert len(imported) < cases


def test_a_changed_site_type_with_a_launch_date_imports_and_applies(client, imported, admin):
    from app.models.acceptance import CpmChangeRequest
    from app.models.workitem import Site, WorkItem
    from app.services import cpm_columns as C
    from app.services.cpm_import import CpmImportService

    book = openpyxl.load_workbook(SRC)
    sheet = book["CPM"]
    row = 4  # the header is on row 3
    code = sheet.cell(row=row, column=C.COL["site_code"] + 1).value
    sheet.cell(row=row, column=C.COL["site_type"] + 1, value="Changed type")
    sheet.cell(row=row, column=C.COL["launch_date_greg"] + 1, value=datetime(2026, 5, 4))
    changed = "/tmp/uep_production_audit_changed.xlsx"
    book.save(changed)

    with SessionLocal() as db:
        CpmImportService(db, user_id=1).import_file(changed, "changed.xlsx")
        request = db.query(CpmChangeRequest).filter_by(change_type="site_type", site_code=str(code)).one()
        assert json.loads(request.payload_json)["fields"]["launch_date_gregorian"] == "2026-05-04"
        request_id = request.id

    decided = client.post(
        f"/api/v1/admin/cpm/change-requests/{request_id}/decide",
        headers={"Authorization": f"Bearer {admin}"}, json={"decision": "Accepted"},
    )
    assert decided.status_code == 200, decided.text
    with SessionLocal() as db:
        made = db.execute(
            select(WorkItem).join(Site).where(Site.site_code == str(code), WorkItem.site_type == "Changed type")
        ).scalar_one()
        assert made.launch_date_gregorian == date(2026, 5, 4)


@pytest.fixture(scope="module")
def field(client, imported):
    """A contractor with a site, and what the workflow tests hang on it."""
    from app.models.reference import Contractor
    from app.models.workitem import WorkItem

    with SessionLocal() as db:
        firm = Contractor(name="Audit Firm", type="drive_test")
        db.add(firm)
        db.flush()
        site = db.query(WorkItem).order_by(WorkItem.id).first()
        db.commit()
        return {"contractor": firm.id, "site": site.id}


def test_a_drive_test_is_decided_once(client, pm, field):
    from app.models.workitem import DriveTest

    with SessionLocal() as db:
        test = DriveTest(work_item_id=field["site"], execution_date=date(2026, 12, 1), status="Submitted",
                         submitted_at=NOW, is_active=True)
        db.add(test)
        db.commit()
        test_id = test.id

    def decide(decision, comment):
        return client.post(f"/api/v1/drive-tests/{test_id}/coordinator-review", headers=pm,
                           json={"decision": decision, "comment": comment})

    assert decide("Approved", None).status_code == 200
    second = decide("Returned", "Wrong site")
    assert second.status_code == 409
    assert "already decided" in second.json()["detail"]
    with SessionLocal() as db:
        assert db.get(DriveTest, test_id).status == "Approved"


def _task(db, field, *, code, **values):
    from app.models.health_check import HcAssignment, HcTask

    batch = HcAssignment(code=code, contractor_id=field["contractor"], assigned_at=NOW, status="Open")
    db.add(batch)
    db.flush()
    task = HcTask(hc_assignment_id=batch.id, work_item_id=field["site"], round_no=1, **values)
    db.add(task)
    db.flush()
    return task


def test_a_fix_moves_to_a_team_that_already_closed_one(client, pm, field):
    from app.models.health_check import HcRemediation
    from app.models.reference import ProblemCategory

    with SessionLocal() as db:
        first, second = db.query(ProblemCategory).order_by(ProblemCategory.id).limit(2)
        task = _task(db, field, code="HC-MOVE", overall_result="NotReady", completed_at=NOW)
        closed = HcRemediation(hc_task_id=task.id, work_item_id=field["site"], problem_category_id=first.id,
                               owner_role_id=first.owner_role_id, status="Fixed", opened_at=NOW, closed_at=NOW)
        moving = HcRemediation(hc_task_id=task.id, work_item_id=field["site"], problem_category_id=second.id,
                               owner_role_id=second.owner_role_id, status="Open", opened_at=NOW,
                               due_at=NOW + timedelta(days=3), reroute_to_category_id=first.id,
                               reroute_reason="Theirs", reroute_at=NOW)
        db.add_all([closed, moving])
        db.commit()
        closed_id, moving_id, target = closed.id, moving.id, first.id

    moved = client.post(f"/api/v1/hc/fixes/{moving_id}/reroute/decide", headers=pm, json={"approve": True})
    assert moved.status_code == 200, moved.text
    with SessionLocal() as db:
        assert db.get(HcRemediation, moving_id).problem_category_id == target
        assert db.get(HcRemediation, closed_id).closed_at is not None  # history is untouched


def test_an_old_unanswered_check_is_never_dropped(client, field, monkeypatch):
    from app.models.health_check import HcAssignment
    from app.services import health_check

    monkeypatch.setattr(health_check, "RECENT_BATCHES", 3)
    with SessionLocal() as db:
        oldest = _task(db, field, code="HC-OLD").hc_assignment_id
        for n in range(6):
            _task(db, field, code=f"HC-DONE-{n}", overall_result="Ready", completed_at=NOW)
        db.commit()
        mine = select(HcAssignment).where(HcAssignment.contractor_id == field["contractor"])
        shown = health_check.open_and_recent_batches(db, mine)
        assert [b.id for b in shown] == sorted((b.id for b in shown), reverse=True)
        assert oldest in {b.id for b in shown}
        assert sum(all(t.overall_result for t in b.tasks) for b in shown) == 3


def test_saved_twice_at_once_is_a_sentence(client):
    from sqlalchemy.exc import IntegrityError

    from app.main import SAVED_MEANWHILE, saved_meanwhile

    class Request:
        class url:  # noqa: N801 -- the shape of starlette's
            path = "/x"

    twice = saved_meanwhile(Request, IntegrityError("", {}, Exception("UNIQUE constraint failed: t.a")))
    assert twice.status_code == 409 and SAVED_MEANWHILE in twice.body.decode()
    other = saved_meanwhile(Request, IntegrityError("", {}, Exception("NOT NULL constraint failed: t.a")))
    assert other.status_code == 500


@pytest.mark.skipif(not os.environ.get("UEP_TEST_SUITE_URL"), reason="SQLite has no row locks")
def test_two_decisions_at_the_same_moment_leave_one(client, pm, field):
    from concurrent.futures import ThreadPoolExecutor

    from app.models.workitem import DriveTest

    for round_no in range(5):
        with SessionLocal() as db:
            test = DriveTest(work_item_id=field["site"], execution_date=date(2026, 12, 1), status="Submitted",
                             submitted_at=NOW, is_active=True)
            db.add(test)
            db.commit()
            test_id = test.id

        def decide(body, test_id=test_id):
            return client.post(f"/api/v1/drive-tests/{test_id}/coordinator-review", headers=pm, json=body).status_code

        with ThreadPoolExecutor(2) as pool:
            codes = sorted(pool.map(decide, [{"decision": "Approved"}, {"decision": "Returned", "comment": "No"}]))
        assert codes == [200, 409], f"round {round_no}"
