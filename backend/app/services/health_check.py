"""Health Check workflow service (Phase A).

Encapsulates: the HC basket (on-air sites needing a health check), creating
assignments, submitting per-technology results, and the auto-computation of
each site's overall Ready / NotReady outcome.

Site readiness is derived, never entered manually: a site is Ready only when
every requested technology is marked Normal; otherwise NotReady, and the
problem category is taken from the first failing technology.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy import ColumnElement, Select, and_, exists, false, func, or_, select
from sqlalchemy.orm import Session, aliased, lazyload, selectinload

from app.core.deps import CONTRACTOR
from app.core.jalali import parse_shamsi, start_of_day
from app.models.health_check import (
    HcAssignment,
    HcRemediation,
    HcTask,
    HcTaskTechnology,
)
from app.models.reference import ProblemCategory, User
from app.models.workitem import Assignment, DriveTest, Site, Village, WorkItem
from app.services import cpm_columns as C
from app.services.tech_parser import parse_technologies
from app.services.action_queues.sla import category_sla_days
from app.services.submissions.history import submission_events
from app.services.visibility import apply_work_item_scope, visible_work_item_ids
from app.services.workflow import refresh_stage


class ScopeError(ValueError):
    """A request naming records the caller may not reach.

    Carried as an exception rather than a filtered-down list because these are
    all-or-nothing operations: quietly dropping the sites a caller may not
    touch would create an assignment that silently differs from the one they
    asked for.
    """


class ResultLocked(ValueError):
    """A second submission for a task whose result is already in."""


class AlreadyInHealthCheck(ValueError):
    """One or more sites already sit inside a health check that is still open.

    Separate from :class:`ScopeError` because it means something different to
    the person on the other end: not "you may not touch this", but "somebody
    already did". The screen answers it by refreshing.
    """


class NotAssignable(AlreadyInHealthCheck):
    """One or more sites are past the point a health check can be raised for
    them (UEP-24 F1): in a check, in drive test, or with fixes still open.

    A subclass of :class:`AlreadyInHealthCheck` so every caller that answers
    that one with a 409 answers this one the same way.
    """


# --------------------------------------------------------------------------
# Scope
#
# Health check has its own contractor rule, which is why these cannot simply
# call ``apply_work_item_scope`` and stop. A subcontractor doing health checks
# is reached through ``hc_assignments.contractor_id``; the work-item scope
# knows about drive-test assignments, which are a different relationship
# entirely. A contractor with an HC assignment usually has no drive-test
# assignment for the same site, so work-item scope alone would hide their own
# work from them — and, far worse, was never applied at all, which let any
# contractor reach every task in the country by its id.
#
# Staff (Admin/PM/Coordinator/…) are scoped by province, the same as
# everywhere else, through the sites their tasks point at.
# --------------------------------------------------------------------------
def visible_assignments(db: Session, user: User) -> Select:
    """An ``HcAssignment`` select restricted to what this user may reach."""
    stmt = select(HcAssignment)
    if user.role.name == CONTRACTOR:
        if user.contractor_id is None:
            # A contractor account with no company attached has no assignments
            # of its own, and must not fall through to seeing everyone else's.
            return stmt.where(false())
        return stmt.where(HcAssignment.contractor_id == user.contractor_id)
    return stmt.where(HcAssignment.id.in_(_assignment_ids_in_scope(user, db)))


def visible_tasks(db: Session, user: User) -> Select:
    """An ``HcTask`` select restricted to what this user may reach."""
    stmt = select(HcTask)
    if user.role.name == CONTRACTOR:
        if user.contractor_id is None:
            return stmt.where(false())
        return stmt.where(
            HcTask.hc_assignment_id.in_(
                select(HcAssignment.id).where(
                    HcAssignment.contractor_id == user.contractor_id
                )
            )
        )
    return stmt.where(HcTask.work_item_id.in_(visible_work_item_ids(user, db)))


def _assignment_ids_in_scope(user: User, db: Session) -> Select:
    """Assignments holding at least one site this user may see.

    An assignment spanning two provinces is reachable by a coordinator granted
    either of them. That is deliberate: the assignment is the unit people work
    with, and hiding it entirely because one of its sites is out of scope would
    make the visible half unreachable. The per-task queries above still cut the
    rows themselves to what the user may see.
    """
    return (
        select(HcTask.hc_assignment_id)
        .where(HcTask.work_item_id.in_(visible_work_item_ids(user, db)))
        .distinct()
    )


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _as_aware(dt: datetime | None) -> datetime | None:
    """Coerce a possibly-naive datetime to UTC-aware.

    Postgres stores our timestamps tz-aware, but a naive value can slip in via
    SQLite (tests) or older rows. Normalising here keeps date subtraction from
    raising on a naive/aware mismatch.
    """
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def _days_since(dt: datetime | None) -> int | None:
    dt = _as_aware(dt)
    return max((_now() - dt).days, 0) if dt else None


def build_assignment_stats(assignment: HcAssignment) -> dict:
    """Aggregate feedback metrics for one assignment (used by history + export).

    Returns per-assignment counts plus timing:
      * sites_assigned / sites_ready / sites_not_ready / sites_pending
      * assigned_at            — when the assignment was created
      * feedback_received_at   — when the LAST site's result arrived; only set
        once every site has feedback (i.e. the assignment is fully complete),
        otherwise None (feedback still outstanding)
      * aging_days             — assignment date → feedback date, in whole days;
        while feedback is still outstanding this counts up to "now" instead and
        ``aging_ongoing`` is True
    """
    tasks = list(assignment.tasks)
    sites_assigned = len(tasks)
    sites_ready = sum(1 for t in tasks if t.overall_result == "Ready")
    sites_not_ready = sum(1 for t in tasks if t.overall_result == "NotReady")
    completed_dates = [
        _as_aware(t.completed_at) for t in tasks if t.completed_at is not None
    ]
    sites_pending = sites_assigned - len(completed_dates)

    assigned_at = _as_aware(assignment.assigned_at)
    # Feedback is "received" only when every site has reported back.
    feedback_received_at = (
        max(completed_dates)
        if completed_dates and len(completed_dates) == sites_assigned
        else None
    )

    aging_days: int | None = None
    aging_ongoing = False
    if assigned_at is not None:
        end = feedback_received_at or _now()
        aging_ongoing = feedback_received_at is None
        aging_days = max((end - assigned_at).days, 0)

    return {
        "sites_assigned": sites_assigned,
        "sites_ready": sites_ready,
        "sites_not_ready": sites_not_ready,
        "sites_pending": sites_pending,
        "assigned_at": assigned_at,
        "feedback_received_at": feedback_received_at,
        "aging_days": aging_days,
        "aging_ongoing": aging_ongoing,
    }


def generate_assignment_code(db: Session) -> str:
    """Produce a friendly sequential code like HC-2026-0001.

    Derived from the highest number already issued *this year*, not from the
    row count. Counting rows was wrong twice: deleting any assignment made the
    count go back down and reissue a code that already existed, against a
    unique column -- a 500 that would appear years later under conditions
    nobody tests for -- and the counter never restarted, so 2027 continued from
    2026's number despite the year being right there in the format.

    Still a read-then-write, so two simultaneous creations can collide. The
    unique constraint is what actually guarantees correctness; the caller
    retries. That is the right division of labour -- the database is the only
    thing that can promise uniqueness.
    """
    year = _now().year
    prefix = f"HC-{year}-"
    highest = db.execute(
        select(func.max(HcAssignment.code)).where(
            HcAssignment.code.like(f"{prefix}%")
        )
    ).scalar()
    next_number = 1
    if highest:
        try:
            next_number = int(highest.rsplit("-", 1)[1]) + 1
        except (IndexError, ValueError):
            # A hand-edited code that does not parse must not stop the platform
            # issuing new ones; fall back to counting this year's rows.
            next_number = (
                db.query(HcAssignment)
                .filter(HcAssignment.code.like(f"{prefix}%"))
                .count()
                + 1
            )
    return f"{prefix}{next_number:04d}"


def work_item_ids_in_open_hc(db: Session) -> set[int]:
    """IDs of work items that already have a not-yet-completed HC task.

    Used to keep the basket clean — a site being health-checked shouldn't
    reappear in the 'needs assignment' basket.
    """
    rows = (
        db.query(HcTask.work_item_id)
        .filter(HcTask.completed_at.is_(None))
        .all()
    )
    return {r[0] for r in rows}


def completed_hc_work_item_ids(db: Session) -> set[int]:
    """IDs of work items with a completed HC task (Ready or NotReady)."""
    rows = db.query(HcTask.work_item_id).filter(HcTask.completed_at.isnot(None)).all()
    return {r[0] for r in rows}


def latest_completed_task(db: Session, work_item_id: int) -> HcTask | None:
    """The most recent completed health check for one site, or None.

    "Most recent" is by completion time, not by id: a bulk template upload
    writes several tasks in one transaction, and ordering those by id would
    pick whichever row the database happened to insert last rather than the
    check that actually finished last.
    """
    tasks = (
        db.query(HcTask)
        .filter(
            HcTask.work_item_id == work_item_id,
            HcTask.completed_at.isnot(None),
        )
        .all()
    )
    if not tasks:
        return None
    return max(tasks, key=lambda t: _as_aware(t.completed_at))


class NotReadyForDriveTest(ValueError):
    """A site was sent for official drive test before it passed a health check.

    Carried as a named exception so the API can answer 400 with the reason,
    and so the rule reads the same from every caller. The check lives here
    rather than in the endpoints because there are two of them (single and
    bulk) and a third would otherwise be written without it -- which is how
    the rule came to be enforced only by which checkbox the interface drew.
    """


def assert_ready_for_dt(db: Session, work_item_id: int, *, site_label: str) -> None:
    """Refuse an official drive-test assignment unless the site passed HC.

    Two conditions, both required:

    * the latest completed health check says ``Ready`` -- every requested
      technology reported Normal, and
    * a PM or Coordinator has reviewed it.

    The review half matters as much as the result. A contractor's ``Ready``
    is a measurement; the review is the business decision that the site may
    proceed, and the lifecycle puts that decision before the drive test.
    Without it a site could reach an official drive test with nobody having
    agreed it should.
    """
    task = latest_completed_task(db, work_item_id)
    if task is None:
        raise NotReadyForDriveTest(
            f"{site_label} has no completed health check yet."
        )
    if task.overall_result != "Ready":
        raise NotReadyForDriveTest(
            f"{site_label} did not pass its last health check "
            f"(round {task.round_no}). It must be remediated and re-checked "
            "before an official drive test."
        )
    if task.reviewed_at is None:
        raise NotReadyForDriveTest(
            f"{site_label} passed its health check but has not been confirmed "
            "yet. Confirm it in HC Review first."
        )


#: A task without the rest of its batch: ``HcAssignment.tasks`` loads itself,
#: and through it every site of every batch these tasks ever belonged to.
_TASK_ALONE = (
    lazyload(HcTask.technologies),
    selectinload(HcTask.assignment).lazyload(HcAssignment.tasks),
)


def latest_completed_tasks(db: Session, work_item_ids=None) -> dict[int, HcTask]:
    """The most recent completed HC task per work item, or of these only."""
    later = aliased(HcTask)
    tasks = (
        db.query(HcTask)
        .options(*_TASK_ALONE)
        .filter(
            HcTask.completed_at.isnot(None),
            ~exists().where(
                later.work_item_id == HcTask.work_item_id, later.completed_at > HcTask.completed_at
            ).correlate(HcTask),
        )
        .order_by(HcTask.completed_at.asc(), HcTask.id.asc())
    )
    if work_item_ids is not None:
        tasks = tasks.filter(HcTask.work_item_id.in_(work_item_ids))
    # Two finished in the same instant: the later one written wins.
    return {t.work_item_id: t for t in tasks}


def _returning_summary(task: HcTask) -> str | None:
    """Short "why is this site back" line for a re-checked site."""
    names = [
        r.category.name
        for r in task.remediations
        if r.closed_at is not None and r.category is not None
    ]
    if not names:
        return None
    if len(names) == 1:
        return f"{names[0]} fixed"
    return f"{len(names)} fixes closed"


def _pool_waiting_since(wi: WorkItem, task: HcTask | None) -> datetime | None:
    """When this basket site became eligible for the round it is in now.

    A returning site (round 2+, ``task`` present) waits from the moment its
    last fix closed -- ``HcRemediation.closed_at``, already recorded by the
    fix loop. A round-1 site (``task`` is None -- never health-checked) waits
    from when it went on-air, which the work item carries nowhere as a real
    date: ``launch_date_gregorian`` is defined but never populated by the CPM
    import, so the only candidate is ``launch_date_shamsi``, the raw text CPM
    column 22 actually writes on every import.

    That text is hand-entered and not always present or well-formed, so a
    blank or unparseable value produces no waiting_since at all -- never a
    substitute like ``created_at`` or the import date, which would silently
    misreport how long the site has actually been on-air.
    """
    if task is not None:
        closed = [
            _as_aware(r.closed_at) for r in task.remediations if r.closed_at is not None
        ]
        return max(closed) if closed else None

    if not wi.launch_date_shamsi:
        return None
    try:
        launch = parse_shamsi(wi.launch_date_shamsi)
    except ValueError:
        return None
    if launch is None:
        return None
    return datetime(launch.year, launch.month, launch.day, tzinfo=timezone.utc)


def _in_play() -> ColumnElement[bool]:
    """Leaves out only the sites no health-check or drive-test queue can hold.

    Most of the country is finished work: a site whose drive test is Done, with
    nothing open on it. Loading those, on every Home and every badge, was the
    larger part of the wait, and grew every month. This is deliberately wider
    than the queues' own rules, which still decide: a Done site stays in as
    long as an assignment is unanswered, a check says Ready with nobody
    holding it, or CPM added a village after the assignment.
    """
    def there_is(model, *where):
        return exists().where(model.work_item_id == WorkItem.id, *where).correlate(WorkItem)

    active_dt = DriveTest.is_active.is_(True)
    return or_(
        WorkItem.dt_status.is_(None),
        WorkItem.dt_status != C.DT_STATUS_DONE,
        and_(
            there_is(Assignment, Assignment.is_active.is_(True)),
            or_(
                ~there_is(DriveTest, active_dt, DriveTest.status == "Approved"),
                there_is(DriveTest, active_dt, DriveTest.status != "Approved"),
            ),
        ),
        and_(
            there_is(HcTask, HcTask.overall_result == "Ready", HcTask.reviewed_at.isnot(None)),
            ~there_is(Assignment, Assignment.is_active.is_(True), Assignment.returned_at.is_(None)),
        ),
        exists().where(
            Assignment.work_item_id == WorkItem.id,
            Village.work_item_id == WorkItem.id,
            Village.deleted_at.is_(None),
            Village.first_seen_at > Assignment.assigned_at,
        ).correlate(WorkItem),
    )


#: What the health-check and drive-test queues read of each site.
QUEUE_GRAPH = (
    selectinload(WorkItem.site).selectinload(Site.province),
    selectinload(WorkItem.hc_tasks).options(*_TASK_ALONE),
    selectinload(WorkItem.assignments),
)


def in_play_ids(db: Session, work_item_ids: list[int]) -> set[int]:
    """Those of these sites that a queue could hold (:func:`_in_play`)."""
    return set(db.execute(select(WorkItem.id).where(WorkItem.id.in_(work_item_ids), _in_play())).scalars())


def scoped_work_items(db: Session, user) -> list[WorkItem]:
    """Every work item this user may see that a queue could hold
    (:func:`_in_play`), with the graph the queues need.

    Loaded once and passed around rather than re-queried per queue. The pool
    and the drive-test assignment queue both walk the same set, and the
    Action Center polls their counts on a timer for every signed-in staff
    user -- so re-reading it per queue turns one scan into several, on a table
    that grows with the whole country.
    """
    stmt = select(WorkItem).where(WorkItem.deleted_at.is_(None), _in_play())
    stmt = apply_work_item_scope(stmt, user, db)
    stmt = stmt.options(*QUEUE_GRAPH)
    return list(db.execute(stmt).scalars().all())


HC_STATE_NEW = "New"
HC_STATE_IN_PROGRESS = "In health check"
HC_STATE_AWAITING_TRIAGE = "Awaiting triage"
HC_STATE_FIXING = "Fix in progress"
HC_STATE_READY_FOR_RECHECK = "Ready for re-check"
HC_STATE_PASSED = "Health check passed"

#: The pool's "Ready to assign" filter: sites nobody has checked yet, and
#: sites whose fixes are all closed and are due a re-check. The HC Pool tab's
#: state filter (HcBasketTab.jsx, ``ready``) matches the same two.
HC_READY_TO_ASSIGN_STATES = frozenset({HC_STATE_NEW, HC_STATE_READY_FOR_RECHECK})

#: The states a pool site can be assigned a fresh health check from (UEP-24
#: F1): the same two. A site that passed, is awaiting triage or has a fix
#: still open is past the check, not before it -- and so is any site already
#: in drive test, whatever its last check said (:func:`hc_block_reasons`).
#: The basket flag, the ``pool_assignable`` count and ``create_assignment``
#: all apply this one rule.
HC_ASSIGNABLE_STATES = HC_READY_TO_ASSIGN_STATES

#: Why a site cannot get a health check now, as the 409 names it.
REASON_IN_CHECK = "already in an open health check"
REASON_IN_DT = "in drive test"
REASON_DT_DONE = "drive test done"
_STATE_REASON = {
    HC_STATE_IN_PROGRESS: REASON_IN_CHECK,
    HC_STATE_AWAITING_TRIAGE: "awaiting triage",
    HC_STATE_FIXING: "fix open",
    HC_STATE_PASSED: "health check passed",
}


def work_item_ids_in_drive_test(db: Session, work_item_ids=None) -> set[int]:
    """Sites with a drive test under way: an active DT assignment, or a drive
    test handed in and waiting for review."""
    assigned = select(Assignment.work_item_id).where(Assignment.is_active.is_(True))
    submitted = select(DriveTest.work_item_id).where(
        DriveTest.is_active.is_(True), DriveTest.status == "Submitted"
    )
    if work_item_ids is not None:
        assigned = assigned.where(Assignment.work_item_id.in_(work_item_ids))
        submitted = submitted.where(DriveTest.work_item_id.in_(work_item_ids))
    return set(db.execute(assigned).scalars()) | set(db.execute(submitted).scalars())


def _state_of(task: HcTask | None) -> str:
    """:func:`_hc_state` for a site in no open check, without the round."""
    if task is None:
        return HC_STATE_NEW
    if task.overall_result != "NotReady":
        return HC_STATE_PASSED
    if not task.remediations:
        return HC_STATE_AWAITING_TRIAGE
    if any(r.is_open for r in task.remediations):
        return HC_STATE_FIXING
    return HC_STATE_READY_FOR_RECHECK


def hc_block_reasons(db: Session, work_item_ids) -> dict[int, str]:
    """Each given site that cannot get a health check now, with the reason.

    A site is assignable only when it is New or waiting for a re-check, and
    not in drive test (UEP-24 F1). Sites missing from the answer are
    assignable.
    """
    ids = list(dict.fromkeys(work_item_ids))
    if not ids:
        return {}
    busy = set(
        db.execute(
            select(HcTask.work_item_id).where(
                HcTask.work_item_id.in_(ids), HcTask.completed_at.is_(None)
            )
        ).scalars()
    )
    in_dt = work_item_ids_in_drive_test(db, ids)
    done = {
        wi_id
        for wi_id, status in db.execute(
            select(WorkItem.id, WorkItem.dt_status).where(WorkItem.id.in_(ids))
        )
        if C.normalize_dt_status(status) in C.DT_STATUS_EXCLUDED_FROM_HC
    }
    latest: dict[int, HcTask] = {}
    for task in db.execute(
        select(HcTask)
        .where(HcTask.work_item_id.in_(ids), HcTask.completed_at.isnot(None))
        .order_by(HcTask.completed_at.asc(), HcTask.id.asc())
        .options(selectinload(HcTask.remediations))
    ).scalars():
        latest[task.work_item_id] = task  # ascending: the last one wins, as in latest_completed_tasks

    reasons: dict[int, str] = {}
    for wi_id in ids:
        if wi_id in busy:
            reasons[wi_id] = REASON_IN_CHECK
        elif wi_id in in_dt:
            reasons[wi_id] = REASON_IN_DT
        elif wi_id in done:
            reasons[wi_id] = REASON_DT_DONE
        else:
            state = _state_of(latest.get(wi_id))
            if state not in HC_ASSIGNABLE_STATES:
                reasons[wi_id] = _STATE_REASON[state]
    return reasons


def _hc_state(wi: WorkItem, task: HcTask | None, busy: set[int]) -> tuple[str, int, str | None]:
    """Where this on-air site currently stands in the health-check loop.

    Returns ``(state, round_no, returning_reason)``. ``round_no`` is the round
    the site is in *now* while a check is open or its result is still being
    worked, and the round it would be assigned next once that round is
    finished -- which is what the screen has always shown for a returning
    site.
    """
    if wi.id in busy:
        # Mid-round: the open task carries the round, not the last completed
        # one, so a site on its second check reads "2" rather than "1".
        open_round = max(
            (t.round_no for t in wi.hc_tasks if t.completed_at is None),
            default=(task.round_no + 1 if task is not None else 1),
        )
        return HC_STATE_IN_PROGRESS, open_round, None
    if task is None:
        return HC_STATE_NEW, 1, None
    if task.overall_result != "NotReady":
        return HC_STATE_PASSED, task.round_no, None
    if not task.remediations:
        return HC_STATE_AWAITING_TRIAGE, task.round_no, None
    if any(r.is_open for r in task.remediations):
        return HC_STATE_FIXING, task.round_no, None
    return HC_STATE_READY_FOR_RECHECK, task.round_no + 1, _returning_summary(task)


def get_basket(db: Session, user, work_items: list[WorkItem] | None = None) -> list[dict]:
    """Every on-air site whose drive test is not Done, scoped to the user.

    That sentence is the whole definition, and the pool quantity is the
    length of this list. It used to be narrower in four further ways, each
    defensible on its own and none of them visible in the number: sites whose
    CPM drive-test status read ``Ongoing`` were dropped, and so were sites
    inside an open check, sites whose failed check a PM had not triaged yet,
    and sites with a fix still open. A Coordinator reading "112 in the pool"
    was being told how many sites they could assign *this minute*, not how
    many on-air sites still owe a health check -- and the second is the
    figure the programme is actually managed against.

    So every one of those sites is now in the list, and the state it is in
    travels on the row (``hc_state``) instead of deciding whether the row
    exists. ``assignable`` says whether a fresh check can be raised for it
    right now: only a New site or one waiting for a re-check, never one in
    drive test -- the rule ``create_assignment`` enforces (UEP-24 F1).
    """
    if work_items is None:
        work_items = scoped_work_items(db, user)

    # A finished drive test is the one outcome that ends a site's need for a
    # health check. Ongoing, Problematic and blank all stay.
    work_items = [
        wi for wi in work_items
        if C.normalize_stage(wi.last_stage) in C.ONAIR_STAGES
        and C.normalize_dt_status(wi.dt_status) not in C.DT_STATUS_EXCLUDED_FROM_HC
    ]
    busy = work_item_ids_in_open_hc(db)
    latest = latest_completed_tasks(db, [wi.id for wi in work_items])
    in_dt = work_item_ids_in_drive_test(db)

    basket = []
    for wi in work_items:
        task = latest.get(wi.id)
        state, round_no, returning = _hc_state(wi, task, busy)

        waiting_since = _pool_waiting_since(wi, task)
        basket.append(
            {
                "work_item_id": wi.id,
                "site_code": wi.site.site_code if wi.site else None,
                "site_type": wi.site_type,
                "province": wi.site.province.name if wi.site and wi.site.province else None,
                "requested_technologies": parse_technologies(wi.requested_technology),
                "round_no": round_no,
                "returning_reason": returning,
                "hc_state": state,
                "assignable": state in HC_ASSIGNABLE_STATES and wi.id not in in_dt,
                "dt_status": C.normalize_dt_status(wi.dt_status),
                "waiting_since": waiting_since,
                "days_waiting": _days_since(waiting_since),
                # A re-check goes back to whoever checked it last (UEP-14 §3.3).
                "previous_contractor_id": (
                    task.assignment.contractor_id if task is not None and task.assignment else None
                ),
                "previous_contractor": (
                    task.assignment.contractor.name
                    if task is not None and task.assignment and task.assignment.contractor
                    else None
                ),
            }
        )
    # Oldest first, same as every other queue. A site with no known
    # waiting_since (see _pool_waiting_since) sorts last rather than being
    # guessed into first place.
    basket.sort(key=lambda b: (b["days_waiting"] is None, -(b["days_waiting"] or 0)))
    return basket


def create_assignment(
    db: Session, *, contractor_id: int, work_item_ids: list[int], user
) -> HcAssignment:
    """Create an HC assignment containing one task per given site.

    Every site is checked against the caller's scope first. Without this a
    coordinator granted one province could assign health checks for sites
    anywhere in the country simply by putting their ids in the list — and the
    resulting tasks would then be real work for a real subcontractor.

    The sites are held first, as a drive-test assignment holds them, so of two
    people assigning one site at the same moment the second is told.
    """
    from app.services.dt_workflow import lock_sites

    work_item_ids = list(dict.fromkeys(work_item_ids))
    lock_sites(db, work_item_ids)
    reachable = set(
        db.execute(
            select(WorkItem.id).where(
                WorkItem.id.in_(work_item_ids),
                WorkItem.id.in_(visible_work_item_ids(user, db)),
            )
        ).scalars()
    )
    if set(work_item_ids) - reachable:
        # Deliberately does not say which ids failed, or whether they exist:
        # the response must not become a way to probe for site ids.
        raise ScopeError("One or more of those sites could not be found")

    # UEP-24 F1: only a New site, or one whose fixes are all closed and is
    # waiting for a re-check, may be given a health check -- never one in a
    # check already, in drive test, or with a fix open. Two coordinators on
    # stale pool pages, or a retried request, land here too. The whole
    # request is refused, naming every site, so nothing is half-assigned.
    blocked = hc_block_reasons(db, work_item_ids)
    if blocked:
        codes = dict(
            db.execute(
                select(WorkItem.id, Site.site_code)
                .join(Site, WorkItem.site_id == Site.id)
                .where(WorkItem.id.in_(list(blocked)))
            ).all()
        )
        listed = ", ".join(
            f"{codes.get(wi_id) or wi_id} ({reason})" for wi_id, reason in blocked.items()
        )
        raise NotAssignable(f"These sites can't get a health check now: {listed}.")

    assignment = HcAssignment(
        code=generate_assignment_code(db),
        contractor_id=contractor_id,
        assigned_by=user.id,
        assigned_at=_now(),
        status="Open",
    )
    db.add(assignment)
    db.flush()

    # Stamp each task with its round: one more than however many completed
    # checks the site already has. Round 1 is a first-ever check.
    prior_counts = dict(
        db.query(HcTask.work_item_id, func.count(HcTask.id))
        .filter(
            HcTask.work_item_id.in_(work_item_ids),
            HcTask.completed_at.isnot(None),
        )
        .group_by(HcTask.work_item_id)
        .all()
    )

    tasks = []
    for wi_id in work_item_ids:
        task = HcTask(
            hc_assignment_id=assignment.id,
            work_item_id=wi_id,
            round_no=prior_counts.get(wi_id, 0) + 1,
        )
        db.add(task)
        tasks.append(task)

    db.flush()
    # Assignment is by site; the villages it covered are recorded (UEP-14 §4).
    from app.services.dt_workflow import record_hc_villages

    record_hc_villages(db, tasks)
    # The site is now being checked, and its stage has to say so. Without this
    # a site between assignment and submission kept whatever stage it carried
    # before -- the previous round's Problematic, or New -- so it appeared in a
    # queue where nothing could be done about it.
    _refresh_stages(db, work_item_ids)
    return assignment


def _refresh_stages(db: Session, work_item_ids: list[int]) -> None:
    """Recompute the derived stage for several sites at once."""
    items = (
        db.execute(
            select(WorkItem)
            .where(WorkItem.id.in_(work_item_ids))
            .options(
                selectinload(WorkItem.hc_tasks),
                selectinload(WorkItem.health_checks),
                selectinload(WorkItem.assignments),
                selectinload(WorkItem.drive_tests),
            )
        )
        .scalars()
        .all()
    )
    for wi in items:
        refresh_stage(wi)
    db.flush()


def submit_task_result(
    db: Session, *, task: HcTask, technology_results: list[dict]
) -> HcTask:
    """Apply the subcontractor's per-technology results and compute readiness.

    ``technology_results`` is a list of dicts:
        {technology, result ('Normal'|'NotNormal'), comment?}

    Business rules enforced:
      * a comment is required when result == 'NotNormal'
      * overall Ready only if every technology is Normal; any NotNormal ⇒
        NotReady
      * the subcontractor does NOT choose a problem category — that is done
        later by a Coordinator/PM during validation. Submitting (or
        re-submitting) a result therefore clears any prior category and
        resets the review state.
    """
    # Results are locked once submitted (UEP-14 §3.4): a wrong result is
    # corrected by the reviewer marking it problematic, never by an edit.
    if task.overall_result is not None:
        raise ResultLocked(
            "This result is already submitted. Ask the reviewer to mark it problematic."
        )
    task.technologies.clear()
    db.flush()

    any_not_normal = False

    for entry in technology_results:
        tech = entry["technology"]
        result = entry["result"]
        comment = entry.get("comment")

        if result == "NotNormal":
            any_not_normal = True

        task.technologies.append(
            HcTaskTechnology(
                technology=tech,
                result=result,
                # The contractor's suggested category (UEP-24 F13): kept so the
                # reviewer starts from it. The decision stays the reviewer's.
                reason_category=(
                    (entry.get("reason_category") or "").strip()[:120] or None
                    if result == "NotNormal" else None
                ),
                comment=comment if result == "NotNormal" else None,
            )
        )

    task.overall_result = "NotReady" if any_not_normal else "Ready"
    # Category & review are coordinator-owned; a fresh submission resets them,
    # including any fix that was routed off the superseded result. Fixes an
    # owner already closed are left alone — that work really happened.
    task.problem_category = None
    task.reviewed_by = None
    task.reviewed_at = None
    task.completed_at = _now()
    _clear_open_remediations(db, task)

    db.flush()
    # Bridge into the lifecycle: a completed HC advances the work item to
    # "Ready for Assignment" (or "Problematic"), which surfaces it in the
    # PM's assignment queue and Action Center. Assignment/DT states already
    # take precedence inside derive_stage, so this never regresses a site.
    if task.work_item is not None:
        refresh_stage(task.work_item)
    _maybe_complete_assignment(db, task.hc_assignment_id)
    return task


def review_task(
    db: Session, *, task: HcTask, problem_categories: list[str] | None, user
) -> HcTask:
    """Coordinator/PM triage of a completed HC task.

    * A **Ready** site needs no category (validation just acknowledges it).
    * A **Not Ready** site is tagged with one *or more* problem categories.
      Each one opens an :class:`HcRemediation` against the role that owns that
      category, with its own SLA clock. Owners then work in parallel and the
      site returns to the basket only once all of them are closed.

    Re-triaging a site that has not been worked yet is allowed: untouched
    fixes are replaced. A fix an owner has already closed is never withdrawn —
    that would erase completed work and its audit trail.

    Raises ``ValueError`` on invalid input so the API can return 400.
    """
    if task.completed_at is None or task.overall_result is None:
        raise ValueError("This site has no submitted result to validate yet.")

    names = [n.strip() for n in (problem_categories or []) if n and n.strip()]

    if task.overall_result != "NotReady" and names:
        # The reviewer overrules a Ready result: results are locked for the
        # contractor, so marking it problematic is how a wrong one is
        # corrected (UEP-14 §3.4). The submission stays in the audit log.
        task.overall_result = "NotReady"
    if task.overall_result != "NotReady":
        task.problem_category = None
        _clear_open_remediations(db, task)
    else:
        if not names:
            raise ValueError(
                "A Not-Ready site must be given at least one problem category."
            )
        categories = _resolve_categories(db, names)
        _sync_remediations(db, task=task, categories=categories)
        # Kept in sync as a readable summary for the screens and exports that
        # still show a single category (Work Items, Drive Test dashboard).
        task.problem_category = ", ".join(c.name for c in categories)

    task.reviewed_by = user.id
    task.reviewed_at = _now()
    db.flush()
    # Reviewing is what moves the site out of HC Review and into Ready for
    # Assignment or Problematic, so the stage has to be recomputed here too.
    if task.work_item is not None:
        refresh_stage(task.work_item)
        db.flush()
    return task


def _resolve_categories(db: Session, names: list[str]) -> list[ProblemCategory]:
    """Look up category rows by name, preserving the caller's order."""
    found = {
        c.name: c
        for c in db.query(ProblemCategory).filter(ProblemCategory.name.in_(names)).all()
    }
    missing = [n for n in names if n not in found]
    if missing:
        raise ValueError(f"Unknown problem category: {', '.join(missing)}")
    ordered, seen = [], set()
    for n in names:
        if n not in seen:
            seen.add(n)
            ordered.append(found[n])
    return ordered


def _clear_open_remediations(db: Session, task: HcTask) -> None:
    for rem in list(task.remediations):
        if rem.is_open:
            task.remediations.remove(rem)
            db.delete(rem)
    db.flush()


def _sync_remediations(
    db: Session, *, task: HcTask, categories: list[ProblemCategory]
) -> None:
    """Make the task's open fixes match the chosen categories exactly."""
    wanted = {c.id: c for c in categories}
    now = _now()

    for rem in list(task.remediations):
        if rem.is_open and rem.problem_category_id not in wanted:
            task.remediations.remove(rem)
            db.delete(rem)

    existing = {r.problem_category_id for r in task.remediations}
    for cat_id, cat in wanted.items():
        if cat_id in existing:
            continue
        sla = category_sla_days(cat)
        task.remediations.append(
            HcRemediation(
                work_item_id=task.work_item_id,
                problem_category_id=cat_id,
                owner_role_id=cat.owner_role_id,
                status=HcRemediation.STATUS_OPEN,
                opened_at=now,
                due_at=now + timedelta(days=sla),
            )
        )
    db.flush()


def close_remediation(
    db: Session, *, remediation: HcRemediation, note: str | None, user
) -> HcRemediation:
    """An owner marks their fix done. May put the site back in the basket.

    Closing the *last* open fix on a task is what returns the site for
    re-check — there is no separate PM step, because the next health check is
    itself the verification.
    """
    if remediation.closed_at is not None:
        raise ValueError("This fix is already closed.")

    remediation.status = HcRemediation.STATUS_FIXED
    remediation.closed_at = _now()
    # Frozen at close so a later SLA change never rewrites closed history.
    remediation.sla_days_applied = category_sla_days(remediation.category)
    due = _as_aware(remediation.due_at)
    remediation.on_time = due is None or remediation.closed_at <= due
    remediation.closed_by = user.id
    remediation.resolution_note = (note or "").strip() or None
    # A closed fix supersedes any pending "not my area" proposal on it.
    remediation.reroute_to_category_id = None
    db.flush()
    return remediation


def returns_to_basket(task: HcTask) -> bool:
    """True when every fix on a failed task is closed, so it can be re-checked.

    There is no flag to set and no queue to push to: the basket query asks
    this same question, so closing the last fix is what makes the site
    reappear. Kept as a named function so the API can report it back to the
    owner ("this went back for re-check") without duplicating the rule.
    """
    if task.overall_result != "NotReady" or not task.remediations:
        return False
    return all(r.closed_at is not None for r in task.remediations)


def propose_reroute(
    db: Session,
    *,
    remediation: HcRemediation,
    to_category_name: str,
    reason: str,
    user,
) -> HcRemediation:
    """Owner says a fix belongs to a different category; a PM decides.

    The owner keeps the fix (and its clock) until a PM approves, so a disputed
    site can never fall between two owners while the argument is settled.
    """
    if remediation.closed_at is not None:
        raise ValueError("This fix is already closed.")
    if not (reason and reason.strip()):
        raise ValueError("Say why this is not your area so a PM can decide.")

    target = _resolve_categories(db, [to_category_name])[0]
    if target.id == remediation.problem_category_id:
        raise ValueError("Pick a different category than the current one.")

    remediation.reroute_to_category_id = target.id
    remediation.reroute_reason = reason.strip()
    remediation.reroute_by = user.id
    remediation.reroute_at = _now()
    db.flush()
    return remediation


def decide_reroute(
    db: Session, *, remediation: HcRemediation, approve: bool, user
) -> HcRemediation:
    """PM approves or rejects a proposed re-route.

    On approval the fix moves to the new category and owner and its clock
    restarts, because the new owner has not had the site until now.
    """
    if remediation.reroute_to_category_id is None:
        raise ValueError("There is no re-route request on this fix.")

    if approve:
        target = db.get(ProblemCategory, remediation.reroute_to_category_id)
        if target is None:
            raise ValueError("The requested category no longer exists.")
        # Only one *open* fix per category on a task. A closed one is history
        # and does not stand in the way.
        clash = next(
            (
                r
                for r in remediation.task.remediations
                if r.id != remediation.id
                and r.problem_category_id == target.id
                and r.is_open
            ),
            None,
        )
        if clash is not None:
            raise ValueError(
                f"This site already has an open {target.name} fix. "
                "Close or reject that one first."
            )
        now = _now()
        remediation.problem_category_id = target.id
        remediation.owner_role_id = target.owner_role_id
        remediation.opened_at = now
        remediation.due_at = now + timedelta(days=category_sla_days(target))

    remediation.reroute_to_category_id = None
    remediation.reroute_reason = None
    remediation.reroute_by = None
    remediation.reroute_at = None
    db.flush()
    return remediation


def owner_queue(db: Session, user: User) -> list[dict]:
    """Every open fix routed to this user's role, worst-overdue first."""
    rows = (
        db.query(HcRemediation)
        .join(HcTask, HcRemediation.hc_task_id == HcTask.id)
        .filter(
            HcRemediation.owner_role_id == user.role_id,
            HcRemediation.closed_at.is_(None),
        )
        .options(
            selectinload(HcRemediation.task).selectinload(HcTask.technologies),
            selectinload(HcRemediation.task).selectinload(HcTask.remediations),
            selectinload(HcRemediation.category),
        )
        .all()
    )

    now = _now()
    out = []
    for rem in rows:
        task = rem.task
        wi = db.get(WorkItem, rem.work_item_id)
        site = wi.site if wi else None
        due = _as_aware(rem.due_at)
        days_open = max((now - _as_aware(rem.opened_at)).days, 0) if rem.opened_at else 0
        days_late = max((now - due).days, 0) if due else 0

        failed = [
            t for t in task.technologies if t.result == "NotNormal" and t.comment
        ]
        # Other owners still holding this same site — the owner needs to know
        # that finishing their part alone will not send it back for re-check.
        blocking = [
            r.category.name
            for r in task.remediations
            if r.id != rem.id and r.is_open and r.category is not None
        ]

        out.append(
            {
                "id": rem.id,
                "work_item_id": rem.work_item_id,
                "site_code": site.site_code if site else None,
                "province": site.province.name if site and site.province else None,
                "category": rem.category.name if rem.category else None,
                "round_no": task.round_no,
                "technologies": [t.technology for t in failed],
                "issue": failed[0].comment if failed else None,
                "days_open": days_open,
                "days_late": days_late,
                "opened_at": _as_aware(rem.opened_at),
                "due_at": due,
                "also_waiting_on": blocking,
                "reroute_pending": rem.reroute_to_category_id is not None,
            }
        )

    out.sort(key=lambda r: (-r["days_late"], -r["days_open"]))
    return out


def imported_actor(db: Session, record, actor: str | None) -> str | None:
    """The actor shown for a record: "Imported · batch #n · by {user}" when
    Admin > Data import wrote it (UEP-29), else the person as before."""
    batch_id = getattr(record, "import_batch_id", None)
    if not batch_id:
        return actor
    from app.models.data_import import ImportBatch

    batch = db.get(ImportBatch, batch_id)
    label = f"Imported · batch #{batch.number}" if batch else "Imported"
    return f"{label} · by {actor}" if actor else label


#: ``created_at`` (the fallback submission time) is cut to the second, so it can
#: read a moment earlier than the assignment it answers.
_CLOCK_SLACK = timedelta(seconds=1)


def site_history(
    db: Session, work_item_id: int, *, for_contractor: bool = False, with_start: bool = False
) -> list[dict]:
    """One flat timeline for a site: every round, owner and comment.

    Deliberately assembled from the records themselves rather than a separate
    event log, so the history cannot drift out of step with the data it
    describes.

    UEP-83: it goes on to the submission to ICT. ``for_contractor`` leaves out
    letter numbers and notes to ICT; ``with_start`` adds the day the site went
    on air.
    """
    tasks = (
        db.query(HcTask)
        .filter(HcTask.work_item_id == work_item_id)
        .order_by(HcTask.id.asc())
        .options(
            selectinload(HcTask.technologies),
            selectinload(HcTask.remediations).selectinload(HcRemediation.category),
            selectinload(HcTask.assignment),
        )
        .all()
    )

    users = {u.id: u.full_name for u in db.query(User).all()}
    events: list[dict] = []
    # Drive-test events hang off the round that cleared the site for them, so
    # the drawer groups them under it rather than opening a round of their own.
    last_round = max((t.round_no for t in tasks), default=1)

    for task in tasks:
        rnd = task.round_no
        assignment = task.assignment
        events.append(
            {
                "at": _as_aware(assignment.assigned_at) if assignment else None,
                "round_no": rnd,
                "kind": "assigned",
                "title": f"Assigned for health check — round {rnd}",
                "detail": assignment.code if assignment else None,
                "actor": imported_actor(db, assignment, users.get(assignment.assigned_by))
                if assignment else None,
                "subject": assignment.contractor.name
                if assignment and assignment.contractor else None,
            }
        )

        if task.completed_at is not None:
            failed = [t for t in task.technologies if t.result == "NotNormal"]
            ok = task.overall_result == "Ready"
            events.append(
                {
                    "at": _as_aware(task.completed_at),
                    "round_no": rnd,
                    "kind": "passed" if ok else "failed",
                    "title": "Health check passed"
                    if ok
                    else f"Health check failed — {', '.join(t.technology for t in failed)}",
                    "detail": None if ok else "; ".join(
                        f"{t.technology}: {t.comment}" for t in failed if t.comment
                    ),
                    "actor": assignment.contractor.name
                    if assignment and assignment.contractor
                    else None,
                    "subject": ", ".join(t.technology for t in failed) or None,
                }
            )

        if task.reviewed_at is not None:
            if task.remediations:
                names = ", ".join(
                    r.category.name
                    for r in task.remediations
                    if r.category is not None
                )
                events.append(
                    {
                        "at": _as_aware(task.reviewed_at),
                        "round_no": rnd,
                        "kind": "routed",
                        "title": f"Routed to {names}",
                        "subject": names,
                        "detail": None,
                        "actor": imported_actor(db, task, users.get(task.reviewed_by)),
                    }
                )
            elif task.overall_result == "Ready":
                # The moment a passing round becomes a business decision, and
                # the point the drive test may be assigned from. It was absent
                # from the timeline, so a site appeared to go from "health
                # check passed" straight to "assigned" with nobody deciding.
                events.append(
                    {
                        "at": _as_aware(task.reviewed_at),
                        "round_no": rnd,
                        "kind": "confirmed",
                        "title": "Confirmed ready for drive test",
                        "detail": None,
                        "actor": imported_actor(db, task, users.get(task.reviewed_by)),
                    }
                )

        for rem in task.remediations:
            if rem.reroute_at is None:
                continue
            target = (
                rem.reroute_to_category.name
                if rem.reroute_to_category is not None
                else "another team"
            )
            events.append(
                {
                    "at": _as_aware(rem.reroute_at),
                    "round_no": rnd,
                    "kind": "reroute",
                    "title": (
                        f"{rem.category.name if rem.category else 'A team'} "
                        f"says this belongs to {target}"
                    ),
                    "detail": rem.reroute_reason,
                    "subject": target,
                    "actor": users.get(rem.reroute_by),
                }
            )

        for rem in task.remediations:
            if rem.closed_at is None:
                continue
            due = _as_aware(rem.due_at)
            closed = _as_aware(rem.closed_at)
            late = max((closed - due).days, 0) if due else 0
            opened = _as_aware(rem.opened_at)
            held = max((closed - opened).days, 0) if opened else 0
            events.append(
                {
                    "at": closed,
                    "round_no": rnd,
                    "kind": "fixed",
                    "title": f"{rem.category.name if rem.category else 'Fix'} closed",
                    "detail": rem.resolution_note,
                    "subject": rem.category.name if rem.category else None,
                    "actor": users.get(rem.closed_by),
                    "aging": f"{held} days"
                    + (f" · {late} days late" if late else " · on time"),
                }
            )

    for event in events:
        event.update(phase="health_check", phase_round=event["round_no"])
    events.extend(_drive_test_events(db, work_item_id, users, last_round))
    events.extend(submission_events(db, work_item_id, users, last_round, for_contractor=for_contractor))
    if with_start:
        events.extend(_start_event(db, work_item_id))

    # Newest first, with the round number and the lifecycle order of the event
    # itself as tiebreakers.
    #
    # The tiebreakers are not cosmetic. Timestamps do not all come from the
    # same place: most are set explicitly and carry microseconds, while a
    # drive test's submission time is its ``created_at`` server default, which
    # PostgreSQL and SQLite both truncate. Two events a fraction of a second
    # apart can therefore compare equal, and a timeline that reads "approved,
    # assigned, submitted" is worse than useless -- history is the one screen
    # whose entire job is saying what happened in what order.
    events.sort(
        key=lambda e: (
            e["at"] is None,
            _sort_time(e),
            e["round_no"],
            _LIFECYCLE_ORDER.get(e["kind"], 0),
        ),
        reverse=True,
    )
    return events


def _sort_time(event: dict) -> datetime:
    """When an event happened. Submissions are recorded by day, so they sort at
    the end of it: a letter follows the approval of the same day."""
    at = event["at"] or _now()
    return at + timedelta(days=1) if event.get("phase") == "submission" else at


def _start_event(db: Session, work_item_id: int) -> list[dict]:
    """The day the site went on air, where every history begins."""
    from app.services.explorer import on_air_date

    wi = db.get(WorkItem, work_item_id)
    day = on_air_date(wi) if wi is not None else None
    if day is None:
        return []
    return [{"at": start_of_day(day), "round_no": 1, "kind": "on_air", "title": "On air",
             "phase": "start", "phase_round": 1}]


#: Where each kind of event falls in one pass through the lifecycle. Used only
#: to order events that share a timestamp; the timestamps themselves decide
#: everything else.
_LIFECYCLE_ORDER = {
    "on_air": -1,
    "assigned": 0,
    "passed": 1,
    "failed": 1,
    "routed": 2,
    "confirmed": 2,
    "reroute": 3,
    "fixed": 4,
    "dt_assigned": 5,
    "dt_returned": 6,
    "dt_submitted": 7,
    "dt_rejected": 8,
    "dt_approved": 9,
    "submitted": 10,
    "raised": 11,
    "in_mojri": 12,
    "resent": 13,
}


def _drive_test_events(
    db: Session, work_item_id: int, users: dict[int, str], round_no: int
) -> list[dict]:
    """The drive-test half of a site's timeline.

    The timeline used to stop at the health check, so the chain the business
    actually cares about -- HC #1, problem, category, remediation, resolved,
    HC #2, ready, official DT, submitted, approved, DT Done -- was only ever
    readable up to "ready". Everything after it lived in the work item's stage,
    which shows where a site *is* and not how it got there.

    Assembled from ``assignments`` and ``drive_tests`` the same way the rest of
    this function is assembled from the health-check tables: read from the
    records, never from an event log, so it cannot drift out of step with them.

    Drive-test events carry the site's last health-check round number so the
    drawer can group them under the round that cleared the site for it, rather
    than opening a round of their own.
    """
    wi = db.get(WorkItem, work_item_id)
    if wi is None:
        return []

    events: list[dict] = []
    official = sorted((a for a in wi.assignments if a.assignment_type == "official"), key=lambda a: a.id)

    for assignment in official:
        contractor = assignment.contractor.name if assignment.contractor else None
        events.append(
            {
                "at": _as_aware(assignment.assigned_at),
                "round_no": round_no,
                "kind": "dt_assigned",
                "title": "Assigned for official drive test"
                + (f" — {contractor}" if contractor else ""),
                "detail": assignment.remarks,
                "actor": imported_actor(db, assignment, users.get(assignment.assigned_by)),
                "subject": contractor,
                "phase_round": assignment.round_no or 1,
            }
        )
        if assignment.returned_at is not None:
            events.append(
                {
                    "at": _as_aware(assignment.returned_at),
                    "round_no": round_no,
                    "kind": "dt_returned",
                    "title": "Handed back by the contractor",
                    "detail": assignment.return_reason,
                    "actor": contractor,
                    "phase_round": assignment.round_no or 1,
                }
            )

    for dt in wi.drive_tests:
        # created_at is the fallback for rows written before submitted_at
        # existed; the migration backfills it, so this only covers a row
        # inserted by something other than the endpoint.
        submitted_at = _as_aware(dt.submitted_at or dt.created_at)
        held = _assignment_at(official, submitted_at)
        dt_round = (held.round_no or 1) if held else 1
        events.append(
            {
                "at": submitted_at,
                "round_no": round_no,
                "kind": "dt_submitted",
                "title": "Drive test submitted",
                # UEP-40: a resent drive test says what the contractor changed.
                "detail": " · ".join(
                    part for part in (
                        f"Executed {dt.execution_date}" if dt.execution_date else None,
                        dt.contractor_comment,
                    ) if part
                ) or None,
                "actor": imported_actor(db, dt, held.contractor.name if held and held.contractor else None),
                "subject": str(len(dt.evidence)) if dt.evidence else None,
                "phase_round": dt_round,
            }
        )
        if dt.coordinator_reviewed_at is None:
            continue
        approved = dt.status == "Approved"
        events.append(
            {
                "at": _as_aware(dt.coordinator_reviewed_at),
                "round_no": round_no,
                # Approval is the end of the lifecycle, so it gets its own kind
                # rather than sharing one with a rejection — the drawer marks
                # it differently, and it is the event people scan for.
                "kind": "dt_approved" if approved else "dt_rejected",
                "title": "Drive test confirmed — DT Done"
                if approved
                else f"Drive test {dt.status.lower()}",
                "detail": dt.coordinator_comment,
                "actor": imported_actor(db, dt, users.get(dt.coordinator_reviewed_by)),
                "phase_round": dt_round,
            }
        )

    return [{**event, "phase": "drive_test"} for event in events]


def _assignment_at(official: list, submitted_at: datetime | None):
    """The assignment a drive test was sent for: the last one made before it."""
    before = [a for a in official
              if submitted_at is None or _as_aware(a.assigned_at) <= submitted_at + _CLOCK_SLACK]
    return (before or official or [None])[-1]


def _maybe_complete_assignment(db: Session, assignment_id: int) -> None:
    """Mark an assignment Completed once all its tasks have a result."""
    assignment = db.get(HcAssignment, assignment_id)
    if assignment is None:
        return
    pending = [t for t in assignment.tasks if t.completed_at is None]
    assignment.status = "Completed" if not pending else "Open"


def requested_techs_for_task(task: HcTask) -> list[str]:
    """The technologies to ask about for a task's site (requested only)."""
    wi = task.work_item
    return parse_technologies(wi.requested_technology) if wi else []


#: Finished batches shown beside the open ones.
RECENT_BATCHES = 100


def open_and_recent_batches(db: Session, stmt: Select) -> list[HcAssignment]:
    """Every batch of *stmt* with a site still unanswered, however old, and the
    newest finished ones; newest first, with all their page reads.

    "The newest 200" hid the oldest unanswered sites, the very ones that are
    late, once a contractor had more batches than that.
    """
    unanswered = exists().where(
        HcTask.hc_assignment_id == HcAssignment.id, HcTask.overall_result.is_(None)
    ).correlate(HcAssignment)
    ids = stmt.with_only_columns(HcAssignment.id)
    wanted = set(db.execute(ids.where(unanswered)).scalars())
    wanted.update(db.execute(
        ids.where(~unanswered).order_by(HcAssignment.id.desc()).limit(RECENT_BATCHES)
    ).scalars())
    return list(db.execute(
        select(HcAssignment)
        .where(HcAssignment.id.in_(wanted))
        .options(
            selectinload(HcAssignment.tasks).selectinload(HcTask.work_item)
            .selectinload(WorkItem.site).selectinload(Site.province),
            selectinload(HcAssignment.tasks).selectinload(HcTask.remediations)
            .selectinload(HcRemediation.category),
        )
        .order_by(HcAssignment.id.desc())
    ).scalars())


def build_assignment_out(assignment: HcAssignment) -> dict:
    """Build an enriched assignment payload with site info per task.

    Enriches each task with site_code / site_type / province / requested
    technologies so the subcontractor form needs no extra work-item lookup
    (which contractors aren't scoped to see anyway). Also builds the
    "HC-0001 || July-2026" style title from the assignment date.
    """
    month_label = ""
    if assignment.assigned_at:
        month_label = assignment.assigned_at.strftime("%B-%Y")
    title = f"{assignment.code} || {month_label}" if month_label else assignment.code

    tasks_out = []
    for task in assignment.tasks:
        wi = task.work_item
        site = wi.site if wi else None
        tasks_out.append(
            {
                "id": task.id,
                "work_item_id": task.work_item_id,
                "site_code": site.site_code if site else None,
                "site_type": wi.site_type if wi else None,
                "province": site.province.name if site and site.province else None,
                "requested_technologies": requested_techs_for_task(task),
                "overall_result": task.overall_result,
                "problem_category": task.problem_category,
                # A team can hold a closed and a later fix: named once.
                "problem_categories": list(dict.fromkeys(
                    r.category.name for r in task.remediations if r.category is not None
                )),
                "round_no": task.round_no,
                "reviewed": task.reviewed_at is not None,
                "technologies": [
                    {
                        "technology": t.technology,
                        "result": t.result,
                        "reason_category": t.reason_category,
                        "comment": t.comment,
                    }
                    for t in task.technologies
                ],
            }
        )

    return {
        "id": assignment.id,
        "code": assignment.code,
        "title": title,
        "contractor_id": assignment.contractor_id,
        "status": assignment.status,
        "remarks": assignment.remarks,
        "created_at": assignment.assigned_at,
        "tasks": tasks_out,
    }
