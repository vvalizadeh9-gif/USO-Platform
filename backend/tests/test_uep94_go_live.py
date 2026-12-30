"""UEP-94, before go-live: one contractor per site, one decision per check, a
server that takes requests in turn, and an office that cannot lock itself out.

The locks themselves only exist on PostgreSQL; here the rules behind them.
"""
import asyncio
import os
import sys
from datetime import datetime, timezone

import pytest

DB = "/tmp/uep_94_go_live_pytest.db"
os.environ["DATABASE_URL"] = f"sqlite:///{DB}"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON, select, update  # noqa: E402
from sqlalchemy.exc import IntegrityError  # noqa: E402

_pg.JSONB = JSON

from fastapi import HTTPException  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.core.database import SessionLocal  # noqa: E402
from app.core.load_gate import BUSY, UPLOADS_BUSY, Line, LoadGateMiddleware  # noqa: E402
from tests.conftest import create_schema, login_as_role, login_form  # noqa: E402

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
def pm(client):
    admin = client.post("/api/v1/auth/login", data=login_form(client)).cookies["uep_session"]
    return login_as_role(client, admin, "PM")


@pytest.fixture(scope="module")
def ready_sites(client):
    """Three sites cleared for a drive test, and two contractors."""
    from app.models.health_check import HcAssignment, HcTask
    from app.models.reference import Contractor, Province
    from app.models.workitem import Site, WorkItem

    with SessionLocal() as db:
        contractors = [Contractor(name="Go-live A"), Contractor(name="Go-live B")]
        province = Province(name="Go-live province")
        db.add_all([*contractors, province])
        db.flush()
        check = HcAssignment(code="HC-GOLIVE", contractor_id=contractors[0].id, assigned_at=NOW, status="Open")
        db.add(check)
        db.flush()
        sites = []
        for n in range(3):
            site = Site(site_code=f"GO-{n}", province_id=province.id)
            db.add(site)
            db.flush()
            wi = WorkItem(site_id=site.id, site_type="New", requested_technology="4G", current_stage="Ready for Assignment")
            db.add(wi)
            db.flush()
            db.add(HcTask(hc_assignment_id=check.id, work_item_id=wi.id, round_no=1, overall_result="Ready",
                          completed_at=NOW, reviewed_at=NOW))
            sites.append(wi.id)
        db.commit()
        return sites, [c.id for c in contractors]


def _assign(client, pm, work_item_ids, contractor_id):
    return client.post("/api/v1/work-items/assign", headers=pm, json={
        "work_item_ids": work_item_ids, "contractor_id": contractor_id, "assignment_type": "official"})


def _active(work_item_id):
    from app.models.workitem import Assignment

    with SessionLocal() as db:
        return list(db.scalars(select(Assignment.contractor_id).where(
            Assignment.work_item_id == work_item_id, Assignment.is_active)))


def test_the_second_person_to_assign_a_site_is_told_who_has_it(client, pm, ready_sites):
    (first, second, _), (a, b) = ready_sites
    assert _assign(client, pm, [first], a).status_code == 200
    # From a page opened before that; the free site beside it is not taken either.
    late = _assign(client, pm, [second, first], b)
    assert late.status_code == 409
    assert "GO-0 is already assigned to Go-live A" in late.json()["detail"]
    assert _active(first) == [a] and _active(second) == []
    alone = client.post(f"/api/v1/work-items/{first}/assignment", headers=pm,
                        json={"assignment_type": "official", "contractor_id": b})
    assert alone.status_code == 409


def test_a_returned_site_goes_to_the_next_contractor(client, pm, ready_sites):
    from app.models.workitem import Assignment

    (_, _, site), (a, b) = ready_sites
    assert _assign(client, pm, [site], a).status_code == 200
    with SessionLocal() as db:
        db.execute(update(Assignment).where(Assignment.work_item_id == site).values(returned_at=NOW))
        db.commit()
    assert _assign(client, pm, [site], b).status_code == 200
    assert _active(site) == [b]


def test_a_contractor_that_does_not_exist_is_a_404(client, pm, ready_sites):
    assert _assign(client, pm, [ready_sites[0][1]], 987654).status_code == 404


def test_the_database_refuses_a_second_active_assignment(client, ready_sites):
    from app.models.workitem import Assignment

    (first, *_), (_, b) = ready_sites
    with SessionLocal() as db, pytest.raises(IntegrityError):
        db.add(Assignment(work_item_id=first, assignment_type="official", contractor_id=b, assigned_at=NOW, is_active=True))
        db.flush()


def test_a_check_decided_while_this_one_waited_is_a_409(client, ready_sites):
    from app.api.health_check import _lock_tasks
    from app.models.health_check import HcTask

    with SessionLocal() as mine, SessionLocal() as theirs:
        task = mine.scalars(select(HcTask).limit(1)).one()
        mine.commit()
        theirs.execute(update(HcTask).where(HcTask.id == task.id).values(reviewed_at=datetime(2026, 1, 1)))
        theirs.commit()
        with pytest.raises(HTTPException) as refused:
            _lock_tasks(mine, [task])
    assert refused.value.status_code == 409


# --------------------------------------------------------------------------
# The gate
# --------------------------------------------------------------------------
async def _call(gate, *, path="/api/v1/x", content_type=""):
    sent = []

    async def send(message):
        sent.append(message)

    async def receive():
        return {"type": "http.request", "body": b"", "more_body": False}

    scope = {"type": "http", "method": "POST", "path": path, "headers": [(b"content-type", content_type.encode())]}
    await gate(scope, receive, send)
    return sent


def _gate(*, wait):
    """A gate with one place in each line, before an application that stays
    busy until ``release`` is set, and the most requests it had at once."""
    seen = {"now": 0, "most": 0}
    release = asyncio.Event()

    async def app(scope, receive, send):
        seen["now"] += 1
        seen["most"] = max(seen["most"], seen["now"])
        await release.wait()
        seen["now"] -= 1

    gate = LoadGateMiddleware(app)
    for name, busy in (("requests", BUSY), ("uploads", UPLOADS_BUSY), ("downloads", BUSY), ("checks", UPLOADS_BUSY)):
        setattr(gate, name, Line(asyncio.Semaphore(1), wait, busy))
    return gate, release, seen


def test_requests_take_turns_and_all_are_answered():
    async def run():
        gate, release, seen = _gate(wait=5)
        calls = [asyncio.create_task(_call(gate)) for _ in range(5)]
        await asyncio.sleep(0.01)
        release.set()
        await asyncio.gather(*calls)
        return seen["most"]

    assert asyncio.run(run()) == 1


@pytest.mark.parametrize("content_type, sentence", [("application/json", BUSY), ("multipart/form-data; boundary=x", UPLOADS_BUSY)])
def test_a_request_that_waits_too_long_is_told_to_try_again(content_type, sentence):
    async def run():
        gate, release, _ = _gate(wait=0.02)
        first = asyncio.create_task(_call(gate, content_type=content_type))
        await asyncio.sleep(0)
        refused = await _call(gate, content_type=content_type)
        release.set()
        await first
        return refused, await _call(gate, content_type=content_type)

    refused, later = asyncio.run(run())
    assert refused[0]["status"] == 503 and sentence.encode() in refused[1]["body"]
    assert later == []  # its place was given back


def test_uploads_do_not_hold_up_pages_and_health_never_waits():
    async def run():
        gate, release, seen = _gate(wait=5)
        calls = [asyncio.create_task(_call(gate, content_type="multipart/form-data; boundary=x"))]
        calls += [asyncio.create_task(_call(gate)) for _ in range(2)]
        calls += [asyncio.create_task(_call(gate, path="/api/health/ready")) for _ in range(2)]
        await asyncio.sleep(0.01)
        inside = seen["now"]
        release.set()
        await asyncio.gather(*calls)
        return inside

    assert asyncio.run(run()) == 4  # one upload, one page, both health checks


def test_the_gate_stays_under_the_database_pool():
    from app.core.config import Settings

    fields = Settings.model_fields
    together = fields["max_requests_at_once"].default + fields["max_uploads_at_once"].default
    assert together < 15, "SQLAlchemy's default pool is 5 connections and 10 more"


# --------------------------------------------------------------------------
# Sign-in from one address
# --------------------------------------------------------------------------
def test_an_office_that_mistypes_can_still_sign_in(client):
    from app.core.rate_limit import login_rate_limiter

    with SessionLocal() as db:
        login_rate_limiter.reset(db)
        for n in range(40):
            login_rate_limiter.record_failure(db, f"colleague{n}", "203.0.113.9")
        assert login_rate_limiter.check(db, "someone", "203.0.113.9") == 0
        for n in range(60):
            login_rate_limiter.record_failure(db, f"guess{n}", "203.0.113.9")
        assert 0 < login_rate_limiter.check(db, "someone", "203.0.113.9") <= 121
        # One account's own limit is as it was.
        for _ in range(5):
            login_rate_limiter.record_failure(db, "target", "203.0.113.10")
        assert login_rate_limiter.check(db, "target", "203.0.113.11") > 600
        login_rate_limiter.reset(db)


# --------------------------------------------------------------------------
# A small ZIP that unpacks to a lot
# --------------------------------------------------------------------------
def test_a_zip_is_unpacked_one_workbook_at_a_time(monkeypatch):
    from app.services import dt_report_check
    from tests.report_fixture import report, ssv_zip

    archive = ssv_zip(report(), report())
    opened = []
    real = dt_report_check.zipfile.ZipFile.read
    monkeypatch.setattr(dt_report_check.zipfile.ZipFile, "read", lambda self, *a, **k: opened.append(1) or real(self, *a, **k))
    books = dt_report_check._workbooks(archive, "zip", 50 * 1024 * 1024)
    assert opened == []
    next(books)
    assert len(opened) == 1
