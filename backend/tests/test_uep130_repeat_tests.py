"""UEP-130: a second drive test of a finished site, when CPM adds villages.

The site stays drive tested and counted once; only the new villages are tested,
and the PO depends on whether CPM had the village before (Aghmari) and on who
does the second test.
"""
from __future__ import annotations

import json
import os
import sys
from datetime import date, datetime, timedelta, timezone

import pytest

os.environ["DATABASE_URL"] = "sqlite:////tmp/uep130_repeat_pytest.db"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402

from app.core.database import SessionLocal  # noqa: E402
from app.models.acceptance import CpmChangeRequest, CpmImportBatch  # noqa: E402
from app.models.reference import Contractor  # noqa: E402
from app.models.submission import CpmVillageSighting  # noqa: E402
from app.models.workitem import Village, WorkItem  # noqa: E402
from app.services.cpm_apply import apply_change_request  # noqa: E402
from app.services.mojri_tracker import match_key  # noqa: E402
from tests import test_dt_evidence_and_history as flow  # noqa: E402
from tests.conftest import create_schema  # noqa: E402


DB_FILE = "/tmp/uep130_repeat_pytest.db"
TARGET = "هدف"
NOW = datetime.now(timezone.utc)
FIRST = date.today() - timedelta(days=40)


@pytest.fixture(scope="module")
def client():
    if os.path.exists(DB_FILE):
        os.remove(DB_FILE)
    create_schema()
    flow._taken.clear()
    from app.main import app

    with TestClient(app) as c:
        flow._seed()
        with SessionLocal() as db:
            db.add(Contractor(name="Second company", type="drive_test"))
            db.commit()
        yield c


@pytest.fixture(scope="module")
def pm(client):
    return flow._h(client, "pm")


@pytest.fixture(scope="module")
def sc(client):
    return flow._h(client, "sc")


def _ok(r):
    assert r.status_code == 200, r.text
    return r.json()


def _second_company():
    with SessionLocal() as db:
        return db.query(Contractor.id).filter(Contractor.name == "Second company").scalar()


def _approve(client, dt_id):
    _ok(client.post(f"/api/v1/drive-tests/{dt_id}/coordinator-review", headers=flow._h(client, "coord"),
                    json={"decision": "Approved", "report_checked_outside": True}))


def _tested_site(client):
    """A site whose one village was drive tested and approved."""
    wi_id = flow._fresh_site()
    with SessionLocal() as db:
        db.add(Village(work_item_id=wi_id, village_code=f"{wi_id}-old", village_name="Old",
                       target_classification=TARGET, first_seen_at=NOW - timedelta(days=90)))
        db.commit()
    flow._pass_health_check(client, wi_id)
    _approve(client, flow._assign_and_submit(client, wi_id, FIRST))
    return wi_id


def _cpm_adds(wi_id, *codes, aghmari=()):
    with SessionLocal() as db:
        site = db.get(WorkItem, wi_id)
        for code in aghmari:
            key = match_key(site.site.site_code, site.site_type, code)
            db.add(CpmVillageSighting(site_code=key[0], site_type=key[1], village_code=key[2], first_seen_at=NOW))
        batch = CpmImportBatch(filename="cpm.xlsx")
        db.add(batch)
        db.flush()
        cr = CpmChangeRequest(
            import_batch_id=batch.id, work_item_id=wi_id, site_code=site.site.site_code, change_type="village_qty",
            status="Pending", field_name="village_qty", payload_json=json.dumps({"removed": [], "added": [
                {"village_code": c, "village_name": c, "target_classification": TARGET} for c in codes]}))
        db.add(cr)
        db.flush()
        apply_change_request(db, cr)
        db.commit()


def _cpm_removes(wi_id, code):
    with SessionLocal() as db:
        db.get(WorkItem, wi_id)
        batch = CpmImportBatch(filename="cpm.xlsx")
        db.add(batch)
        db.flush()
        cr = CpmChangeRequest(
            import_batch_id=batch.id, work_item_id=wi_id, site_code="x", change_type="village_qty", status="Pending",
            field_name="village_qty", payload_json=json.dumps({"added": [], "removed": [code]}))
        db.add(cr)
        db.flush()
        apply_change_request(db, cr)
        db.commit()


def _report(client, pm, wi_id):
    return next((r for r in _ok(client.get("/api/v1/assignments/drive-tests/repeat", headers=pm))["rows"]
                 if r["work_item_id"] == wi_id), None)


def _to_assign(client, pm, wi_id):
    return next((r for r in _ok(client.get("/api/v1/hc/queues/dt-assignment", headers=pm))
                 if r["work_item_id"] == wi_id), None)


def _todo(client, sc, wi_id):
    return next((r for r in _ok(client.get("/api/v1/drive-tests/my/queue?tab=todo", headers=sc))
                 if r["work_item_id"] == wi_id), None)


def _assign(client, pm, wi_id, contractor_id=None):
    return _ok(client.post("/api/v1/work-items/assign", headers=pm, json={
        "work_item_ids": [wi_id], "contractor_id": contractor_id or flow._contractor_id(), "assignment_type": "official"}))


def test_only_the_new_villages_are_tested_and_the_site_stays_done(client, pm, sc):
    wi_id = _tested_site(client)
    code = str(wi_id)
    _cpm_adds(wi_id, f"{code}-sat", f"{code}-new", aghmari=[f"{code}-sat"])
    with SessionLocal() as db:
        site = db.get(WorkItem, wi_id)
        assert (site.dt_status, site.dt_date_gregorian, site.current_stage) == ("Done", FIRST, "DT Done")
        assert {v.village_code: v.awaiting_test for v in site.villages} == {
            f"{code}-old": False, f"{code}-sat": True, f"{code}-new": True}

    row = _to_assign(client, pm, wi_id)
    assert row["repeat_test"] and row["new_villages"] == 2 and row["needs_po"]
    given = _assign(client, pm, wi_id)
    assert given["villages"] == 2
    assert _to_assign(client, pm, wi_id) is None

    todo = _todo(client, sc, wi_id)
    again = todo["repeat_test"]
    assert again["added"] == 2 and again["po"] == "new" and [v["name"] for v in again["passed"]] == ["Old"]
    with SessionLocal() as db:
        names = {v.id: v.village_code for v in db.get(WorkItem, wi_id).villages}
    assert [names[i] for i in again["po_villages"]] == [f"{code}-new"]  # the Aghmari one was in the first PO

    # The contractor and the PM read the same batch number.
    mine = next(b for b in _ok(client.get("/api/v1/assignments/drive-tests/mine", headers=sc)) if b["code"] == given["batch_code"])
    theirs = next(b for b in _ok(client.get("/api/v1/assignments/drive-tests", headers=pm)) if b["code"] == given["batch_code"])
    assert mine["from_cpm"] and mine["owed"] and theirs["id"] == mine["id"]

    second = date.today() - timedelta(days=1)
    dt = _ok(client.post(f"/api/v1/work-items/{wi_id}/drive-test", headers=sc, json={"execution_date": second.isoformat()}))
    _approve(client, dt["drive_test_id"])
    row = _report(client, pm, wi_id)
    assert (row["villages_before"], row["villages_after"], row["is_open"]) == (1, 3, False)
    assert (row["first_test_on"], row["second_test_on"]) == (FIRST.isoformat(), second.isoformat())
    assert row["reason"] == "1 new in CPM, 1 Aghmari before"
    with SessionLocal() as db:
        site = db.get(WorkItem, wi_id)
        assert (site.dt_status, site.dt_date_gregorian, site.repeat_test_open) == ("Done", FIRST, False)
        assert not any(v.awaiting_test for v in site.villages)
    assert client.get("/api/v1/drive-test/lists/repeat/export.xlsx", headers=pm).status_code == 200


def test_an_aghmari_village_needs_a_new_po_only_from_another_contractor(client, pm):
    wi_id = _tested_site(client)
    code = f"{wi_id}-sat"
    _cpm_adds(wi_id, code, aghmari=[code])
    assert _to_assign(client, pm, wi_id)["needs_po"] is False
    _assign(client, pm, wi_id)
    row = _report(client, pm, wi_id)
    assert row["po"] == "none" and row["reason"] == "Aghmari in CPM before" and row["is_assigned"]

    other = _tested_site(client)
    code = f"{other}-sat"
    _cpm_adds(other, code, aghmari=[code])
    _assign(client, pm, other, _second_company())
    assert _report(client, pm, other)["po"] == "new"


def test_cpm_takes_the_village_back(client, pm):
    wi_id = _tested_site(client)
    _cpm_adds(wi_id, f"{wi_id}-x")
    assert _to_assign(client, pm, wi_id)
    _cpm_removes(wi_id, f"{wi_id}-x")
    assert _to_assign(client, pm, wi_id) is None and _report(client, pm, wi_id) is None
    with SessionLocal() as db:
        site = db.get(WorkItem, wi_id)
        assert site.dt_status == "Done" and not site.repeat_test_open


def test_sites_that_were_skipped_before_are_found_and_sent(client, pm):
    wi_id = _tested_site(client)
    with SessionLocal() as db:
        db.add(Village(work_item_id=wi_id, village_code=f"{wi_id}-late", village_name="Late",
                       target_classification=TARGET, first_seen_at=NOW))
        db.commit()
    url = "/api/v1/assignments/drive-tests/repeat"
    assert _ok(client.get(url, headers=pm))["missed"] == 1
    assert _ok(client.post(f"{url}/missed", headers=pm)) == {"sites": 1}
    body = _ok(client.get(url, headers=pm))
    assert body["missed"] == 0 and _to_assign(client, pm, wi_id)["new_villages"] == 1


def test_a_contractor_does_not_see_the_list(client, sc):
    assert client.get("/api/v1/assignments/drive-tests/repeat", headers=sc).status_code == 403
