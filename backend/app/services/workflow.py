"""Workflow service: derives Work Item lifecycle stage from database state.

Per the design, status is *derived* rather than manually set wherever the
system can compute it. This keeps a single source of truth for stage logic.
"""
from datetime import datetime, timezone

from app.models.data_import import SOURCE_IMPORT
from app.models.workitem import WorkItem
from app.services import cpm_columns as C

STAGE_NEW = "New"
# A health check is out with a subcontractor. Between assignment and
# submission the site used to read as New, or keep whatever stage it carried
# before — it had left the pool and not yet reached any results screen, so it
# was visible nowhere. This is the state that says "somebody is working it".
STAGE_HC_IN_PROGRESS = "HC In Progress"
# A result is in and nobody has decided what it means yet. Distinct from the
# two outcomes below because the decision is the PM/Coordinator's, and a site
# waiting on it is waiting on *them* — which is exactly what an active queue
# needs to be able to say.
STAGE_HC_REVIEW = "HC Review"
STAGE_HEALTH_PROBLEM = "Problematic"
STAGE_READY = "Ready for Assignment"
STAGE_ASSIGNED = "Assigned"
STAGE_RETURNED = "Returned by Contractor"
STAGE_DT_SUBMITTED = "DT Submitted"
# Approval is terminal: an approved drive test *is* a completed drive test.
# There is no second sign-off — approving writes the outcome straight through
# to the work item's dt_status/dt_date_gregorian, which is what the Drive Test
# dashboard reads and what unlocks village acceptance.
#
# Named "DT Done" rather than "Coordinator Approved" because the stage says
# what is true of the site, not who last touched it — and since a PM may now
# approve as well, the old name had stopped being accurate anyway.
STAGE_DT_DONE = "DT Done"

#: Superseded spelling of :data:`STAGE_DT_DONE`. Kept as an alias so anything
#: still importing the old name keeps working; the migration rewrites the
#: stored rows.
STAGE_COORD_APPROVED = STAGE_DT_DONE

#: A drive test the reviewer sent back (UEP-14 §3.5).
DT_SENT_BACK_STATUSES = ("Returned", "Rejected")


def finished_before_uep(dt_status: str | None, assignment, drive_test) -> bool:
    """True when a site's assignment only records a drive test finished before
    UEP: an import wrote it, the site is Done and nothing was tested in UEP.

    Such an assignment keeps its date (Explorer, the dashboards) but nobody
    owes work for it. One made in the app on a Done site, for villages CPM
    added later, is real work.
    """
    return (
        drive_test is None
        and assignment.source == SOURCE_IMPORT
        and C.normalize_dt_status(dt_status) == C.DT_STATUS_DONE
    )


def was_sent_back(wi: WorkItem) -> bool:
    """True when the site's latest drive test was sent back by the PM or
    coordinator, so resending it needs a comment saying what changed (UEP-40)."""
    latest = max(wi.drive_tests, key=lambda d: d.id, default=None)
    return latest is not None and latest.status in DT_SENT_BACK_STATUSES


def _completed_at(task) -> datetime:
    """A task's completion time, always tz-aware.

    Once a site can be health-checked more than once, these values get
    compared against each other — and a row read back from SQLite (or written
    by an older build) can be naive while a freshly-set one is aware, which
    makes the comparison raise. Normalising here keeps "which check was last"
    answerable regardless of how each row was stored.
    """
    dt = task.completed_at
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def derive_stage(work_item: WorkItem) -> str:
    """Compute the current lifecycle stage from related records.

    The function is intentionally small and pure: it reads the aggregate's
    children and returns a stage string. No database writes here.
    """
    # UEP-130: tested already; only the villages CPM added later are being
    # tested. The site stays done, and the second test has its own list.
    if work_item.repeat_test_open:
        return STAGE_DT_DONE
    active_dt = _latest_active_dt(work_item)
    if active_dt is not None:
        if active_dt.status == "Approved":
            return STAGE_DT_DONE
        if active_dt.status == "Submitted":
            return STAGE_DT_SUBMITTED
        # Rejected and Returned both mean the reviewer handed the drive test
        # back, so both fall through to the assignment below and the site
        # reads as Assigned again -- which is what puts the submission form
        # back in front of the contractor.
        #
        # Returned used to map to DT Submitted, which was a dead end: the site
        # stayed in the reviewer's own queue while the contractor's form, gated
        # on stage Assigned, never reappeared. Nothing could move it in either
        # direction.

    active_assignment = _latest_active_assignment(work_item)
    if active_assignment is not None:
        if active_assignment.returned_at is not None:
            return STAGE_RETURNED
        if finished_before_uep(work_item.dt_status, active_assignment, active_dt):
            return STAGE_DT_DONE
        return STAGE_ASSIGNED

    # An open check outranks a finished one: a site on its second round is
    # being worked now, and reading it as the first round's outcome would put
    # it in a queue where nothing can be done about it.
    if any(t.completed_at is None for t in work_item.hc_tasks):
        return STAGE_HC_IN_PROGRESS

    latest = _latest_completed_task(work_item)
    if latest is not None:
        if latest.reviewed_at is None:
            return STAGE_HC_REVIEW
        return (
            STAGE_HEALTH_PROBLEM
            if latest.overall_result == "NotReady"
            else STAGE_READY
        )

    hc_status = _latest_hc_status(work_item)
    if hc_status is not None:
        if hc_status == "Problematic":
            return STAGE_HEALTH_PROBLEM
        return STAGE_READY

    # UEP-24 F8: a site CPM imported as drive-tested, with nothing in the app
    # since, is DT Done -- the dashboard already counts it done.
    if str(work_item.dt_status or "").strip().lower() == "done":
        return STAGE_DT_DONE
    return STAGE_NEW


def refresh_stage(work_item: WorkItem) -> None:
    """Recompute and persist the derived stage on the work item."""
    work_item.current_stage = derive_stage(work_item)


def _latest_active_dt(work_item: WorkItem):
    active = [dt for dt in work_item.drive_tests if dt.is_active]
    return max(active, key=lambda d: d.id) if active else None


def _latest_active_assignment(work_item: WorkItem):
    active = [a for a in work_item.assignments if a.is_active]
    return max(active, key=lambda a: a.id) if active else None


def _has_active_assignment(work_item: WorkItem) -> bool:
    return _latest_active_assignment(work_item) is not None


def _latest_completed_task(work_item: WorkItem):
    """The site's most recently finished health check, or None.

    By completion time rather than by id: a bulk template upload writes several
    tasks in one transaction, and ordering by id would pick whichever row the
    database inserted last rather than the check that finished last.
    """
    completed = [t for t in work_item.hc_tasks if t.completed_at is not None]
    return max(completed, key=_completed_at) if completed else None


def _latest_hc_status(work_item: WorkItem) -> str | None:
    """Latest health-check outcome as ``Ready`` | ``Problematic`` | ``None``.

    Prefers the current HC workflow (``hc_tasks`` with a computed
    ``overall_result``); falls back to the legacy ``health_checks`` table so
    any pre-migration data still resolves. Returns ``None`` when no health
    check has been completed for this site yet.
    """
    completed = [t for t in work_item.hc_tasks if t.completed_at is not None]
    if completed:
        latest = max(completed, key=_completed_at)
        # New model: overall_result is 'Ready' | 'NotReady'.
        return "Problematic" if latest.overall_result == "NotReady" else "Ready"

    last_legacy = max(work_item.health_checks, key=lambda h: h.id, default=None)
    if last_legacy is not None:
        return "Problematic" if last_legacy.status == "Problematic" else "Ready"
    return None


def latest_problem_category_name(work_item: WorkItem) -> str | None:
    """The human-readable problem category for a NotReady/Problematic site.

    Single source of truth for "why is this site problematic", used by both
    the Work Item screens and the Drive Test dashboard so they never disagree.
    Preference order:
      1. The current HC workflow's reviewed category (``hc_tasks``) — the
         Admin/PM/Coordinator dropdown selection is the authoritative source
         going forward.
      2. The legacy ``health_checks`` category, for pre-migration data.
      3. ``None`` — callers that also have a CPM-imported free-text category
         (``WorkItem.dt_problem_category``) should fall back to that
         themselves; this function never reads it, since CPM text isn't a
         validated category.
    """
    completed = [t for t in work_item.hc_tasks if t.completed_at is not None]
    if completed:
        latest = max(completed, key=_completed_at)
        return latest.problem_category

    last_legacy = max(work_item.health_checks, key=lambda h: h.id, default=None)
    if last_legacy is not None and last_legacy.problem_category is not None:
        return last_legacy.problem_category.name
    return None


def is_fully_accepted(work_item: WorkItem) -> bool:
    """A Work Item is fully accepted only when every village's every
    technology is ICT- and CRA-approved."""
    if not work_item.villages:
        return False
    for village in work_item.villages:
        if not village.acceptances:
            return False
        for acc in village.acceptances:
            if acc.ict_status != "Approved" or acc.cra_status != "Approved":
                return False
    return True
