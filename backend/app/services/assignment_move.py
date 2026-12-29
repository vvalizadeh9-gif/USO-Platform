"""Sites that are with a contractor now, and moving them to another one
(UEP-114). For the PM, and for the assignment owner in every province.

Moving keeps the round and the villages; the new contractor's clock starts at
the move. A site whose result came back in the meantime refuses the whole move,
so nothing is half-moved. Callers commit.
"""
from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import audit_actions
from app.models.health_check import HcAssignment, HcTask
from app.models.reference import Contractor, User
from app.models.workitem import Assignment, Site, WorkItem
from app.services import dt_workflow, hc_queues
from app.services import health_check as hc
from app.services.audit import record_audit
from app.services.visibility import visible_work_item_ids

NOT_THERE = "One of these sites is no longer with a contractor. Look at the list again."
SAME = "{site} is already with {contractor}."


class MoveRefused(Exception):
    """The move cannot be made now. The message is the screen's."""


# --------------------------------------------------------------------------
# The list
# --------------------------------------------------------------------------
def _checks(db: Session, user: User) -> list[dict]:
    held = {task.work_item_id: batch for task, batch in hc_queues.open_hc_tasks(db, user)}
    names = dict(db.execute(select(Contractor.id, Contractor.name)).all())
    sites = db.execute(
        select(WorkItem).where(WorkItem.id.in_(held)).options(*hc.QUEUE_GRAPH)
    ).scalars()
    return [
        {
            "work_item_id": wi.id, "site_code": wi.site.site_code, "site_type": wi.site_type,
            "province": wi.site.province.name if wi.site.province else None,
            "contractor_id": held[wi.id].contractor_id, "contractor": names[held[wi.id].contractor_id],
            "days_waiting": hc_queues.days_since(held[wi.id].assigned_at),
        }
        for wi in sites
    ]


def _tests(db: Session, user: User) -> list[dict]:
    return [
        {**row, "contractor": row["contractor_name"], "days_waiting": row["days_since_assigned"]}
        for row in hc_queues.dt_in_progress(db, user)
    ]


# --------------------------------------------------------------------------
# The move
# --------------------------------------------------------------------------
def _open_tasks(db: Session, ids: list[int]) -> dict[int, HcTask]:
    rows = db.execute(select(HcTask).where(HcTask.work_item_id.in_(ids), HcTask.completed_at.is_(None))).scalars()
    return {task.work_item_id: task for task in rows}


def _open_tests(db: Session, ids: list[int]) -> dict[int, Assignment]:
    rows = db.execute(
        select(Assignment).where(Assignment.work_item_id.in_(ids), Assignment.is_active.is_(True),
                                 Assignment.returned_at.is_(None))
    ).scalars()
    return {held.work_item_id: held for held in rows}


def _tidy_batch(db: Session, batch: HcAssignment) -> None:
    """A batch left with no site is gone; one left with only results is done."""
    db.refresh(batch, ["tasks"])
    if batch.tasks:
        hc._maybe_complete_assignment(db, batch.id)
    else:
        db.delete(batch)


def _move_checks(db: Session, tasks: list[HcTask], contractor_id: int, user: User) -> None:
    before = {task.assignment for task in tasks}
    batch = None
    for task in tasks:
        batch = dt_workflow.reassign_hc_task(db, task, contractor_id, user, batch=batch)
    for old in before:
        _tidy_batch(db, old)
    db.flush()


def _move_tests(db: Session, held: list[Assignment], contractor_id: int, user: User) -> None:
    for assignment in held:
        dt_workflow.reassign_dt_assignment(db, assignment, contractor_id, user)


@dataclass(frozen=True, slots=True)
class _Process:
    module: str
    entity: str
    listed: Callable[[Session, User], list[dict]]
    #: What the contractor holds of each site: an open check, an open assignment.
    held: Callable[[Session, list[int]], dict]
    holder: Callable[[HcTask | Assignment], Contractor]
    move: Callable[[Session, list, int, User], None]


PROCESSES: dict[str, _Process] = {
    "hc": _Process("HealthCheck", "HcTask", _checks, _open_tasks, lambda task: task.assignment.contractor, _move_checks),
    "dt": _Process("Assignment", "Assignment", _tests, _open_tests, lambda held: held.contractor, _move_tests),
}


def with_contractors(db: Session, user: User, process: str) -> list[dict]:
    """Every site a contractor still owes an answer for, longest first."""
    rows = hc_queues.with_villages(db, PROCESSES[process].listed(db, user))
    return sorted(rows, key=lambda row: -row["days_waiting"])


def _in_reach(db: Session, user: User, ids: list[int]) -> dict[int, str]:
    """The IDs of these sites, for messages; only those the person may move."""
    return dict(db.execute(
        select(WorkItem.id, Site.site_code).join(Site, WorkItem.site_id == Site.id)
        .where(WorkItem.id.in_(ids), WorkItem.id.in_(visible_work_item_ids(user, db)))
    ).all())


def move(db: Session, user: User, process: str, work_item_ids: list[int], contractor_id: int, reason: str) -> int:
    """Give these sites to another contractor. Returns how many moved."""
    how = PROCESSES[process]
    ids = list(dict.fromkeys(work_item_ids))
    dt_workflow.lock_sites(db, ids)
    codes = _in_reach(db, user, ids)
    held = how.held(db, ids)
    if any(i not in codes or i not in held for i in ids):
        raise MoveRefused(NOT_THERE)
    before = {i: how.holder(held[i]) for i in ids}
    for i, contractor in before.items():
        if contractor.id == contractor_id:
            raise MoveRefused(SAME.format(site=codes[i], contractor=contractor.name))
    entity_ids = {i: held[i].id for i in ids}
    try:
        how.move(db, [held[i] for i in ids], contractor_id, user)
    except ValueError as exc:
        raise MoveRefused(str(exc)) from None
    for i in ids:
        record_audit(
            db, user_id=user.id, action=audit_actions.ASSIGNED, module=how.module,
            entity_type=how.entity, entity_id=entity_ids[i],
            old_value={"contractor_id": before[i].id},
            new_value={"contractor_id": contractor_id, "work_item_id": i, "reason": reason, "reassigned": True},
        )
    return len(ids)
