"""UEP-81: Explorer's new filters, its villages sheet, a site's ICT and CRA
letters with their files, and the site history.

Run with:  cd backend && pytest tests/test_explorer_uep81.py -q
"""
import hashlib
import io
import os
import sys
from datetime import date, datetime, timedelta, timezone

import pytest

DB_FILE = "/tmp/uep_explorer81_pytest.db"
os.environ["DATABASE_URL"] = f"sqlite:///{DB_FILE}"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON, event  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402
from openpyxl import Workbook, load_workbook  # noqa: E402

from app.core import jalali  # noqa: E402
from tests.conftest import create_schema  # noqa: E402

SITES = "/api/v1/explorer/sites"
ON_AIR = "راه_اندازی_دائم"
PDF = b"%PDF-1.4\n% a letter\n"
EMAIL = (b"From: ict@example.test\r\nTo: uep@example.test\r\nSubject: Result\r\n"
         b"Content-Type: text/plain\r\n\r\nApproved.\r\n")


def _at(day: date, hour: int = 8) -> datetime:
    return datetime(day.year, day.month, day.day, hour, tzinfo=timezone.utc)


def _sheet() -> bytes:
    book = Workbook()
    book.active.append(["Village", "Result"])
    book.active.append(["V1", "OK"])
    out = io.BytesIO()
    book.save(out)
    return out.getvalue()


class Builder:
    """Rows for the tests, so each test names only what it is about."""

    def __init__(self, db):
        self.db = db

    def add(self, row):
        self.db.add(row)
        self.db.flush()
        return row

    def site(self, code, province, **kw):
        from app.models.workitem import Site, WorkItem

        site = self.add(Site(site_code=code, province_id=province.id))
        return self.add(WorkItem(site_id=site.id, site_type="Greenfield", **kw))

    def village(self, wi, code, ict="NotFiled", cra="NotFiled"):
        from app.models.workitem import Village

        return self.add(Village(work_item_id=wi.id, village_code=code, village_name=f"Name {code}",
                                target_classification="هدف", ict_status=ict, cra_status=cra))

    def filing(self, village, authority, number, status="Validated", *, claim="Approved",
               on=date(2026, 10, 1), by=None, reviewer=None, files=(), source="Contractor", round_no=1):
        from app.models.acceptance_workflow import (
            AcceptanceEvidence,
            AcceptanceSubmission,
            AcceptanceSubmissionTech,
        )

        decided = status in ("Validated", "Returned")
        s = self.add(AcceptanceSubmission(
            village_id=village.id, authority=authority, round_no=round_no, letter_number=number,
            letter_date=on, source=source, review_status=status, submitted_by=by, submitted_at=_at(on),
            reviewed_by=reviewer if decided else None,
            reviewed_at=_at(on + timedelta(days=2)) if decided else None,
        ))
        self.add(AcceptanceSubmissionTech(submission_id=s.id, technology="4G", claimed_status=claim))
        for name, content in files:
            digest = hashlib.sha256(content).hexdigest()
            self.add(AcceptanceEvidence(
                submission_id=s.id, sha256=digest, stored_path=self.store(name, content),
                original_filename=name, size_bytes=len(content), uploaded_at=_at(on),
            ))
        return s

    def store(self, name, content):
        from app.services import evidence_store

        return evidence_store.store(self.db, name, content)["stored_path"]

    def audit(self, user, action, entity, entity_id, value, at):
        from app.models.acceptance import AuditLog

        self.add(AuditLog(user_id=user.id, action=action, module="T", entity_type=entity,
                          entity_id=entity_id, new_value=value, created_at=at))


@pytest.fixture(scope="module")
def world():
    if os.path.exists(DB_FILE):
        os.remove(DB_FILE)
    create_schema()
    from app.core.bootstrap import init_db

    init_db()
    from app.core import user_status
    from app.core.database import SessionLocal
    from app.core.deps import CONTRACTOR, COORDINATOR, VIEWER
    from app.core.security import create_access_token
    from app.main import app
    from app.models.reference import Contractor, Province, Role, User

    db = SessionLocal()
    b = Builder(db)
    province = db.query(Province).order_by(Province.id).first()
    roles = {r.name: r.id for r in db.query(Role)}
    drive = b.add(Contractor(name="Drive Co", type="drive_test"))
    builder = b.add(Contractor(name="Builder Co", type="site"))

    def user(name, role, **kw):
        return b.add(User(username=name, password_hash="x", first_name=name, family_name="T",
                          role_id=roles[role], status=user_status.ACTIVE, **kw))

    people = {
        "staff": user("Sara", COORDINATOR, sees_all_provinces=True),
        "viewer": user("Vida", VIEWER, sees_all_provinces=True),
        "sc": user("Hamid", CONTRACTOR, sees_all_provinces=False, contractor_id=drive.id),
    }
    out = {
        "client": TestClient(app),
        "headers": {k: {"Authorization": f"Bearer {create_access_token(u.id, {'ver': u.token_version})}"}
                    for k, u in people.items()},
        "users": {k: u.id for k, u in people.items()},
    }
    out["list"] = _build_list(b, province, drive, builder)
    out["letters"] = _build_letters(b, province, drive, people)
    out["history"] = _build_history(b, province, drive, people)
    db.commit()
    db.close()
    return out


def _get(world, path, who="staff", **params):
    return world["client"].get(SITES + path, params=params, headers=world["headers"][who])


# --------------------------------------------------------------------------
# The list: stage, late, not assigned, and the villages sheet
# --------------------------------------------------------------------------
def _build_list(b, province, drive, builder):
    today = jalali.tehran_today()
    old = today - timedelta(days=400)
    b.site("L-OFF", province)  # not on air: no SLA, so never late
    b.site("L-CHECK-LATE", province, last_stage=ON_AIR, launch_date_gregorian=old)
    b.site("L-CHECK-OK", province, last_stage=ON_AIR, launch_date_gregorian=today - timedelta(days=1),
           dt_sc_contractor_id=drive.id)
    tested = b.site("L-SEND-LATE", province, last_stage=ON_AIR, dt_status="Done", dt_date_gregorian=old,
                    dt_sc_contractor_id=drive.id, site_contractor_id=builder.id, requested_technology="4G")
    b.village(tested, "LV1", ict="Approved", cra="Rejected")
    asked = b.village(tested, "LV2", ict="Rejected", cra="Pending")
    from app.models.acceptance_workflow import AcceptanceAuthorityRequest

    b.add(AcceptanceAuthorityRequest(village_id=asked.id, authority="ICT", sent_at=_at(today)))
    waiting = b.site("L-WAIT", province, last_stage=ON_AIR, launch_date_gregorian=today)
    b.village(waiting, "LV3")
    return {"tested": tested.id}


def _codes(world, **params):
    body = _get(world, "", q="L-", **params).json()
    assert body["total"] == len(body["items"])
    return [i["site_code"] for i in body["items"]]


def test_stage_filter_takes_one_or_many_stages(world):
    assert _codes(world, stage="on_air") == ["L-OFF"]
    assert _codes(world, stage="health_check") == ["L-CHECK-LATE", "L-CHECK-OK", "L-WAIT"]
    assert _codes(world, stage=["on_air", "sent_to_ict"]) == ["L-OFF", "L-SEND-LATE"]
    assert _get(world, "", stage="nonsense").status_code == 422


def test_late_filter_is_exactly_the_late_rows(world):
    rows = _get(world, "", q="L-").json()["items"]
    late = [r["site_code"] for r in rows if r["stage_late"]]
    assert late == ["L-CHECK-LATE", "L-SEND-LATE"] == _codes(world, late=True)
    assert all((r["stage_late_days"] > 0) == r["stage_late"] for r in rows)


def test_late_days_are_counted_from_the_sla(world):
    from app.core.database import SessionLocal
    from app.services.lifecycle_stage import stage_limits

    db = SessionLocal()
    limit = stage_limits(db)["health_check"]
    db.close()
    row = _get(world, "", q="L-CHECK-LATE").json()["items"][0]
    assert row["stage_late_days"] == row["stage_days"] - limit == 400 - limit
    # The site page counts the same days.
    assert _get(world, f"/{row['id']}").json()["status"]["late_days"] == row["stage_late_days"]


def test_late_agrees_with_is_late_on_the_last_day_and_the_day_after(world):
    from app.core.database import SessionLocal
    from app.models.reference import User
    from app.services import explorer_list as L
    from app.services.lifecycle_stage import stage_limits

    db = SessionLocal()
    try:
        user = db.get(User, world["users"]["staff"])
        since = jalali.tehran_today() - timedelta(days=1)
        limit = stage_limits(db)["health_check"]
        for days, expected in ((limit, 0), (limit + 1, 1)):
            answer = L.list_sites(db, user, L.ListQuery(q="L-CHECK-OK", late=True),
                                  today=since + timedelta(days=days))
            assert answer["total"] == expected
    finally:
        db.close()


def test_a_stage_without_an_sla_is_never_late(world):
    row = _get(world, "", q="L-OFF").json()["items"][0]
    assert (row["stage"], row["stage_late"], row["stage_late_days"]) == ("on_air", False, 0)
    assert _codes(world, stage="on_air", late=True) == []


def test_not_assigned_alone_and_beside_a_contractor(world):
    assert _codes(world, dt_contractor="none") == ["L-CHECK-LATE", "L-OFF", "L-WAIT"]
    options = _get(world, "/filters").json()["dt_contractors"]
    drive = next(o["id"] for o in options if o["name"] == "Drive Co")
    assert _codes(world, dt_contractor=drive) == ["L-CHECK-OK", "L-SEND-LATE"]
    assert len(_codes(world, dt_contractor=["none", drive])) == 5
    assert _get(world, "", dt_contractor="nobody").status_code == 422


def test_the_filters_narrow_together(world):
    assert _codes(world, stage="health_check", late=True, dt_contractor="none") == ["L-CHECK-LATE"]


def _sheets(response):
    book = load_workbook(io.BytesIO(response.content))
    return {name: [[c.value for c in row] for row in book[name].iter_rows()] for name in book.sheetnames}


def _records(response, sheet):
    head, *rows = _sheets(response)[sheet]
    return [dict(zip(head, r, strict=True)) for r in rows]


def test_export_drive_test_sheet_follows_the_template(world):
    response = _get(world, "/export", q="L-", sort="site")
    sheets = _sheets(response)
    assert list(sheets) == ["Drive test", "Acceptance"]
    assert sheets["Drive test"][0] == [
        "Site ID", "Type", "Requested Technology", "QTY of Hadaf Villages", "Village ID", "Province",
        "Village Name", "Site Contractor", "DT Contractor", "Stage", "Health Check Assignment",
        "Health Check Feedback", "DT Assignment", "DT Done Date", "SSV Letter", "Aging of Health Check (days)",
        "Aging of DT Done (days)"]
    rows = _records(response, "Drive test")
    # One row per village, and one for a site without a village.
    assert [(r["Site ID"], r["Village ID"], r["Stage"]) for r in rows] == [
        ("L-CHECK-LATE", None, "Health check"), ("L-CHECK-OK", None, "Health check"),
        ("L-OFF", None, "Not on air"), ("L-SEND-LATE", "LV1", "Done"), ("L-SEND-LATE", "LV2", "Done"),
        ("L-WAIT", "LV3", "Health check")]
    done = rows[3]
    assert (done["Site Contractor"], done["DT Contractor"], done["QTY of Hadaf Villages"]) == ("Builder Co", "Drive Co", 2)
    assert done["DT Done Date"].date() == jalali.tehran_today() - timedelta(days=400)


def test_export_sheets_are_excel_tables(world):
    book = load_workbook(io.BytesIO(_get(world, "/export", q="L-").content))
    assert {name: list(book[name].tables) for name in book.sheetnames} == {
        "Drive test": ["DriveTest"], "Acceptance": ["Acceptance"]}
    assert book["Drive test"].tables["DriveTest"].ref == "A1:Q7"
    # Nothing found: the headers alone, and still a file Excel opens.
    empty = load_workbook(io.BytesIO(_get(world, "/export", q="no such site").content))
    assert empty["Drive test"].max_row == 1 and not empty["Drive test"].tables


def test_export_acceptance_sheet_has_the_tested_villages(world):
    rows = _records(_get(world, "/export", q="L-", sort="site"), "Acceptance")
    assert [(r["Village ID"], r["ICT Status"], r["CRA Status"], r["Acceptance"]) for r in rows] == [
        ("LV1", "Approved", "Rejected", "Rejected by CRA"),
        ("LV2", "Pending", "Pending", "Waiting for ICT and CRA"),  # asked for again after the rejection
    ]
    assert rows[0]["ICT Days Waiting"] is None and rows[1]["ICT Days Waiting"] >= 0


def test_the_acceptance_sheet_agrees_with_the_record_page(world):
    record = _get(world, f"/{world['list']['tested']}").json()
    shown = [(v["code"], v["ict"]["status"], v["cra"]["status"]) for v in record["villages"]]
    rows = _records(_get(world, "/export", ids=world["list"]["tested"]), "Acceptance")
    assert [(r["Village ID"], r["ICT Status"].lower(), r["CRA Status"].lower()) for r in rows] == shown


def test_the_acceptance_sheet_names_the_confirmed_letter(world):
    rows = {r["Village ID"]: r for r in _records(_get(world, "/export", q="T-MAIN"), "Acceptance")}
    assert (rows["TV1"]["ICT Letter Number"], rows["TV1"]["CRA Letter Number"]) == ("ICT-1", "CRA-1")
    assert rows["TV1"]["CRA Letter Date"] == jalali.format_shamsi(date(2026, 10, 9))


def test_drive_test_facts_count_an_open_step_up_to_today():
    from types import SimpleNamespace as Row

    from app.services.explorer_export import drive_test_facts

    today = date(2026, 12, 28)
    task = Row(id=1, assignment=Row(assigned_at=_at(date(2026, 12, 1))), completed_at=_at(date(2026, 12, 5)),
               overall_result="Ready", problem_category=None)
    site = Row(hc_tasks=[task], health_checks=[], dt_status=None, dt_date_gregorian=None, dt_problem_category=None,
               current_stage="Assigned",
               assignments=[Row(id=1, is_active=True, assigned_at=_at(date(2026, 12, 8)))])
    facts = drive_test_facts(site, today)
    assert (facts["hc_feedback"], facts["hc_days"], facts["dt_days"], facts["dt_done"]) == ("Ready", 4, 20, None)

    task.completed_at, task.overall_result = None, None
    facts = drive_test_facts(site, today)
    assert (facts["hc_feedback"], facts["hc_days"]) == ("Waiting for the result", 27)

    site.dt_status, site.dt_date_gregorian = "Done", date(2026, 12, 18)
    facts = drive_test_facts(site, today)
    assert (facts["dt_done"], facts["dt_days"], facts["hc_days"]) == (date(2026, 12, 18), 10, None)


# --------------------------------------------------------------------------
# Letters
# --------------------------------------------------------------------------
def _build_letters(b, province, drive, people):
    tested = {"last_stage": ON_AIR, "dt_status": "Done", "dt_date_gregorian": date(2026, 9, 1),
              "requested_technology": "4G"}
    main = b.site("T-MAIN", province, dt_sc_contractor_id=drive.id, **tested)
    other = b.site("T-OTHER", province, **tested)
    scan, sheet = ("scan.pdf", PDF), ("villages.xlsx", _sheet())
    v1 = b.village(main, "TV1", ict="Approved", cra="Rejected")
    v2 = b.village(main, "TV2", ict="Approved", cra="Pending")
    v3 = b.village(main, "TV3", ict="Returned", cra="NotFiled")
    v4 = b.village(other, "TV9", ict="Approved")
    first = b.filing(v1, "ICT", "ICT-1", files=[sheet, scan])
    b.filing(v2, "ICT", "ICT-1", files=[scan])
    foreign = b.filing(v4, "ICT", "ICT-1", files=[("other.pdf", PDF + b"%other")])
    b.filing(v1, "CRA", "CRA-1", claim="Rejected", on=date(2026, 10, 9),
             files=[("answer.eml", EMAIL)])
    waiting = b.filing(v2, "CRA", "CRA-2", "Pending", files=[("wait.pdf", PDF + b"%wait")])
    returned = b.filing(v3, "ICT", "ICT-7", "Returned", files=[("back.pdf", PDF + b"%back")])
    b.filing(v3, "ICT", "ICT-8", "Withdrawn", files=[("gone.pdf", PDF + b"%gone")])
    b.filing(v3, "CRA", "NO-LETTER", source="Import")
    bare = b.site("T-BARE", province, **tested)
    b.filing(b.village(bare, "TV20", ict="Approved"), "ICT", "ICT-CPM", source="Import")
    b.db.expire_all()

    def file_id(s, name):
        return next(e.id for e in s.evidence if e.original_filename == name)

    return {
        "main": main.id, "other": other.id, "bare": bare.id,
        "scan": file_id(first, "scan.pdf"), "sheet": file_id(first, "villages.xlsx"),
        "foreign": foreign.evidence[0].id, "waiting": waiting.evidence[0].id,
        "returned": returned.evidence[0].id,
    }


def _letters(world, site="main", who="staff"):
    return _get(world, f"/{world['letters'][site]}", who).json()


def test_one_letter_covers_its_villages_and_counts_the_others(world):
    letters = _letters(world)["letters"]
    assert [x["id"] for x in letters] == ["ict:ICT-1", "cra:CRA-1"]  # only confirmed answers
    ict = letters[0]
    assert (ict["authority"], ict["number"], ict["date"], ict["result"]) == (
        "ICT", "ICT-1", "2026-10-01", "approved")
    assert len(ict["villages"]) == 2 and ict["other_villages"] == 1
    assert "TV9" not in str(ict)


def test_equal_files_are_listed_once_and_the_scan_comes_first(world):
    files = _letters(world)["letters"][0]["files"]
    assert [(f["name"], f["kind"], f["attachment"]) for f in files] == [
        ("scan.pdf", "pdf", False), ("villages.xlsx", "file", True)]


def test_each_decided_side_points_at_its_letter(world):
    v = {x["code"]: x for x in _letters(world)["villages"]}
    assert (v["TV1"]["ict"]["letter_id"], v["TV1"]["cra"]["letter_id"]) == ("ict:ICT-1", "cra:CRA-1")
    assert v["TV2"]["cra"]["letter_id"] is None  # waits for validation
    assert v["TV3"]["ict"]["letter_id"] is None  # returned
    assert v["TV3"]["cra"]["letter_id"] is None  # imported with no number


def test_an_imported_letter_has_no_file(world):
    (letter,) = _letters(world, "bare")["letters"]
    assert (letter["number"], letter["files"]) == ("ICT-CPM", [])


def _file(world, key, tail="", who="staff", site="main"):
    ids = world["letters"]
    return _get(world, f"/{ids[site]}/letters/files/{ids[key]}{tail}", who)


@pytest.mark.parametrize("who", ["staff", "viewer", "sc"])
def test_everyone_who_opens_the_site_opens_its_letters(world, who):
    r = _file(world, "scan", who=who)
    assert r.status_code == 200 and r.content == PDF
    assert r.headers["content-type"] == "application/pdf"
    assert r.headers["content-disposition"].startswith("inline")
    assert r.headers["x-content-type-options"] == "nosniff"
    down = _file(world, "scan", "/download", who)
    assert down.headers["content-disposition"].startswith("attachment")
    assert "sandbox" in down.headers["content-security-policy"]
    assert _file(world, "sheet", "/sheet", who).json()["rows"][0] == ["Village", "Result"]


def test_an_email_letter_is_read_as_text(world):
    email = _letters(world)["letters"][1]["files"][0]
    assert email["kind"] == "email"
    path = f"/{world['letters']['main']}/letters/files/{email['id']}/email"
    assert "Approved." in _get(world, path, "viewer").json()["text_body"]
    assert _get(world, path + "/attachments/0", "viewer").status_code == 404


@pytest.mark.parametrize("tail", ["", "/sheet", "/download", "/email", "/email/attachments/0"])
def test_files_that_are_not_the_sites_letters_are_404(world, tail):
    for key in ("foreign", "waiting", "returned"):
        assert _file(world, key, tail).status_code == 404
    # The contractor's own file, asked for through a site out of its scope.
    assert _file(world, "foreign", tail, "sc", "other").status_code == 404


def test_the_wrong_kind_of_file_is_refused(world):
    assert _file(world, "scan", "/sheet").status_code == 415
    assert _file(world, "scan", "/email").status_code == 400


def test_opening_a_letter_is_audited(world):
    from app.core.database import SessionLocal
    from app.models.acceptance import AuditLog

    def entries():
        db = SessionLocal()
        try:
            return [(a.action, a.user_id) for a in db.query(AuditLog).filter(
                AuditLog.entity_type == "AcceptanceEvidence",
                AuditLog.entity_id == world["letters"]["scan"]).order_by(AuditLog.id)]
        finally:
            db.close()

    before = len(entries())
    _file(world, "scan", who="viewer")
    _file(world, "scan", "/download", "viewer")
    viewer = world["users"]["viewer"]
    assert entries()[before:] == [("EVIDENCE_VIEWED", viewer), ("EVIDENCE_DOWNLOADED", viewer)]


# --------------------------------------------------------------------------
# History
# --------------------------------------------------------------------------
def _build_history(b, province, drive, people):
    from app.models.acceptance import CpmChangeRequest, CpmImportBatch
    from app.models.acceptance_case import (
        AcceptanceCase,
        AcceptanceCaseEvent,
        AcceptanceRejectionCategory,
    )
    from app.models.acceptance_workflow import AcceptanceAuthorityRequest
    from app.models.data_import import ImportBatch
    from app.models.health_check import (
        HcAssignment,
        HcRemediation,
        HcTask,
        HcTaskTechnology,
    )
    from app.models.reference import ProblemCategory
    from app.models.submission import SubmissionBatch, SubmissionItem
    from app.models.workitem import Assignment, DriveTest

    staff, sc = people["staff"], people["sc"]

    def day(n, hour=8):
        return _at(date(2026, 6, 1), hour) + timedelta(days=n)

    wi = b.site("H-FULL", province, last_stage=ON_AIR, launch_date_gregorian=date(2026, 6, 3),
                referral_date_gregorian=date(2026, 5, 1), dt_status="Done",
                dt_date_gregorian=date(2026, 7, 10), dt_sc_contractor_id=drive.id, created_at=day(0))
    villages = [b.village(wi, f"HV{n}", ict="Approved" if n else "Rejected") for n in range(3)]
    imported = b.add(CpmImportBatch(filename="cpm.xlsx", imported_by=staff.id, created_at=day(4)))
    for status in ("Accepted", "Ignored"):
        b.add(CpmChangeRequest(
            import_batch_id=imported.id, work_item_id=wi.id, site_code="H-FULL",
            change_type="village_qty", field_name="villages", status=status,
            payload_json='{"added": [{"village_code": "HV2", "village_name": "New"}]}',
            decided_by=staff.id, decided_at=day(4, 10)))

    # Health check: round 1 fails and is fixed, round 2 passes.
    category = b.db.query(ProblemCategory).first()
    for n, result in ((1, "NotReady"), (2, "Ready")):
        start = 5 * n
        a = b.add(HcAssignment(code=f"H81-{n}", contractor_id=drive.id, assigned_by=staff.id,
                               assigned_at=day(start)))
        t = b.add(HcTask(hc_assignment_id=a.id, work_item_id=wi.id, round_no=n, overall_result=result,
                         completed_at=day(start + 1), reviewed_by=staff.id, reviewed_at=day(start + 2)))
        if n == 1:
            b.add(HcTaskTechnology(hc_task_id=t.id, technology="4G", result="NotNormal", comment="low"))
            b.audit(sc, "SUBMITTED", "HcTask", t.id, {"overall_result": result}, day(start + 1))
            fix = b.add(HcRemediation(hc_task_id=t.id, work_item_id=wi.id,
                                      problem_category_id=category.id, status="Fixed",
                                      opened_at=day(start + 2), closed_at=day(start + 3), closed_by=staff.id))
            b.audit(staff, "SUBMITTED", "HcRemediation", fix.id, {"moved": "PASSED", "moved_to": "Temp Power"}, day(start + 2, 12))
        else:  # uploaded in the assignment's Excel file
            b.audit(sc, "UPDATED", "HcAssignment", a.id, {"bulk_applied": 1}, day(start + 1))

    # Drive test: round 1 is sent back, round 2 approved by an import.
    batch = b.add(ImportBatch(number=8101, filename="dt.xlsx", file_sha256="x", uploaded_by=sc.id,
                              uploaded_at=day(30), applied_by=staff.id, applied_at=day(30)))
    for n, at in ((1, 15), (2, 19)):
        b.add(Assignment(work_item_id=wi.id, assignment_type="official", contractor_id=drive.id,
                         assigned_by=staff.id, assigned_at=day(at), round_no=n, is_active=n == 2))
    dt = b.add(DriveTest(work_item_id=wi.id, submitted_at=day(17), status="Rejected", is_active=False,
                         coordinator_reviewed_by=staff.id, coordinator_reviewed_at=day(19)))
    b.audit(sc, "SUBMITTED", "WorkItem", wi.id, {"drive_test_id": dt.id}, day(17))
    b.add(DriveTest(work_item_id=wi.id, submitted_at=day(24), status="Approved", source="import",
                    import_batch_id=batch.id, coordinator_reviewed_at=day(25)))

    # ICT and CRA.
    sent = b.add(SubmissionBatch(number=8100, status="sent", created_by=people["viewer"].id,
                                 sent_at=day(40), mtn_letter_no="MTN-55"))
    b.audit(staff, "UPDATED", "SubmissionBatch", sent.id, {"status": "sent"}, day(40))
    for v in villages:
        b.add(SubmissionItem(batch_id=sent.id, village_id=v.id, reason="new_dt", source="batch",
                             sent_at=day(40).date()))
        b.add(AcceptanceAuthorityRequest(village_id=v.id, authority="CRA", sent_at=day(41), sent_by=staff.id))
    filed = {v.id: b.filing(v, "ICT", "H-ICT-1", on=day(44).date(), by=sc.id, reviewer=staff.id,
                            claim="Approved" if n else "Rejected") for n, v in enumerate(villages)}
    b.filing(villages[1], "CRA", "H-CRA-1", "Returned", on=day(45).date(), by=sc.id, reviewer=staff.id)
    reason = b.db.query(AcceptanceRejectionCategory).first()
    for n, v in enumerate(villages[:2]):  # the third village's answer has no case
        case = b.add(AcceptanceCase(village_id=v.id, authority="ICT", state="approved" if n else "waiting",
                                    state_since=day(46).date()))
        b.add(AcceptanceCaseEvent(case_id=case.id, kind="approved" if n else "rejected",
                                  category_id=None if n else reason.id, letter_no="H-ICT-1",
                                  actor_user_id=staff.id, created_at=day(46)))
        b.add(AcceptanceCaseEvent(case_id=case.id, kind="comment", comment="hidden",
                                  actor_user_id=staff.id, created_at=day(47)))
        if not n:
            b.add(AcceptanceCaseEvent(case_id=case.id, kind="fixed", category_id=reason.id,
                                      actor_user_id=staff.id, created_at=day(48)))
    assert filed

    bare = b.site("H-BARE", province, last_stage=ON_AIR, dt_status="Done",
                  dt_date_gregorian=date(2026, 7, 1))
    lost = b.add(HcAssignment(code="H81-9", contractor_id=drive.id, assigned_at=day(5)))
    b.add(HcTask(hc_assignment_id=lost.id, work_item_id=bare.id, overall_result="Ready", completed_at=day(6)))

    def busy(code, n):
        site = b.site(code, province, last_stage=ON_AIR, dt_status="Done", dt_date_gregorian=date(2026, 7, 1))
        for i in range(n):
            v = b.village(site, f"{code}-{i:02d}", ict="Approved")
            b.filing(v, "ICT", "BUSY-1", by=sc.id, reviewer=staff.id, files=[("busy.pdf", PDF + b"%busy")])
            b.add(AcceptanceAuthorityRequest(village_id=v.id, authority="ICT", sent_at=day(41), sent_by=staff.id))
        return site.id

    return {"full": wi.id, "bare": bare.id, "one": busy("H-ONE", 1), "forty": busy("H-FORTY", 40),
            "category": category.name, "reason": reason.label}


def _history(world, key="full", who="staff"):
    r = _get(world, f"/{world['history'][key]}/history", who)
    assert r.status_code == 200, r.text
    return r.json()


def test_the_history_runs_from_the_referral_to_the_answers(world):
    lines = [(e["block"], e["round"], e["event"], e["user"] or e["company"]) for e in _history(world)]
    assert lines == [
        ("start", 1, "referral", "CPM import"),
        ("start", 1, "imported", "CPM import"),
        ("start", 1, "on_air", "CPM import"),
        ("start", 1, "villages_added", "Sara T"),
        ("health_check", 1, "check_assigned", "Sara T"),
        ("health_check", 1, "check_failed", "Hamid T"),
        ("health_check", 1, "sent_to_team", "Sara T"),
        ("health_check", 1, "move_asked", "Sara T"),
        ("health_check", 1, "fixed", "Sara T"),
        ("health_check", 2, "check_assigned", "Sara T"),
        ("health_check", 2, "check_passed", "Hamid T"),
        ("health_check", 2, "check_confirmed", "Sara T"),
        ("drive_test", 1, "test_assigned", "Sara T"),
        ("drive_test", 1, "test_sent", "Hamid T"),
        ("drive_test", 1, "test_sent_back", "Sara T"),
        ("drive_test", 2, "test_assigned", "Sara T"),
        ("drive_test", 2, "test_sent", "Sara T"),       # the person who imported it
        ("drive_test", 2, "test_approved", "Sara T"),
        ("acceptance", 1, "sent_to_ict", "Sara T"),      # who sent it, not who drafted it
        ("acceptance", 1, "request_sent", "Sara T"),
        ("acceptance", 1, "letter_filed", "Hamid T"),
        ("acceptance", 1, "letter_filed", "Hamid T"),
        ("acceptance", 1, "approved", "Sara T"),
        ("acceptance", 1, "rejected", "Sara T"),
        ("acceptance", 1, "letter_returned", "Sara T"),
        ("acceptance", 1, "rejection_fixed", "Sara T"),
    ]


def test_details_letters_and_villages(world):
    events = _history(world)
    by = {(e["event"], e["authority"], e["round"]): e for e in events}
    assert by[("check_failed", None, 1)]["detail"] == "4G"
    assert by[("check_failed", None, 1)]["company"] == "Drive Co"
    assert by[("sent_to_team", None, 1)]["detail"] == world["history"]["category"]
    assert by[("move_asked", None, 1)]["detail"] == "Temp Power"
    assert by[("villages_added", None, 1)]["villages"] == [{"code": "HV2", "name": "New"}]
    rejected = by[("rejected", "ICT", 1)]
    assert rejected["detail"] == world["history"]["reason"]
    assert rejected["letter"] == {"number": "H-ICT-1", "id": "ict:H-ICT-1"}
    assert by[("letter_returned", "CRA", 1)]["letter"] == {"number": "H-CRA-1", "id": None}


def test_one_step_for_many_villages_is_one_line(world):
    events = _history(world)
    sent = [e for e in events if e["event"] == "sent_to_ict"]
    assert len(sent) == 1 and len(sent[0]["villages"]) == 3
    # The case and the filing round tell the same answer: it is shown once.
    approved = [e for e in events if e["event"] == "approved"]
    assert [v["code"] for v in approved[0]["villages"]] == ["HV1", "HV2"] and len(approved) == 1


def test_an_unknown_user_is_never_guessed(world):
    events = {e["event"]: e for e in _history(world, "bare")}
    assert (events["check_passed"]["user"], events["check_passed"]["company"]) == (None, "Drive Co")
    assert (events["check_assigned"]["user"], events["check_assigned"]["company"]) == (None, None)
    assert (events["test_approved"]["user"], events["test_approved"]["company"]) == (None, "CPM import")


def test_a_contractor_sees_the_submission_letter_number(world):
    def letters(who):
        return {e["event"]: e["letter"] for e in _history(world, who=who) if e["letter"]}

    assert letters("staff")["sent_to_ict"] == {"number": "MTN-55", "id": None}
    assert letters("sc")["sent_to_ict"] == {"number": "MTN-55", "id": None}
    assert letters("sc")["approved"]["id"] == "ict:H-ICT-1"


def test_history_has_explorers_scope(world):
    assert _get(world, f"/{world['history']['bare']}/history", "sc").status_code == 403
    assert _get(world, "/999999/history").status_code == 404


@pytest.mark.parametrize("path", ["", "/history"])
def test_forty_villages_cost_the_queries_of_one(world, path):
    from app.core.database import engine

    def statements(key):
        seen = []
        listener = lambda *_a, **_k: seen.append(1)  # noqa: E731
        event.listen(engine, "before_cursor_execute", listener)
        try:
            _get(world, f"/{world['history'][key]}{path}")
        finally:
            event.remove(engine, "before_cursor_execute", listener)
        return len(seen)

    statements("one")  # warm the per-pod caches
    assert statements("one") == statements("forty")
