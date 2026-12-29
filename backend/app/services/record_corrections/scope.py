"""Who may correct which sites: a PM every site, a coordinator the sites of the
own provinces, nobody else. Reading more in Explorer does not widen it."""
from __future__ import annotations

from collections.abc import Iterable

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models.reference import User
from app.models.workitem import Assignment, DriveTest, Village, WorkItem
from app.services.acceptance_cases.scope import DECIDING_ROLES
from app.services.visibility import visible_work_item_ids

from .errors import CorrectionError

#: What one save may touch; the whole of it is one transaction.
MAX_SITES = 100
NOT_YOURS = "You can correct only the sites of your own provinces."


def _own(db: Session, user: User, ids: Iterable[int]) -> set[int]:
    return set(db.scalars(select(WorkItem.id).where(
        WorkItem.id.in_(list(ids)), WorkItem.id.in_(visible_work_item_ids(user, db)))))


def may_correct(db: Session, user: User, work_item_id: int) -> bool:
    return user.role.name in DECIDING_ROLES and work_item_id in _own(db, user, [work_item_id])


def require(db: Session, user: User, ids: Iterable[int]) -> list[int]:
    """The ids without repeats, or an error when one may not be corrected."""
    ids = sorted(set(ids))
    if not ids:
        raise CorrectionError("Pick a site first.")
    if len(ids) > MAX_SITES:
        raise CorrectionError(f"Correct up to {MAX_SITES} sites at a time.")
    if user.role.name not in DECIDING_ROLES:
        raise CorrectionError("Only a PM or a coordinator can correct a record.", 403)
    if _own(db, user, ids) != set(ids):
        raise CorrectionError(NOT_YOURS, 403)
    return ids


def load(db: Session, ids: list[int]) -> list[WorkItem]:
    """The sites with everything a correction reads, in site order."""
    rows = db.scalars(
        select(WorkItem).where(WorkItem.id.in_(ids)).options(
            selectinload(WorkItem.site), selectinload(WorkItem.site_contractor),
            selectinload(WorkItem.dt_sc_contractor),
            selectinload(WorkItem.drive_tests).selectinload(DriveTest.evidence),
            selectinload(WorkItem.assignments).selectinload(Assignment.contractor),
            selectinload(WorkItem.villages).selectinload(Village.acceptances),
        ).execution_options(populate_existing=True)
    ).all()
    return sorted(rows, key=lambda wi: (wi.site.site_code, wi.id))
