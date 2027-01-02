"""Workflow action endpoints: health check, assignment, DT, reviews, acceptance."""
from datetime import date, datetime, timezone

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    UploadFile,
)
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core import audit_actions
from app.core.access import VALIDATION_TAB, Feature as F, check, require_access, require_any, require_assign
from app.core.database import get_db
from app.core.streaming import send_file
from app.core.deps import (
    COORDINATOR,
    CONTRACTOR,
    PM,
    get_current_user,
)
from app.models.reference import Contractor, User
from app.models.workitem import (
    Assignment,
    DriveTest,
    DriveTestEvidence,
    Village,
    WorkItem,
)
from app.models.acceptance import Acceptance
from app.schemas import (
    AcceptanceUpdate,
    EvidenceOut,
    AssignmentCreate,
    BulkAssignmentCreate,
    DriveTestCreate,
    MyDtCounts,
    ReportCheckOut,
    SiteZipIn,
    SiteZipOut,
    SiteZipPartOut,
    ReturnToCoordinatorRequest,
    ReviewRequest,
)
from app.services import acceptance_workflow as acceptance_flow
from app.services import assignment_owner, evidence_store
from app.services import hc_queues
from app.services import health_check as hc
from app.services import drive_test_completion, dt_assignment_history, dt_result_sheet, dt_site_zip, dt_ssv, dt_workflow, repeat_tests, undo, workflow_reasons
from app.models.workflow_reason import DT_SEND_BACK
from app.services.audit import notify, notify_roles, record_audit
from app.services.drive_test_analytics import is_dt_done
from app.services.visibility import apply_work_item_scope, visible_work_item_ids
from app.services.workflow import refresh_stage, was_sent_back

router = APIRouter(tags=["workflow"])


def _load_work_item(work_item_id: int, db: Session, user: User) -> WorkItem:
    stmt = select(WorkItem).where(
        WorkItem.id == work_item_id, WorkItem.deleted_at.is_(None)
    )
    stmt = apply_work_item_scope(stmt, user, db)
    wi = db.execute(stmt).scalars().one_or_none()
    if wi is None:
        raise HTTPException(status_code=404, detail="Work item not found")
    return wi


def _load_drive_test(drive_test_id: int, db: Session, user: User) -> DriveTest:
    """Load an active drive test whose site this user may see, or 404.

    Resolving by primary key alone let any coordinator approve any drive test
    in the country — and approving is what writes ``dt_status = "Done"`` onto
    the work item, so it moved a national KPI for a site the reviewer had no
    authority over.
    """
    stmt = (
        select(DriveTest)
        .where(DriveTest.id == drive_test_id, DriveTest.is_active.is_(True))
        .where(DriveTest.work_item_id.in_(visible_work_item_ids(user, db)))
    )
    dt = db.execute(stmt).scalars().one_or_none()
    if dt is None:
        raise HTTPException(404, "Active drive test not found")
    return dt


def _load_village(village_id: int, db: Session, user: User) -> Village:
    """Load a village this user may see, or 404.

    Same rule as the acceptance module's loader of the same name, and for the
    same reason: a missing village and someone else's village must give the
    same answer, or the endpoint becomes a way to enumerate them.
    """
    village = db.execute(
        acceptance_flow.visible_villages(user, db).where(Village.id == village_id)
    ).scalars().one_or_none()
    if village is None:
        raise HTTPException(404, "Village not found")
    return village


def _require_active_assignment(wi: WorkItem, user: User) -> None:
    """A contractor may only record work on a site currently assigned to them.

    ``apply_work_item_scope`` deliberately includes every assignment a
    contractor has *ever* held, so a site moved to someone else does not vanish
    from their history. That is right for reads and too wide for writes: it let
    a contractor removed from a site keep submitting health checks and drive
    tests against it, indefinitely.

    Staff roles are unaffected -- a PM submitting on a contractor's behalf is a
    normal part of the workflow. This narrows the contractor case only, the
    same way ``return_to_coordinator`` on this router already did.
    """
    if user.role.name != CONTRACTOR:
        return
    active = next((a for a in wi.assignments if a.is_active), None)
    if active is None or active.contractor_id != user.contractor_id:
        raise HTTPException(
            403, "This site is not currently assigned to your company."
        )


def _assert_assignable(
    db: Session, wi: WorkItem, assignment_type: str
) -> None:
    """An official drive test may only be assigned to a site that passed HC.

    This is the lifecycle's central rule, and until now it was enforced by
    which checkbox the interface chose to draw -- so the Work Items bulk bar
    and this router's own single-site form would both accept a Problematic or
    never-checked site. Enforced here, both endpoints get it, and so does
    whatever calls them next.

    Only ``official`` assignments are gated. ``first`` is the vestigial type
    that predates ``hc_assignments`` and no longer means a drive test.
    """
    if assignment_type != "official":
        return
    label = wi.site.site_code if wi.site else f"Work item {wi.id}"
    try:
        hc.assert_ready_for_dt(db, wi.id, site_label=label)
    except hc.NotReadyForDriveTest as exc:
        raise HTTPException(400, str(exc)) from None


def _assert_free(wi: WorkItem) -> None:
    """A site a contractor already holds is not in the Assign list. It gets
    here from a page opened before somebody else assigned it; replacing that
    contractor is Reassign, which asks for a reason."""
    held = next((a for a in wi.assignments if a.is_active and a.returned_at is None), None)
    if held is not None:
        label = wi.site.site_code if wi.site else f"Work item {wi.id}"
        raise HTTPException(
            409, f"{label} is already assigned to {held.contractor.name}. Refresh the page and try again."
        )


def _assert_may_assign(db: Session, wi: WorkItem, assignment_type: str, new_villages: dict, user: User) -> None:
    """A site waiting for a repeat drive test needs no other health check
    (UEP-130). One whose contractor gets villages CPM added may be held."""
    if wi.repeat_test_open:
        _assert_free(wi)
    elif wi.id in new_villages and is_dt_done(wi):
        added = list(db.scalars(select(Village).where(Village.id.in_(new_villages[wi.id]))))
        repeat_tests.open_for(db, wi, added, villages_before=len(wi.villages) - len(added), user_id=user.id,
                              reason="Assigned for villages CPM added to a drive-tested site (UEP-130)")
    elif wi.id not in new_villages:
        _assert_assignable(db, wi, assignment_type)
        _assert_free(wi)


def _assert_contractor(db: Session, contractor_id: int) -> None:
    if db.get(Contractor, contractor_id) is None:
        raise HTTPException(404, "Contractor not found")


def _now() -> datetime:
    return datetime.now(timezone.utc)


# The single-flag health check endpoint that used to live here is gone.
#
# It wrote a ``health_checks`` row: a Ready/Problematic verdict with no round,
# no per-technology detail, no remediation and no history -- which is every
# part of the health check the lifecycle is made of. It survived the move to
# ``hc_tasks`` as a second way to declare a site ready, reachable by PM and
# Contractor, and ``derive_stage`` still honoured it. A site could therefore
# reach an official drive test on a verdict that no subcontractor measured and
# no coordinator reviewed.
#
# The table and the read-side fallback stay, so pre-migration rows still
# resolve. Only the ability to write new ones is withdrawn. Health checks are
# created through ``/hc/assignments`` and submitted through
# ``/hc/tasks/{id}/result``.


@router.post("/work-items/{work_item_id}/assignment")
def create_assignment(
    work_item_id: int,
    payload: AssignmentCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_assign(F.DT_ASSIGNMENT, level="edit")),
):
    """PM or Coordinator assigns the work item. A returned assignment is closed."""
    _assert_contractor(db, payload.contractor_id)
    dt_workflow.lock_sites(db, [work_item_id])
    wi = _load_work_item(work_item_id, db, user)
    _assert_may_assign(db, wi, payload.assignment_type, dt_workflow.new_village_ids(db, [wi.id]), user)
    dt_workflow.hand_over(db, wi)

    # Associate through the relationship so the loaded collection stays
    # consistent and refresh_stage below sees the new active assignment.
    wi.assignments.append(
        Assignment(
            assignment_type=payload.assignment_type,
            contractor_id=payload.contractor_id,
            assigned_by=user.id,
            assigned_at=_now(),
            remarks=payload.remarks,
            is_active=True,
        )
    )
    db.flush()
    if payload.assignment_type == "official":
        _mark_ongoing(wi)
    refresh_stage(wi)
    record_audit(
        db, user_id=user.id, action=audit_actions.ASSIGNED,
        module="Assignment", entity_type="WorkItem",
        entity_id=wi.id, new_value={"contractor_id": payload.contractor_id},
    )
    db.commit()
    return {"status": "ok", "stage": wi.current_stage}


@router.post("/work-items/{work_item_id}/return-to-coordinator")
def return_to_coordinator(
    work_item_id: int,
    payload: ReturnToCoordinatorRequest,
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.MY_DRIVE_TESTS, "edit")),
):
    """Contractor hands the site back before a drive test can be attempted.

    Covers the small fraction of assignments a contractor genuinely cannot
    proceed with (blocked road, site down, access denied, ...). The active
    assignment is flagged rather than deactivated, so the PM/Coordinator
    queue can see exactly which sites bounced back and why; creating a new
    assignment (single or bulk) naturally supersedes the flag.
    """
    dt_workflow.lock_sites(db, [work_item_id])
    wi = _load_work_item(work_item_id, db, user)
    active = next((a for a in wi.assignments if a.is_active), None)
    if active is None:
        raise HTTPException(400, "This site has no active assignment to return.")
    if active.contractor_id != user.contractor_id:
        raise HTTPException(403, "This site is not assigned to your company.")

    active.returned_at = _now()
    active.return_reason = payload.reason
    db.flush()
    refresh_stage(wi)
    record_audit(
        db, user_id=user.id, action=audit_actions.RETURNED,
        module="Assignment", entity_type="WorkItem",
        entity_id=wi.id, new_value={"returned": True, "reason": payload.reason},
    )
    _tell_who_assigns(db, wi, payload.reason)
    db.commit()
    return {"status": "ok", "stage": wi.current_stage}


def _tell_who_assigns(db: Session, wi: WorkItem, reason: str) -> None:
    """A returned site is assigned again by the PM or the assignment owner."""
    notice = {
        "type": "AssignmentReturned", "message": f"Contractor returned work item {wi.id}: {reason}",
        "entity_type": "WorkItem", "entity_id": wi.id,
    }
    notify_roles(db, role_names=[PM], **notice)
    owner = assignment_owner.owner(db)
    if owner is not None and owner.active:
        notify(db, user_id=owner.id, **notice)


def _mark_ongoing(wi: WorkItem, before: dict[str, str | None] | None = None) -> None:
    """In-app DT assignment puts the site's drive test under way (decided
    October 2026, UEP-24 F7): ``dt_status = 'Ongoing'``, which is what the DT
    dashboard's Ongoing card reads. A site whose drive test is already Done
    (assigned again only for villages CPM added later) keeps Done."""
    from app.services import cpm_columns as C

    if before is not None:
        before[str(wi.id)] = wi.dt_status
    if C.normalize_dt_status(wi.dt_status) != C.DT_STATUS_DONE:
        wi.dt_status = C.DT_STATUS_ONGOING


@router.post("/work-items/assign")
def bulk_assign(
    payload: BulkAssignmentCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_assign(F.DT_ASSIGNMENT, level="edit")),
):
    """PM or Coordinator assigns many work items to one contractor at once.

    Backs both the "Ready for Assignment" queue and the HC Result screen.
    Per item: deactivate any prior active assignment (one active per item),
    create the new one, then refresh the stage to "Assigned".
    """
    if payload.assignment_type not in ("first", "official"):
        raise HTTPException(400, "assignment_type must be 'first' or 'official'")
    _assert_contractor(db, payload.contractor_id)

    assigned = 0
    # What this batch created and what it replaced, per site: the record an
    # undo restores from (services/undo.py).
    created: dict[str, int] = {}
    replaced: dict[str, list[int]] = {}
    # Each site's DT status before this batch, so an undo puts it back.
    dt_status_before: dict[str, str | None] = {}
    ids = list(dict.fromkeys(payload.work_item_ids))  # de-dupe, preserve order
    # A site back in Assign only for villages CPM added later is assigned for
    # those villages alone, and keeps its DT done (UEP-14 §4).
    dt_workflow.lock_sites(db, ids)
    new_villages = dt_workflow.new_village_ids(db, ids)
    villages_recorded = 0
    for wid in ids:
        wi = _load_work_item(wid, db, user)
        _assert_may_assign(db, wi, payload.assignment_type, new_villages, user)
        replaced[str(wi.id)] = dt_workflow.hand_over(db, wi)
        # Associate through the relationship (not a raw db.add) so the loaded
        # collection stays consistent and refresh_stage sees the new row.
        new = Assignment(
            assignment_type=payload.assignment_type,
            contractor_id=payload.contractor_id,
            assigned_by=user.id,
            assigned_at=_now(),
            remarks=payload.remarks,
            is_active=True,
        )
        wi.assignments.append(new)
        db.flush()
        villages_recorded += dt_workflow.record_assignment_villages(db, new, only=new_villages.get(wid))
        created[str(wi.id)] = new.id
        _mark_ongoing(wi, dt_status_before)
        refresh_stage(wi)
        assigned += 1

    entry = record_audit(
        db, user_id=user.id, action=audit_actions.ASSIGNED,
        module="Assignment", entity_type=undo.DT_ASSIGN_BATCH,
        entity_id=payload.contractor_id,
        new_value={
            "contractor_id": payload.contractor_id, "count": assigned,
            "created": created, "replaced": replaced,
            "dt_status_before": dt_status_before,
        },
    )
    db.flush()
    db.commit()
    numbers = dt_assignment_history.codes(db)
    # ``batch_id`` names this assignment for POST /work-items/assign/{id}/undo.
    return {
        "status": "ok", "assigned": assigned, "batch_id": entry.id,
        "villages": villages_recorded, "batch_code": numbers[min(created.values())] if created else None,
    }


@router.post("/work-items/assign/{batch_id}/undo")
def undo_bulk_assign(
    batch_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_assign(F.DT_ASSIGNMENT, level="edit")),
):
    """Take back a bulk assignment: same user, within two minutes, nothing
    filed since. Restores each site's previous assignment and stage."""
    try:
        undo.undo_dt_assignment(
            db, user, batch_id, lambda wid: _load_work_item(wid, db, user)
        )
    except LookupError as exc:
        raise HTTPException(404, str(exc)) from None
    except undo.UndoRefused as exc:
        db.rollback()
        raise HTTPException(409, str(exc)) from None
    db.commit()
    return {"status": "ok"}


@router.post("/work-items/{work_item_id}/drive-test")
def submit_drive_test(
    work_item_id: int,
    payload: DriveTestCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.FIELD_RESULTS, "edit")),
):
    """Contractor submits a drive test; the date is all it needs (UEP-34).
    Previous active DT is archived. A submission carrying files uses
    ``/drive-test/upload``."""
    return _submit_drive_test(db, user, work_item_id, payload.execution_date,
                              payload.report_link, [], payload.comment)


@router.post("/work-items/{work_item_id}/drive-test/upload")
def submit_drive_test_with_files(
    work_item_id: int,
    execution_date: date | None = Form(None),
    report_link: str | None = Form(None, max_length=500),
    comment: str | None = Form(None, max_length=1000),
    files: list[UploadFile] = File(default=[]),
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.FIELD_RESULTS, "edit")),
):
    """A submission with files, for a site without villages. The report of a
    village is uploaded and checked on its own first (UEP-85)."""
    return _submit_drive_test(db, user, work_item_id, execution_date, report_link, files, comment)


def _report_village(db: Session, user: User, work_item_id: int, village_id: int) -> tuple[WorkItem, Village]:
    if user.role.name == CONTRACTOR:
        check(user, F.MY_DRIVE_TESTS, "edit")
    wi = _load_work_item(work_item_id, db, user)
    _require_active_assignment(wi, user)
    village = dt_ssv.report_villages(db, [wi.id]).get(wi.id, {}).get(village_id)
    if village is None:
        raise HTTPException(404, "This village needs no report on this site.")
    if any(d.status == "Submitted" for d in wi.drive_tests):
        raise HTTPException(409, DT_ALREADY_WAITING)
    return wi, village


@router.put("/work-items/{work_item_id}/villages/{village_id}/report", response_model=ReportCheckOut)
def upload_village_report(
    work_item_id: int,
    village_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.FIELD_RESULTS, "edit")),
):
    """Check one village's report against Resolution 283 (UEP-85). Green: it is
    kept until the drive test is sent. Red: the answer says what failed, and
    nothing is kept. 422: not a report."""
    wi, village = _report_village(db, user, work_item_id, village_id)
    return dt_ssv.receive(db, wi, village, file, user)


@router.delete("/work-items/{work_item_id}/villages/{village_id}/report", status_code=204)
def remove_village_report(
    work_item_id: int,
    village_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.FIELD_RESULTS, "edit")),
):
    """Take back a report that has not been sent yet."""
    _, village = _report_village(db, user, work_item_id, village_id)
    dt_ssv.drop(db, village.id)
    db.commit()


DT_ALREADY_WAITING = "A drive test for this site is already waiting for review."
DT_COMMENT_REQUIRED = "Say what you changed before sending it again."


def _upload_site(db: Session, user: User, work_item_id: int) -> tuple[WorkItem, dict[int, Village]]:
    """The site a ZIP is being uploaded for, and its villages that need a report."""
    if user.role.name == CONTRACTOR:
        check(user, F.MY_DRIVE_TESTS, "edit")
    wi = _load_work_item(work_item_id, db, user)
    _require_active_assignment(wi, user)
    villages = dt_ssv.report_villages(db, [wi.id]).get(wi.id, {})
    if not villages:
        raise HTTPException(404, "This site needs no report.")
    if any(d.status == "Submitted" for d in wi.drive_tests):
        raise HTTPException(409, DT_ALREADY_WAITING)
    return wi, villages


@router.post("/work-items/{work_item_id}/site-zip/parts", response_model=SiteZipPartOut)
def upload_site_zip_part(
    work_item_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.FIELD_RESULTS, "edit")),
):
    """One piece of a site's ZIP. Answers with its digest, named again at the end."""
    _upload_site(db, user, work_item_id)
    return {"part": dt_site_zip.receive_part(db, file)}


@router.post("/work-items/{work_item_id}/site-zip", response_model=SiteZipOut)
def check_site_zip(
    work_item_id: int,
    payload: SiteZipIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.FIELD_RESULTS, "edit")),
):
    """Put the parts together and check every village. All pass: the reports are
    kept until the drive test is sent. 422: the ZIP cannot be used at all."""
    wi, villages = _upload_site(db, user, work_item_id)
    return dt_site_zip.finish(db, wi, villages, payload.parts, user)


def _check_drive_test_submission(wi: WorkItem, execution_date, comment: str | None = None) -> None:
    """UEP-24 F2/F3: one open drive test per site, with a sensible date: 409
    for the duplicate, 422 for the date. A drive test that was Returned or
    Rejected may be submitted again, with a comment saying what changed
    (UEP-40)."""
    if any(d.status == "Submitted" for d in wi.drive_tests):
        raise HTTPException(409, DT_ALREADY_WAITING)
    if execution_date is None:
        raise HTTPException(422, "Add the date the drive test was carried out.")
    if was_sent_back(wi) and not (comment or "").strip():
        raise HTTPException(422, DT_COMMENT_REQUIRED)
    from app.core import jalali
    from app.services.explorer import on_air_date

    if execution_date > jalali.tehran_today():
        raise HTTPException(
            422, "The drive test date can't be in the future. Pick the day it was carried out."
        )
    on_air = on_air_date(wi)
    if on_air is not None and execution_date < on_air:
        raise HTTPException(
            422,
            "The drive test date must be on or after the site's on-air date "
            f"({jalali.format_shamsi(on_air)}).",
        )


def _store_evidence(db: Session, dt: DriveTest, file: UploadFile, user: User) -> DriveTestEvidence:
    """Keep one uploaded file against a drive test, through the evidence store."""
    try:
        content = evidence_store.read_capped(file.file)
        stored = evidence_store.store(db, file.filename or "", content)
    except evidence_store.EvidenceError as exc:
        raise HTTPException(400, str(exc)) from None
    record = DriveTestEvidence(
        drive_test_id=dt.id,
        sha256=stored["sha256"],
        stored_path=stored["stored_path"],
        original_filename=(file.filename or "")[:255],
        content_type=file.content_type,
        size_bytes=stored["size_bytes"],
        uploaded_by=user.id,
        uploaded_at=_now(),
    )
    db.add(record)
    record_audit(
        db, user_id=user.id, action=audit_actions.SUBMITTED,
        module="DriveTest", entity_type="DriveTestEvidence",
        entity_id=dt.id, new_value={"filename": record.original_filename},
    )
    return record


def _submit_drive_test(db: Session, user: User, work_item_id: int, execution_date,
                       report_link: str | None, files: list[UploadFile],
                       comment: str | None = None) -> dict:
    if user.role.name == CONTRACTOR:
        check(user, F.MY_DRIVE_TESTS, "edit")  # Their own tab decides too.
    dt_workflow.lock_sites(db, [work_item_id])
    wi = _load_work_item(work_item_id, db, user)
    _require_active_assignment(wi, user)
    villages = dt_ssv.report_villages(db, [wi.id]).get(wi.id, {})
    if len(files) > evidence_store.MAX_FILES_PER_SUBMISSION:
        raise HTTPException(
            422, f"Attach at most {evidence_store.MAX_FILES_PER_SUBMISSION} files to one drive test.",
        )
    _check_drive_test_submission(wi, execution_date, comment)
    new_reports = earlier = {}
    by_village = dt_ssv.SSV_REQUIRED and bool(villages)
    if by_village:
        if files:
            raise HTTPException(422, "Upload the report of each village on its own, then send the drive test.")
        new_reports = {r.village_id: r for r in dt_ssv.ready_reports(db, [wi.id])}
        earlier = dt_ssv.earlier_reports(wi)
        dt_ssv.require_complete(dt_ssv.missing_villages(villages, new_reports, earlier))
    for prev in wi.drive_tests:
        if prev.is_active:
            prev.is_active = False

    # Associate through the relationship (not a raw db.add) so the loaded
    # collection stays consistent and refresh_stage below actually sees the
    # new drive test. With db.add() the stage silently stayed "Assigned".
    dt = DriveTest(
        execution_date=execution_date,
        report_link=(report_link or "").strip() or None,
        contractor_comment=(comment or "").strip() or None,
        status="Submitted",
        submitted_at=_now(),
        is_active=True,
    )
    wi.drive_tests.append(dt)
    db.flush()
    if by_village:
        dt_ssv.attach(db, dt, villages, new_reports, earlier)
    else:
        for file in files:
            _store_evidence(db, dt, file, user)
    refresh_stage(wi)
    record_audit(
        db, user_id=user.id, action=audit_actions.SUBMITTED,
        module="DriveTest", entity_type="WorkItem",
        entity_id=wi.id,
        new_value={"drive_test_id": dt.id, **({"comment": dt.contractor_comment} if dt.contractor_comment else {})},
    )
    notify_roles(db, role_names=[COORDINATOR], type="DTSubmitted",
                 message=f"Drive test submitted for work item {wi.id}",
                 entity_type="WorkItem", entity_id=wi.id)
    try:
        db.commit()
    except IntegrityError:
        # Two submissions racing past the check: the partial unique index
        # (one Submitted row per work item) refuses the second.
        db.rollback()
        raise HTTPException(409, DT_ALREADY_WAITING) from None
    return {"status": "ok", "drive_test_id": dt.id, "stage": wi.current_stage}


@router.post("/drive-tests/{drive_test_id}/coordinator-review")
def review_drive_test(
    drive_test_id: int,
    payload: ReviewRequest,
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.DT_REVIEW, "edit")),
):
    """PM or Coordinator validates a submitted drive test. Approval is terminal.

    The path keeps the ``coordinator-review`` spelling because it is in
    people's clients and bookmarks, but the Coordinator is no longer the only
    role that may reach it: a PM could not approve a drive test at all, which
    left the busiest role in the platform unable to finish the work it had
    assigned.

    Approval rests on the drive-test date; no report file is needed (UEP-34).

    Approving is what makes a drive test *count*: besides moving the work
    item to its final stage, it writes the outcome through to the work
    item's ``dt_status`` / ``dt_date_gregorian`` and starts acceptance
    (``services/drive_test_completion``). Those two columns are what
    the Drive Test dashboard's "DT Done" KPI reads. Without this write-back
    the CPM import remains the only thing that can ever mark a site Done,
    and in-app drive tests stay invisible to the dashboard that exists to
    report on them.
    """
    if payload.decision not in ("Approved", "Rejected", "Returned"):
        raise HTTPException(400, "decision must be Approved, Rejected or Returned")
    if payload.decision != "Approved" and workflow_reasons.note_missing(db, DT_SEND_BACK, payload.comment):
        raise HTTPException(422, workflow_reasons.NOTE_REQUIRED)
    # 404 when out of scope. The site first, like everyone who changes it.
    dt_workflow.lock_sites(db, [_load_drive_test(drive_test_id, db, user).work_item_id])
    # Locked until this decision is committed, so two people deciding one drive
    # test at the same moment take turns and the second hears it is decided.
    dt = db.execute(
        select(DriveTest).where(DriveTest.id == drive_test_id)
        .with_for_update().execution_options(populate_existing=True)
    ).scalars().one()
    if dt.status != "Submitted":
        raise HTTPException(409, f"This drive test is already decided: {dt.status}. Refresh the page.")
    wi = _load_work_item(dt.work_item_id, db, user)

    dt.status = payload.decision
    dt.coordinator_reviewed_by = user.id
    dt.coordinator_reviewed_at = _now()
    dt.coordinator_comment = payload.comment
    db.flush()

    if payload.decision != "Approved":
        # Send back opens Round N+1 with the same contractor and a new SLA
        # clock; the old assignment stays in history (UEP-14 §3.5).
        dt_workflow.open_next_round(db, wi, user)
    if payload.decision == "Approved":
        # Write-back: the in-app workflow becomes the source of truth for
        # this site's drive-test outcome, and acceptance starts (UEP-34).
        drive_test_completion.complete_drive_test(db, wi, dt, user)
    refresh_stage(wi)
    record_audit(
        db, user_id=user.id,
        action=(
            audit_actions.APPROVED if payload.decision == "Approved"
            else audit_actions.REJECTED
        ),
        module="DriveTest", entity_type="DriveTest",
        entity_id=dt.id,
        new_value={"coordinator_decision": payload.decision},
    )
    if payload.decision != "Approved":
        notify_roles(
            db, role_names=[CONTRACTOR], type="DTRejected",
            message=f"Drive test for work item {wi.id} was {payload.decision.lower()}",
            entity_type="WorkItem", entity_id=wi.id,
        )
    db.commit()
    return {"status": "ok", "stage": wi.current_stage}


# ---------------- My Drive Tests (contractor) ----------------
#
# One place for a contractor to work instead of knowing which sites to open on
# Work Items. To Do is exactly the PM/Coordinator's dt_in_progress queue,
# narrowed to this company's own active assignments -- see
# ``hc_queues.contractor_dt_todo`` for why that reuses the predicate rather
# than re-writing it. The Work Item page's own submit path is unchanged and
# stays working; this is a second way to reach the same endpoints, not a
# replacement for them.
@router.get("/drive-tests/my/queue")
def my_dt_queue(
    tab: str,
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.MY_DRIVE_TESTS, "view")),
):
    """A contractor's own queue: sites still owed (``todo``), or every drive
    test already sent, each with its answer (``submitted``)."""
    if tab == "todo":
        return hc_queues.contractor_dt_todo(db, user)
    if tab == "submitted":
        return hc_queues.contractor_dt_submitted(db, user)
    raise HTTPException(400, "tab must be 'todo' or 'submitted'")


@router.get("/drive-tests/my/counts", response_model=MyDtCounts)
def my_dt_counts(
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.MY_DRIVE_TESTS, "view")),
):
    """Tab badge counts: the sites to do, and the sent ones still waiting."""
    return hc_queues.contractor_dt_counts(db, user)


# ---------------- Drive-test evidence ----------------
#
# The same store as acceptance evidence, and deliberately so: capped read,
# magic-byte validation, SHA-256, safe filename, files on disk with only their
# metadata in the database, and a download that derives its media type from
# what the bytes actually are rather than from what the uploader claimed.
#
# Since UEP-34 a report is optional and the UEP screens send none; files
# already stored stay readable in site history.
@router.post(
    "/drive-tests/{drive_test_id}/evidence",
    response_model=EvidenceOut,
    status_code=201,
)
def upload_drive_test_evidence(
    drive_test_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.DT_EVIDENCE, "edit")),
):
    """Attach a report or measurement file to a submitted drive test."""
    dt = _load_drive_test(drive_test_id, db, user)
    if dt.status != "Submitted":
        raise HTTPException(
            400, "Evidence can only be added while the drive test is awaiting review"
        )
    wi = _load_work_item(dt.work_item_id, db, user)
    _require_active_assignment(wi, user)

    if len(dt.evidence) >= evidence_store.MAX_FILES_PER_SUBMISSION:
        raise HTTPException(
            400,
            f"At most {evidence_store.MAX_FILES_PER_SUBMISSION} files per "
            "drive test",
        )

    record = _store_evidence(db, dt, file, user)
    db.commit()
    db.refresh(record)
    return EvidenceOut.model_validate(record)


def _visible_drive_test(db: Session, user: User, drive_test_id: int) -> DriveTest:
    dt = db.get(DriveTest, drive_test_id)
    # Same answer for absent and out-of-scope, as for a single file.
    if dt is None or dt.work_item_id not in set(db.execute(visible_work_item_ids(user, db)).scalars()):
        raise HTTPException(404, "Drive test not found")
    return dt


@router.get("/drive-tests/{drive_test_id}/ssv")
def list_drive_test_ssv(
    drive_test_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user),
):
    """The SSV report of each village of a drive test (UEP-52)."""
    dt = _visible_drive_test(db, user, drive_test_id)
    names = {v.id: v for v in dt_ssv.site_villages(db, db.get(WorkItem, dt.work_item_id)).values()}
    return [
        {
            "evidence_id": ev.id, "village_id": ev.village_id,
            "village_name": names[ev.village_id].village_name if ev.village_id in names else None,
            "village_code": names[ev.village_id].village_code if ev.village_id in names else None,
            "filename": ev.original_filename, "size_bytes": ev.size_bytes, "check": ev.report_check,
        }
        for ev in sorted(dt.evidence, key=lambda e: e.id) if ev.village_id is not None
    ]


@router.get("/drive-tests/{drive_test_id}/ssv.zip")
def download_drive_test_ssv_zip(
    drive_test_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user),
):
    """Every SSV report of a drive test in one ZIP, each named after its village."""
    dt = _visible_drive_test(db, user, drive_test_id)
    files = [(f"{ev.village_id}_{ev.original_filename.replace('/', '_')}", ev.stored_path)
             for ev in sorted(dt.evidence, key=lambda e: e.id) if ev.village_id is not None]
    name = f"ssv_drive_test_{dt.id}.zip"
    db.close()  # a download can last minutes; it reads with its own session
    return send_file(dt_ssv.zip_stream(files), name)


@router.get("/drive-tests/{drive_test_id}/result.xlsx")
def download_drive_test_result(
    drive_test_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user),
):
    """The Resolution 283 result of a drive test as Excel (UEP-85)."""
    dt = _visible_drive_test(db, user, drive_test_id)
    built = dt_result_sheet.build(dt, dt_ssv.site_villages(db, db.get(WorkItem, dt.work_item_id)))
    return StreamingResponse(
        built.chunks(), media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="resolution-283_drive_test_{dt.id}.xlsx"'},
    )


@router.get("/drive-tests/evidence/{evidence_id}/download")
def download_drive_test_evidence(
    evidence_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Download one drive-test evidence file, if the caller may see its site."""
    record = db.get(DriveTestEvidence, evidence_id)
    if record is None:
        raise HTTPException(404, "Evidence not found")
    dt = db.get(DriveTest, record.drive_test_id)
    # Same answer for absent and out-of-scope, as everywhere else: the
    # difference between "no" and "not yours" is a way to enumerate ids.
    if dt is None or dt.work_item_id not in set(
        db.execute(visible_work_item_ids(user, db)).scalars()
    ):
        raise HTTPException(404, "Evidence not found")

    if not evidence_store.sizes(db, [record.sha256]):
        raise HTTPException(404, "The stored file is missing")
    # The type comes from the extension the magic bytes were checked against,
    # never the Content-Type the uploader sent -- echoing that back is how a
    # document becomes a script.
    db.close()
    return send_file(evidence_store.chunks(record.stored_path), record.original_filename,
                     evidence_store.media_type_for(record.stored_path), record.size_bytes)


@router.patch("/villages/{village_id}/acceptance/{technology}")
def update_acceptance(
    village_id: int,
    technology: str,
    payload: AcceptanceUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_any(tuple(VALIDATION_TAB.values()), "edit")),
):
    """Coordinator updates ICT/CRA status for one technology of a village."""
    if payload.ict_status is not None:
        check(user, F.ICT_VALIDATION, "edit")
    if payload.cra_status is not None:
        check(user, F.CRA_VALIDATION, "edit")
    village = _load_village(village_id, db, user)
    acc = (
        db.query(Acceptance)
        .filter(Acceptance.village_id == village.id, Acceptance.technology == technology)
        .one_or_none()
    )
    if acc is None:
        acc = Acceptance(village_id=village.id, technology=technology)
        db.add(acc)

    old = {"ict": acc.ict_status, "cra": acc.cra_status}
    if payload.ict_status is not None:
        acc.ict_status = payload.ict_status
        acc.ict_date = payload.ict_date
    if payload.cra_status is not None:
        acc.cra_status = payload.cra_status
        acc.cra_date = payload.cra_date
    db.flush()
    # This edits an acceptance without a submission behind it, so the queue's
    # cached per-authority status has to be rebuilt from what the row now says
    # — otherwise My Work would keep showing the village where it used to be.
    acceptance_flow.recompute_authority_statuses(db, [village])
    record_audit(
        db, user_id=user.id, action=audit_actions.UPDATED,
        module="Acceptance", entity_type="Acceptance",
        entity_id=acc.id, old_value=old,
        new_value={"ict": acc.ict_status, "cra": acc.cra_status},
    )
    db.commit()
    return {"status": "ok"}
