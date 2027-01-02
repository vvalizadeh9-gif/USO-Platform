"""What approving a drive test does (UEP-34): the site is DT Done and
acceptance starts, in the basket of the contractor who did the drive test.

Every in-app path that completes a drive test calls
:func:`complete_drive_test`, in the same transaction as the approval. The
matching basket rule -- that contractor ahead of CPM's site contractor -- is
``acceptance_cases.scope.case_contractor``.
"""
from __future__ import annotations

from sqlalchemy.orm import Session

from app.core import audit_actions
from app.models.reference import User
from app.models.workitem import Assignment, DriveTest, WorkItem
from app.services import cpm_columns as C
from app.services import repeat_tests
from app.services.acceptance_cases import sync
from app.services.action_queues import sla
from app.services.audit import record_audit

AUDIT_MODULE = "DriveTest"


def submitting_assignment(work_item: WorkItem, drive_test: DriveTest) -> Assignment | None:
    """The assignment that was active when ``drive_test`` was submitted, or
    None when the site had none then -- never a guess.

    That is the latest one made by then, provided it was still in force: not
    handed back by then, and either still active or replaced only afterwards.
    One closed with nothing after it was closed before the submission (a site
    reopened for new villages), so it did not cover this drive test.
    """
    sent = sla.as_datetime(drive_test.submitted_at or drive_test.created_at)
    if sent is None:
        return None
    made = [(sla.as_datetime(a.assigned_at), a.id or 0, a) for a in work_item.assignments]
    before = [item for item in made if item[0] is not None and item[0] <= sent]
    if not before:
        return None
    latest = max(before, key=lambda item: item[:2])[2]
    returned = sla.as_datetime(latest.returned_at)
    if returned is not None and returned <= sent:
        return None
    replaced_later = len(before) < len(made)
    return latest if latest.is_active or replaced_later else None


def _fields(work_item: WorkItem) -> dict:
    day = work_item.dt_date_gregorian
    return {
        "dt_status": work_item.dt_status,
        "dt_date": day.isoformat() if day else None,
        "dt_sc_contractor_id": work_item.dt_sc_contractor_id,
    }


def complete_drive_test(db: Session, work_item: WorkItem, drive_test: DriveTest, actor: User) -> None:
    """Mark the site DT Done from its approved ``drive_test``, give it to the
    contractor who did it, and create its missing ICT and CRA cases.

    Safe to run twice: the second run changes nothing and creates nothing.
    With no assignment the site keeps its current contractor. Caller commits.
    """
    if repeat_tests.complete(db, work_item, drive_test, submitting_assignment(work_item, drive_test), actor):
        # A second test, for villages CPM added: the site keeps its first date
        # and counts once; only its new villages start acceptance (UEP-130).
        db.flush()
        sync.ensure_cases(db, work_item_ids=[work_item.id])
        return
    before = _fields(work_item)
    work_item.dt_status = C.DT_STATUS_DONE
    work_item.dt_date_gregorian = drive_test.execution_date
    work_item.dt_problem_category = None
    assignment = submitting_assignment(work_item, drive_test)
    if assignment is not None:
        work_item.dt_sc_contractor_id = assignment.contractor_id
    after = _fields(work_item)
    if after != before:
        record_audit(
            db, user_id=actor.id, action=audit_actions.UPDATED, module=AUDIT_MODULE,
            entity_type="WorkItem", entity_id=work_item.id, old_value=before,
            new_value={**after, "drive_test_id": drive_test.id},
        )
    db.flush()
    sync.ensure_cases(db, work_item_ids=[work_item.id])
