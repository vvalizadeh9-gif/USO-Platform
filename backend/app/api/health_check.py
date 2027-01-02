"""Health Check workflow endpoints (Phase A).

Coordinator: basket, create assignment, list assignments, results.
Subcontractor: my assignments, submit per-site result, download/upload template.
"""
from collections import defaultdict
from datetime import timedelta
from urllib.parse import quote

from fastapi import (
    APIRouter,
    Depends,
    File,
    HTTPException,
    Query,
    Response,
    UploadFile,
)
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core import audit_actions
from app.core.access import (
    Feature as F,
    check,
    is_assignment_owner,
    moves_problem_sites,
    require_access,
    require_any,
    require_assign,
    require_problem_sites,
)
from app.core.database import get_db
from app.core.deps import (
    CONTRACTOR,
    ADMIN,
    COORDINATOR,
    PM,
    get_current_user,
)
from app.models.health_check import HcAssignment, HcFixMove, HcRemediation, HcTask
from app.models.reference import Contractor, User
from app.models.workitem import Site, WorkItem
from app.schemas import (
    ReassignRequest,
    DtAssignmentRow,
    DtInProgressRow,
    DtReviewRow,
    HcAssignmentCreate,
    HcAssignmentListItem,
    ContractorLoadRow,
    HcAssignmentOut,
    HcBulkReviewRequest,
    HcConfirmRequest,
    HcBasketItem,
    HcHistoryEvent,
    HcInProgressRow,
    HcQueueCounts,
    HcRemediationClose,
    HcFixHome,
    HcFixPass,
    HcFixSend,
    HcJourney,
    HcProblemHistoryRow,
    HcRemediationRow,
    HcSiteFile,
    HcTeamHistoryRow,
    HcResultRow,
    HcReviewSubmit,
    HcTaskResultSubmit,
    HcTechnologyOut,
    SiteCardOut,
    SiteHistoryPage,
)
from app.services import assignment_owner, hc_fixes, hc_queues
from app.services import health_check as hc
from app.services import site_history_list as site_list
from app.services import contractor_load, dt_workflow, evidence_store, pipeline, undo
from app.services.action_queues import sla
from app.services.action_queues.context import QueueContext
from app.services.audit import notify, notify_roles, record_audit
from app.services.tech_parser import parse_technologies
from app.services.visibility import visible_work_item_ids
from app.services.hc_template import (
    build_assignment_feedback_export,
    build_results_export,
    build_template,
    parse_template,
)

_XLSX_MEDIA_TYPE = (
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
)

router = APIRouter(prefix="/hc", tags=["health-check"])

#: UEP-25: every export also needs the "Export to Excel" feature.
EXPORTER = Depends(require_access(F.EXPORTS))


# ---------------- Scoped loaders ----------------
#
# Every handler below that takes an id in its path goes through one of these.
# They resolve and authorise in a single query, which is the point: the
# previous ``db.get(HcTask, task_id)`` calls resolved without authorising at
# all, so a role guard that said "contractors may submit results" was read as
# "this contractor may submit *this* result".
#
# Both answer 404 rather than 403 for a record that exists but is out of
# scope, matching ``_load_village`` in the acceptance module: a contractor must
# not be able to map which task ids belong to a competitor by reading the
# difference between "no" and "not yours".
#: One batch: assigning it, its results, and the contractor working it.
#: What the contractor may add for the whole site.
SITE_FILE_TYPES = ("pdf", "zip", "jpg", "jpeg", "xlsx", "xls")

_BATCH_TABS = (F.HC_ASSIGN, F.HC_RESULTS, F.MY_HEALTH_CHECK)


def _load_assignment(db: Session, user: User, assignment_id: int) -> HcAssignment:
    assignment = db.execute(
        hc.visible_assignments(db, user).where(HcAssignment.id == assignment_id)
    ).scalar_one_or_none()
    if assignment is None:
        raise HTTPException(404, "Assignment not found")
    return assignment


def _check_own_tab(user: User) -> None:
    """A contractor hands in results from My health checks, so that tab
    decides too; the PM does it for them with "Submit field results" alone."""
    if user.role.name == CONTRACTOR:
        check(user, F.MY_HEALTH_CHECK, "edit")


def _load_task(db: Session, user: User, task_id: int) -> HcTask:
    task = db.execute(
        hc.visible_tasks(db, user).where(HcTask.id == task_id)
    ).scalar_one_or_none()
    if task is None:
        raise HTTPException(404, "Task not found")
    return task


def _lock_tasks(db: Session, tasks: list[HcTask]) -> None:
    """Hold these checks until this decision is saved, and read them again: of
    two people deciding one check at the same moment, the second is told."""
    before = {t.id: t.reviewed_at for t in tasks}
    db.execute(
        select(HcTask).where(HcTask.id.in_(before)).order_by(HcTask.id)
        .with_for_update(of=HcTask).execution_options(populate_existing=True)
    ).scalars().all()
    if any(t.reviewed_at != before[t.id] for t in tasks):
        raise HTTPException(409, "Someone else has just decided this result. Refresh the page.")


# ---------------- Coordinator ----------------
@router.get("/basket", response_model=list[HcBasketItem])
def hc_basket(
    db: Session = Depends(get_db),
    user: User = Depends(require_assign(F.HC_ASSIGN)),
):
    """On-air sites still needing a health check, in the user's provinces."""
    return hc_queues.with_villages(db, hc.get_basket(db, user))


@router.post("/assignments", response_model=HcAssignmentOut, status_code=201)
def create_hc_assignment(
    payload: HcAssignmentCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_assign(F.HC_ASSIGN, level="edit")),
):
    """Assign one or many sites to a subcontractor for health check."""
    try:
        assignment = hc.create_assignment(
            db,
            contractor_id=payload.contractor_id,
            work_item_ids=payload.work_item_ids,
            user=user,
        )
    except hc.ScopeError as exc:
        raise HTTPException(404, str(exc)) from None
    except hc.AlreadyInHealthCheck as exc:
        # 409, not 400: the request was well formed and would have been valid
        # a moment ago. The screen answers this by reloading the pool.
        raise HTTPException(409, str(exc)) from None
    record_audit(
        db, user_id=user.id, action=audit_actions.CREATED,
        module="HealthCheck", entity_type="HcAssignment",
        entity_id=assignment.id,
        new_value={"code": assignment.code, "sites": len(payload.work_item_ids)},
    )
    db.commit()
    db.refresh(assignment)
    return hc.build_assignment_out(assignment)


@router.post("/assignments/{assignment_id}/undo")
def undo_hc_assignment(
    assignment_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_assign(F.HC_ASSIGN, level="edit")),
):
    """Withdraw an assignment you made in the last two minutes, before any of
    its sites reported back. The sites return to the pool."""
    assignment = _load_assignment(db, user, assignment_id)
    try:
        undo.undo_hc_assignment(db, user, assignment)
    except LookupError as exc:
        raise HTTPException(404, str(exc)) from None
    except undo.UndoRefused as exc:
        db.rollback()
        raise HTTPException(409, str(exc)) from None
    db.commit()
    return {"status": "ok"}


@router.get("/contractors/load", response_model=list[ContractorLoadRow])
def hc_contractor_load(
    db: Session = Depends(get_db),
    user: User = Depends(require_assign(F.HC_ASSIGN)),
):
    """Each contractor's health-check workload, for the assign panel."""
    return contractor_load.contractor_load(QueueContext(db, user), "hc")


# The newest batches the assignment history lists.
MAX_ASSIGNMENTS = 1000


@router.get("/assignments", response_model=list[HcAssignmentListItem])
def list_hc_assignments(
    db: Session = Depends(get_db),
    user: User = Depends(require_assign(F.HC_ASSIGN, F.HC_RESULTS, F.DT_HISTORY)),
):
    # ``HcAssignment.tasks`` uses lazy="selectin", so reading a.tasks over the
    # assignments issues a single extra IN-query for all their tasks (not
    # an N+1). That gives us each task's result/completed_at needed for the
    # per-assignment feedback breakdown shown in HC History.
    assignments = (
        db.execute(
            hc.visible_assignments(db, user)
            .order_by(HcAssignment.id.desc())
            .limit(MAX_ASSIGNMENTS)
        )
        .scalars()
        .all()
    )
    contractors = dict(db.execute(select(Contractor.id, Contractor.name).where(Contractor.id.in_({a.contractor_id for a in assignments}))).all())
    people = dict(db.execute(select(User.id, User.full_name).where(User.id.in_({a.assigned_by for a in assignments}))).all())
    # Only the sites in the caller's scope are named: a batch can hold others.
    codes = defaultdict(list)
    for assignment_id, code in db.execute(
        select(HcTask.hc_assignment_id, Site.site_code)
        .join(WorkItem, WorkItem.id == HcTask.work_item_id)
        .join(Site, Site.id == WorkItem.site_id)
        .where(HcTask.hc_assignment_id.in_([a.id for a in assignments]), HcTask.work_item_id.in_(visible_work_item_ids(user, db)))
        .order_by(Site.site_code)
    ):
        codes[assignment_id].append(code)
    days = pipeline.sla_days_for(db, [dt_workflow.HC_CHECK_QUEUE])[dt_workflow.HC_CHECK_QUEUE]
    items = []
    for a in assignments:
        stats = hc.build_assignment_stats(a)
        items.append(
            HcAssignmentListItem(
                id=a.id,
                code=a.code,
                contractor_id=a.contractor_id,
                status=a.status,
                created_at=a.assigned_at,
                task_count=stats["sites_assigned"],
                sites_ready=stats["sites_ready"],
                sites_not_ready=stats["sites_not_ready"],
                sites_pending=stats["sites_pending"],
                feedback_received_at=stats["feedback_received_at"],
                aging_days=stats["aging_days"],
                aging_ongoing=stats["aging_ongoing"],
                contractor=contractors.get(a.contractor_id),
                assigned_by=people.get(a.assigned_by),
                due_at=stats["assigned_at"] + timedelta(days=days) if stats["assigned_at"] and days else None,
                site_codes=codes[a.id],
            )
        )
    return items


@router.get("/assignments/{assignment_id}", response_model=HcAssignmentOut)
def get_hc_assignment(
    assignment_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_assign(*_BATCH_TABS)),
):
    return hc.build_assignment_out(_load_assignment(db, user, assignment_id))


# The ceiling on one page of results, and on one export. Both endpoints
# previously returned every completed task ever recorded, joined five ways --
# comfortable with a few hundred rows, and a slow degradation into timeouts as
# the platform ages. A site is health-checked more than once, so this table
# grows faster than the site count.
MAX_RESULTS_PAGE = 500
MAX_EXPORT_ROWS = 20000


@router.get("/results", response_model=list[HcResultRow])
def hc_results(
    reviewed: bool | None = Query(
        default=None,
        description=(
            "false for the review queue (results awaiting a decision), true "
            "for the archive, omitted for both."
        ),
    ),
    limit: int = Query(default=200, ge=1, le=MAX_RESULTS_PAGE),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    user: User = Depends(require_any((F.HC_RESULTS, F.DT_HISTORY), "view")),
):
    """Completed health check results (Ready / Not Ready) with site info.

    ``reviewed`` is what separates the queue from the archive. This endpoint
    returned every completed task ever recorded, so one table was both the
    list of decisions a PM still owes and the record of every decision anyone
    has ever made — and the queue never emptied, which is the one thing an
    active queue has to be able to do.
    """
    stmt = (
        select(HcTask, WorkItem, Site, HcAssignment, Contractor)
        .join(WorkItem, HcTask.work_item_id == WorkItem.id)
        .join(Site, WorkItem.site_id == Site.id)
        .join(HcAssignment, HcTask.hc_assignment_id == HcAssignment.id)
        .join(Contractor, HcAssignment.contractor_id == Contractor.id)
        .where(
            HcTask.completed_at.isnot(None),
            # Province scope. Without this a coordinator granted one province
            # read — and exported — every health-check result in the country.
            HcTask.work_item_id.in_(visible_work_item_ids(user, db)),
        )
        .order_by(HcTask.completed_at.desc(), HcTask.id.desc())
        .options(selectinload(HcTask.technologies), joinedload(Site.province))
        .offset(offset)
        .limit(limit)
    )
    if reviewed is True:
        stmt = stmt.where(HcTask.reviewed_at.isnot(None))
    elif reviewed is False:
        stmt = stmt.where(HcTask.reviewed_at.is_(None))
    rows = db.execute(stmt).all()
    return [
        HcResultRow(
            work_item_id=task.work_item_id,
            site_code=site.site_code,
            province=site.province.name if site.province else None,
            site_type=wi.site_type,
            overall_result=task.overall_result,
            problem_category=task.problem_category,
            problem_categories=[
                r.category.name for r in task.remediations if r.category is not None
            ],
            round_no=task.round_no,
            requested_technologies=parse_technologies(wi.requested_technology),
            reviewed=task.reviewed_at is not None,
            task_id=task.id,
            assignment_code=assignment.code,
            contractor_name=contractor.name,
            technologies=[
                HcTechnologyOut.model_validate(t) for t in task.technologies
            ],
            completed_at=task.completed_at,
            days_waiting=hc_queues.days_since(task.completed_at),
        )
        for task, wi, site, assignment, contractor in rows
    ]


@router.get("/results/export", dependencies=[EXPORTER])
def hc_results_export(
    db: Session = Depends(get_db),
    user: User = Depends(require_any((F.HC_RESULTS, F.DT_HISTORY), "view")),
):
    """Download every completed health-check result as an Excel, all details."""
    stmt = (
        select(HcTask, WorkItem, Site, HcAssignment, Contractor)
        .join(WorkItem, HcTask.work_item_id == WorkItem.id)
        .join(Site, WorkItem.site_id == Site.id)
        .join(HcAssignment, HcTask.hc_assignment_id == HcAssignment.id)
        .join(Contractor, HcAssignment.contractor_id == Contractor.id)
        .where(
            HcTask.completed_at.isnot(None),
            # Province scope. Without this a coordinator granted one province
            # read — and exported — every health-check result in the country.
            HcTask.work_item_id.in_(visible_work_item_ids(user, db)),
        )
        .order_by(HcTask.completed_at.desc(), HcTask.id.desc())
        .options(selectinload(HcTask.technologies))
        # A spreadsheet is built entirely in memory before it is sent, so this
        # is a ceiling on the response and on the container at the same time.
        # Beyond it the answer is a database query, not a download.
        .limit(MAX_EXPORT_ROWS)
    )
    rows = db.execute(stmt).all()
    export_rows = [
        {
            "site_code": site.site_code,
            "site_type": wi.site_type,
            "province": site.province.name if site.province else None,
            "assignment_code": assignment.code,
            "contractor_name": contractor.name,
            "overall_result": task.overall_result,
            "problem_category": task.problem_category,
            "reviewed": task.reviewed_at is not None,
            "completed_at": task.completed_at,
            "technologies": [
                {
                    "technology": t.technology,
                    "result": t.result,
                    "comment": t.comment,
                }
                for t in task.technologies
            ],
        }
        for task, wi, site, assignment, contractor in rows
    ]
    content = build_results_export(export_rows)
    return Response(
        content=content,
        media_type=_XLSX_MEDIA_TYPE,
        headers={
            "Content-Disposition": 'attachment; filename="hc_results.xlsx"'
        },
    )


# ---------------- The active queues ----------------
#
# Each of these is a read over records that already exist. There is no queue
# table, nothing is pushed and nothing is dismissed: an item is in a queue
# exactly while its condition holds, which is why the pool has never gone
# wrong and why the rest of the lifecycle is now modelled the same way.
@router.get("/queues/counts", response_model=HcQueueCounts, deprecated=True)
def queue_counts(
    db: Session = Depends(get_db),
    user: User = Depends(require_any((F.HC_ASSIGN, F.HC_RESULTS, F.HC_PROBLEMATIC), "view")),
):
    """How many items wait in each queue.

    Deprecated: the Health check and Drive test pages read
    ``GET /drive-test/pipeline/summary``, which counts through the queue
    service Home shares. Kept working for any other caller.
    """
    return hc_queues.counts(db, user)


@router.get("/queues/in-progress", response_model=list[HcInProgressRow])
def queue_in_progress(
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.HC_RESULTS, "view")),
):
    """Health checks out with a subcontractor, longest outstanding first."""
    return hc_queues.in_progress(db, user)


@router.get("/queues/remediations", response_model=list[HcRemediationRow])
def queue_remediations(db: Session = Depends(get_db), user: User = Depends(require_problem_sites())):
    """Every problem that is not resolved yet and who has it, for the PM and
    the assignment owner (UEP-130)."""
    return hc_fixes.open_problems(db, user)


@router.get("/queues/remediations/history", response_model=list[HcProblemHistoryRow])
def queue_remediations_history(db: Session = Depends(get_db), user: User = Depends(require_problem_sites())):
    """The resolved ones, and what the next health check said."""
    return hc_fixes.problem_history(db, user)


@router.get("/queues/dt-assignment", response_model=list[DtAssignmentRow])
def queue_dt_assignment(
    db: Session = Depends(get_db),
    user: User = Depends(require_assign(F.DT_ASSIGNMENT)),
):
    """Confirmed-Ready sites awaiting an official drive-test assignment."""
    return hc_queues.with_villages(db, hc_queues.dt_assignment(db, user))


@router.get("/queues/dt-in-progress", response_model=list[DtInProgressRow])
def queue_dt_in_progress(
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.DT_ASSIGNMENT, "view")),
):
    """Assigned sites the contractor still owes a drive test for.

    The step between Assignment and Review, and read-only: every row is
    waiting on the contractor, not on the person reading it.
    """
    return hc_queues.dt_in_progress(db, user)


@router.get("/queues/dt-review", response_model=list[DtReviewRow])
def queue_dt_review(
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.DT_REVIEW, "view")),
):
    """Drive tests submitted and awaiting approval."""
    return hc_queues.dt_review(db, user)


# ---------------- Subcontractor ----------------
@router.get("/my/assignments", response_model=list[HcAssignmentOut])
def my_hc_assignments(
    db: Session = Depends(get_db),
    user: User = Depends(require_any(_BATCH_TABS)),
):
    """HC assignments belonging to the logged-in subcontractor's company.

    The role test is unchanged: this screen is a subcontractor's own work, and
    the three staff roles get a management view of it. What is new is that the
    staff view is now scoped — it used to return every assignment in the
    country regardless of which provinces the user had been granted.
    """
    if user.contractor_id is None and user.role.name not in (ADMIN, PM, COORDINATOR):
        return []
    stmt = hc.visible_assignments(db, user)
    if user.contractor_id is not None:
        stmt = stmt.where(HcAssignment.contractor_id == user.contractor_id)
    assignments = hc.open_and_recent_batches(db, stmt)
    # The batch's due time, for "Due in 23 h" on the contractor's cards (UEP-31).
    days = pipeline.sla_days_for(db, [dt_workflow.HC_CHECK_QUEUE])[dt_workflow.HC_CHECK_QUEUE]
    out = []
    for a in assignments:
        row = hc.build_assignment_out(a)
        assigned = sla.as_datetime(a.assigned_at)
        row["due_at"] = assigned + timedelta(days=days) if assigned and days else None
        out.append(row)
    return out


@router.post("/tasks/{task_id}/result")
def submit_hc_result(
    task_id: int,
    payload: HcTaskResultSubmit,
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.FIELD_RESULTS, "edit")),
):
    """Subcontractor submits per-technology results for one site (final)."""
    _check_own_tab(user)
    task = _load_task(db, user, task_id)
    if task.overall_result is not None:
        raise HTTPException(
            409, "This result is already submitted. Ask the reviewer to mark it problematic."
        )

    requested = set(hc.requested_techs_for_task(task))
    provided = {t.technology for t in payload.technology_results}
    # Enforce: only requested technologies, and all of them.
    if provided != requested:
        raise HTTPException(
            400,
            f"Must submit exactly the requested technologies {sorted(requested)}; "
            f"got {sorted(provided)}.",
        )
    for tr in payload.technology_results:
        if tr.result not in ("Normal", "NotNormal"):
            raise HTTPException(
                400, f"{tr.technology}: result must be 'Normal' or 'NotNormal'."
            )
        # The subcontractor only marks Normal / Not Normal and, when Not
        # Normal, writes a comment. The problem category is assigned later by
        # a Coordinator/PM, so it is NOT required (or accepted) here.
        if tr.result == "NotNormal" and not (tr.comment and tr.comment.strip()):
            raise HTTPException(
                400, f"{tr.technology}: 'Not Normal' requires a comment."
            )

    hc.submit_task_result(
        db,
        task=task,
        technology_results=[tr.model_dump() for tr in payload.technology_results],
    )
    record_audit(
        db, user_id=user.id, action=audit_actions.SUBMITTED,
        module="HealthCheck", entity_type="HcTask",
        entity_id=task.id, new_value={"overall_result": task.overall_result},
    )
    db.commit()
    return {"status": "ok", "overall_result": task.overall_result}


@router.post("/tasks/{task_id}/review")
def review_hc_result(
    task_id: int,
    payload: HcReviewSubmit,
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.HC_RESULTS, "edit")),
):
    """Coordinator/PM validates a completed result.

    Ready → acknowledged (no category). Not Ready → assign one of the four
    problem categories. This is the second stage of the health-check flow:
    the subcontractor decides Normal/Not-Normal; the coordinator/PM decides
    which category a Not-Ready site belongs to.
    """
    task = _load_task(db, user, task_id)
    _lock_tasks(db, [task])
    try:
        hc.review_task(
            db, task=task, problem_categories=payload.selected(), user=user
        )
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None

    record_audit(
        db, user_id=user.id, action=audit_actions.REVIEWED,
        module="HealthCheck", entity_type="HcTask",
        entity_id=task.id,
        new_value={"reviewed": True, "problem_category": task.problem_category},
    )
    db.commit()
    return {
        "status": "ok",
        "problem_category": task.problem_category,
        "reviewed": True,
    }


@router.post("/results/confirm")
def confirm_ready_results(
    payload: HcConfirmRequest,
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.HC_RESULTS, "edit")),
):
    """Confirm several Ready results at once (Confirm ready, Confirm all).

    The same decision ``POST /tasks/{id}/review`` records with no categories,
    taken for each task in one transaction, so a batch is confirmed whole or
    not at all. ``batch_id`` names it for the undo below.
    """
    tasks = [_load_task(db, user, tid) for tid in dict.fromkeys(payload.task_ids)]
    _lock_tasks(db, tasks)
    for task in tasks:
        if task.completed_at is None or task.overall_result != "Ready":
            raise HTTPException(400, "Only Ready results can be confirmed this way.")
        if task.reviewed_at is not None:
            raise HTTPException(409, "One of those results was already decided. Refresh and try again.")
    for task in tasks:
        hc.review_task(db, task=task, problem_categories=[], user=user)
    entry = record_audit(
        db, user_id=user.id, action=audit_actions.REVIEWED,
        module="HealthCheck", entity_type=undo.HC_CONFIRM_BATCH, entity_id=None,
        new_value={"task_ids": [t.id for t in tasks], "reviewed": True},
    )
    db.flush()
    db.commit()
    return {"status": "ok", "confirmed": len(tasks), "batch_id": entry.id}


@router.post("/results/review-bulk")
def review_problematic_results(
    payload: HcBulkReviewRequest,
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.HC_RESULTS, "edit")),
):
    """Send several results to remediation at once, with the categories the
    reviewer picked (UEP-24 F13). One transaction: all or none."""
    if not payload.problem_categories:
        raise HTTPException(400, "Pick at least one owning team.")
    tasks = [_load_task(db, user, tid) for tid in dict.fromkeys(payload.task_ids)]
    _lock_tasks(db, tasks)
    for task in tasks:
        if task.completed_at is None:
            raise HTTPException(400, "One of those sites has no result yet. Refresh and try again.")
        if task.reviewed_at is not None:
            raise HTTPException(409, "One of those results was already decided. Refresh and try again.")
    try:
        for task in tasks:
            hc.review_task(db, task=task, problem_categories=payload.problem_categories, user=user)
    except ValueError as exc:
        db.rollback()
        raise HTTPException(400, str(exc)) from None
    record_audit(
        db, user_id=user.id, action=audit_actions.REVIEWED,
        module="HealthCheck", entity_type="HcTask", entity_id=None,
        new_value={"task_ids": [t.id for t in tasks], "problem_categories": payload.problem_categories},
    )
    db.commit()
    return {"status": "ok", "reviewed": len(tasks)}


@router.post("/results/confirm/{batch_id}/undo")
def undo_confirm_ready(
    batch_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.HC_RESULTS, "edit")),
):
    """Put a confirmed batch back in HC Review: same user, within two
    minutes, and none of its sites sent for a drive test since."""
    try:
        undo.undo_hc_confirm(db, user, batch_id, lambda tid: _load_task(db, user, tid))
    except LookupError as exc:
        raise HTTPException(404, str(exc)) from None
    except undo.UndoRefused as exc:
        db.rollback()
        raise HTTPException(409, str(exc)) from None
    db.commit()
    return {"status": "ok"}


# ---------------- Category owners: the fix queue ----------------
@router.get("/my/fixes", response_model=list[HcRemediationRow])
def my_fix_queue(
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.FIX_QUEUE, "view")),
):
    """Every site this person's team has to fix."""
    return hc_fixes.team_queue(db, user)


@router.get("/my/fixes/home", response_model=HcFixHome)
def my_fixes_home(
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.FIX_QUEUE, "view")),
):
    """The team's totals and its ten oldest sites, for their Home."""
    oldest = sorted(hc_fixes.team_queue(db, user), key=lambda r: (r["opened_at"], r["id"]))
    return {"totals": hc_fixes.team_totals(db, user), "sites": oldest[:10]}


@router.get("/my/fixes/history", response_model=list[HcTeamHistoryRow])
def my_fixes_history(
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.FIX_QUEUE, "view")),
):
    """Every site the team resolved or passed on, newest first."""
    return hc_fixes.team_history(db, user)


def _load_fix(db: Session, user: User, remediation_id: int, *, to_read: bool = False, lock: bool = False) -> HcRemediation:
    """A problem its team, the PM or the assignment owner works on. Reading also
    takes a team that passed it on. Locked while one of them answers, so the
    second of two people hears that it has moved."""
    stmt = select(HcRemediation).where(HcRemediation.id == remediation_id)
    fix = db.scalars(stmt.with_for_update().execution_options(populate_existing=True) if lock else stmt).one_or_none()
    if fix is None:
        raise HTTPException(404, "Fix not found")
    is_theirs = hc_fixes.worked_by(db, user, fix) if to_read else (
        user.role.is_category_owner and fix.owner_role_id == user.role_id)
    if is_theirs:
        return fix
    # An open page of a team whose site has moved since says what happened.
    if hc_fixes.worked_by(db, user, fix):
        raise HTTPException(409, "This site has left your queue. Refresh the page.")
    if not moves_problem_sites(user, db, "view" if to_read else "edit"):
        raise HTTPException(403, "This fix is not assigned to your team")
    user.assigns_everywhere = is_assignment_owner(user, db)
    if fix.work_item_id not in set(db.scalars(visible_work_item_ids(user, db).where(WorkItem.id == fix.work_item_id))):
        raise HTTPException(404, "Fix not found")
    return fix


@router.get("/fixes/{remediation_id}/journey", response_model=HcJourney)
def fix_journey(
    remediation_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Who had this site, person by person, with the date and the comment, and
    who has it now."""
    return hc_fixes.journey(db, _load_fix(db, user, remediation_id, to_read=True))


@router.post("/fixes/{remediation_id}/close")
def close_fix(
    remediation_id: int,
    payload: HcRemediationClose,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Resolved. From its team it waits for the PM or the assignment owner to
    confirm; from them it is final, and when it was the site's last open
    problem, the site goes back to the health check assignment."""
    rem = _load_fix(db, user, remediation_id, lock=True)
    try:
        move = hc_fixes.resolve(db, rem, payload.note, user)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None

    if move is not None:
        return {**_moved(db, user, rem, move), "returned_to_basket": False}
    returned = hc.returns_to_basket(rem.task)
    record_audit(
        db, user_id=user.id, action=audit_actions.UPDATED,
        module="HealthCheck", entity_type="HcRemediation",
        entity_id=rem.id,
        new_value={"status": rem.status, "returned_to_basket": returned},
    )
    db.commit()
    return {"status": "ok", "returned_to_basket": returned}


def _tell_about_move(db: Session, fix: HcRemediation, move: HcFixMove) -> None:
    site = fix.task.work_item.site.site_code if fix.task.work_item and fix.task.work_item.site else fix.work_item_id
    notice = {"type": "ProblemSiteMoved", "entity_type": "WorkItem", "entity_id": fix.work_item_id}
    if move.kind not in (HcFixMove.ASKED, HcFixMove.FIXED):
        if fix.owner_role is not None:
            notify_roles(db, role_names=[fix.owner_role.name], message=f"{site} was sent to your team: {fix.category.name}", **notice)
        return
    message = (f"{site} is fixed by {fix.category.name}: confirm it" if move.kind == HcFixMove.FIXED
               else f"{site} waits for you: no team could be named ({move.comment})")
    notify_roles(db, role_names=[PM], message=message, **notice)
    owner = assignment_owner.owner(db)
    if owner is not None and owner.active:
        notify(db, user_id=owner.id, message=message, **notice)


def _moved(db: Session, user: User, fix: HcRemediation, move: HcFixMove) -> dict:
    to = None if move.kind in (HcFixMove.ASKED, HcFixMove.FIXED) else fix.category.name
    record_audit(
        db, user_id=user.id, action=audit_actions.SUBMITTED,
        module="HealthCheck", entity_type="HcRemediation",
        entity_id=fix.id, new_value={"moved": move.kind, "moved_to": to, "comment": move.comment},
    )
    _tell_about_move(db, fix, move)
    db.commit()
    return {"status": "ok", "to": to}


@router.post("/fixes/{remediation_id}/pass")
def pass_fix(
    remediation_id: int,
    payload: HcFixPass,
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.FIX_QUEUE, "edit")),
):
    """"Not my area": straight to the team they choose, or to the PM and the
    assignment owner for "Other" (UEP-130)."""
    fix = _load_fix(db, user, remediation_id, lock=True)
    try:
        move = hc_fixes.pass_on(db, fix, payload.to_category, payload.reason, user)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None
    return _moved(db, user, fix, move)


@router.post("/fixes/{remediation_id}/send")
def send_fix(
    remediation_id: int,
    payload: HcFixSend,
    db: Session = Depends(get_db),
    user: User = Depends(require_problem_sites("edit")),
):
    """The PM or the assignment owner sends a problem to any team."""
    fix = _load_fix(db, user, remediation_id, lock=True)
    try:
        move = hc_fixes.send(db, fix, payload.to_category, payload.comment, user)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None
    return _moved(db, user, fix, move)


# ---------------- The file of a whole site ----------------
@router.put("/tasks/{task_id}/file", response_model=HcSiteFile)
def put_site_file(
    task_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.FIELD_RESULTS, "edit")),
):
    """One file for the whole site, if the contractor wants to add one. It can
    be added or replaced until the result is reviewed (UEP-130)."""
    task = _own_task_for_file(db, user, task_id)
    name = evidence_store.safe_filename(file.filename or "")
    try:
        if name.rsplit(".", 1)[-1].lower() not in SITE_FILE_TYPES:
            raise evidence_store.EvidenceError("Add a PDF, ZIP, JPG or Excel file.")
        stored = evidence_store.store(db, name, evidence_store.read_capped(file.file))
    except evidence_store.EvidenceError as exc:
        raise HTTPException(400, str(exc)) from None
    task.file_sha256, task.file_path = stored["sha256"], stored["stored_path"]
    task.file_name, task.file_size = name, stored["size_bytes"]
    record_audit(db, user_id=user.id, action=audit_actions.SUBMITTED, module="HealthCheck",
                 entity_type="HcTask", entity_id=task.id, new_value={"file": name})
    db.commit()
    return task.file


@router.delete("/tasks/{task_id}/file", status_code=204)
def remove_site_file(
    task_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.FIELD_RESULTS, "edit")),
):
    task = _own_task_for_file(db, user, task_id)
    task.file_sha256 = task.file_path = task.file_name = task.file_size = None
    db.commit()


def _own_task_for_file(db: Session, user: User, task_id: int) -> HcTask:
    _check_own_tab(user)
    task = _load_task(db, user, task_id)
    if task.reviewed_at is not None:
        raise HTTPException(409, "This result is already reviewed, so its file can't be changed.")
    return task


@router.get("/tasks/{task_id}/file")
def get_site_file(
    task_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """The contractor, the people who review, and the team that has or had the
    site. A team sees a task through its fix, not through a province."""
    task = db.get(HcTask, task_id)
    if task is None or task.file_sha256 is None:
        raise HTTPException(404, "This site has no file")
    if not any(hc_fixes.worked_by(db, user, fix) for fix in task.remediations):
        user.assigns_everywhere = is_assignment_owner(user, db)
        _load_task(db, user, task_id)
    try:
        content = evidence_store.read(db, task.file_path)
    except evidence_store.FileMissing:
        raise HTTPException(404, "The file is not in UEP any more") from None
    return Response(content=content, media_type=evidence_store.media_type_for(task.file_path), headers={
        "Content-Disposition": f"attachment; filename*=UTF-8''{quote(task.file_name or 'file')}",
        "X-Content-Type-Options": "nosniff"})


@router.get("/sites/history", response_model=SiteHistoryPage)
def site_history_list(
    q: str | None = Query(None, max_length=100),
    rejected: bool = False,
    sort: str = Query("changed", pattern=f"^({'|'.join(site_list.SORTS)})$"),
    dir: str = Query("desc", pattern="^(asc|desc)$"),
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    user: User = Depends(require_any((F.DT_HISTORY, F.MY_HEALTH_CHECK, F.MY_DRIVE_TESTS, F.MY_SUBMISSIONS))),
):
    """UEP-83: every site in the caller's scope with its rejections, where it
    is now and its last change. Same scope as one site's history below."""
    return site_list.site_list(db, user, q=q, rejected=rejected, sort=sort,
                               descending=dir == "desc", limit=limit, offset=offset)


def _assert_site_in_scope(db: Session, user: User, work_item_id: int) -> None:
    """Same answer for absent and out-of-scope, as everywhere else here. The
    assignment owner opens any site they may assign (UEP-114)."""
    user.assigns_everywhere = is_assignment_owner(user, db)
    if work_item_id not in set(db.execute(visible_work_item_ids(user, db)).scalars()):
        raise HTTPException(404, "Site not found")


@router.get("/sites/{work_item_id}/card", response_model=SiteCardOut)
def site_card(
    work_item_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """UEP-83: the site beside its history: where it is now, its villages."""
    _assert_site_in_scope(db, user, work_item_id)
    card = site_list.site_card(db, work_item_id)
    if card is None:
        raise HTTPException(404, "Site not found")
    return card


@router.get("/sites/{work_item_id}/history", response_model=list[HcHistoryEvent])
def site_history(
    work_item_id: int,
    start: bool = False,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """The full health-check timeline for one site, within the caller's scope.

    This used to be visible to every user, and said so. That reads as a
    decision rather than an oversight, which is why it survived the access
    control pass -- but the timeline names the subcontractor, the round count
    and the problem categories for a site, so "visible to everyone" means a
    contractor can read how a competitor is performing on work that is not
    theirs, on any site in the country, by walking the ids.

    Scoped like everything else now. Nobody who could legitimately see the site
    loses anything.
    """
    _assert_site_in_scope(db, user, work_item_id)
    return hc.site_history(db, work_item_id, with_start=start,
                           for_contractor=user.role.name == CONTRACTOR)


@router.get("/assignments/{assignment_id}/template")
def download_template(
    assignment_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_any(_BATCH_TABS)),
):
    """Download a pre-filled Excel template for bulk result entry."""
    assignment = _load_assignment(db, user, assignment_id)
    content = build_template(assignment)
    filename = f"{assignment.code}_healthcheck.xlsx"
    return Response(
        content=content,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/assignments/{assignment_id}/upload")
def upload_template(
    assignment_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.FIELD_RESULTS, "edit")),
):
    """Apply a filled bulk template: computes every site's Ready/NotReady."""
    _check_own_tab(user)
    assignment = _load_assignment(db, user, assignment_id)
    if not file.filename.lower().endswith((".xlsx", ".xls")):
        raise HTTPException(400, "Only Excel files are accepted")

    try:
        content = evidence_store.read_capped(file.file)
    except evidence_store.EvidenceError as exc:
        raise HTTPException(400, str(exc)) from None
    try:
        parsed = parse_template(content, assignment)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None

    applied = 0
    task_by_wi = {t.work_item_id: t for t in assignment.tasks}
    for entry in parsed:
        task = task_by_wi.get(entry["work_item_id"])
        # Submitted results are locked (UEP-14 §3.4): a re-upload skips them.
        if task is None or task.overall_result is not None:
            continue
        hc.submit_task_result(
            db, task=task, technology_results=entry["technology_results"]
        )
        applied += 1

    record_audit(
        db, user_id=user.id, action=audit_actions.UPDATED,
        module="HealthCheck", entity_type="HcAssignment",
        entity_id=assignment.id, new_value={"bulk_applied": applied},
    )
    db.commit()
    return {"status": "ok", "sites_applied": applied}


@router.get("/assignments/{assignment_id}/export", dependencies=[EXPORTER])
def export_assignment_feedback(
    assignment_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_any((F.HC_RESULTS, F.DT_HISTORY), "view")),
):
    """Download one assignment's feedback (summary + per-site detail) as Excel.

    Lets a PM pick any single assignment from HC History and pull its full
    feedback into a spreadsheet.
    """
    assignment = _load_assignment(db, user, assignment_id)

    contractor = db.get(Contractor, assignment.contractor_id)
    stats = hc.build_assignment_stats(assignment)
    content = build_assignment_feedback_export(
        assignment,
        contractor_name=contractor.name if contractor else None,
        stats=stats,
    )
    filename = f"{assignment.code}_feedback.xlsx"
    return Response(
        content=content,
        media_type=_XLSX_MEDIA_TYPE,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# ---------------- Health check · Checks (UEP-14 §3.4) ----------------
@router.get("/batches")
def hc_batches(
    status: str | None = None,
    contractor_id: int | None = None,
    q: str | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.HC_RESULTS, "view")),
):
    """Assignment batches with their result counts, and each filter's count."""
    if status and status not in dt_workflow.BATCH_STATUSES:
        raise HTTPException(400, f"status must be one of {', '.join(dt_workflow.BATCH_STATUSES)}")
    return dt_workflow.batches(db, user, status=status, contractor_id=contractor_id, q=q)


@router.get("/batches/{assignment_id}")
def hc_batch_detail(
    assignment_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.HC_RESULTS, "view")),
):
    """One batch's sites, villages, results and decisions."""
    return dt_workflow.batch_detail(db, user, _load_assignment(db, user, assignment_id))


@router.post("/tasks/{task_id}/reassign")
def reassign_hc_task(
    task_id: int,
    payload: ReassignRequest,
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.REASSIGN_WORK, "edit")),
):
    """Move a site still pending in its batch to another contractor."""
    task = _load_task(db, user, task_id)
    reason = payload.reason.strip()
    if not reason:
        raise HTTPException(422, "A reason is required.")
    if db.get(Contractor, payload.contractor_id) is None:
        raise HTTPException(404, "Contractor not found")
    old = task.assignment.contractor_id
    try:
        target = dt_workflow.reassign_hc_task(db, task, payload.contractor_id, user)
    except ValueError as exc:
        raise HTTPException(409, str(exc)) from None
    record_audit(
        db, user_id=user.id, action=audit_actions.ASSIGNED,
        module="HealthCheck", entity_type="HcTask", entity_id=task.id,
        old_value={"contractor_id": old},
        new_value={"contractor_id": payload.contractor_id, "batch": target.code, "reason": reason, "reassigned": True},
    )
    db.commit()
    return {"status": "ok", "batch": target.code}
