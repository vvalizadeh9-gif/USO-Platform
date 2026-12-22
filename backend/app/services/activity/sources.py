"""The raw queries behind both the notification bell (UEP-41) and Activity
(UEP-43b): the selects and their filters, and nothing else.

Each side builds its own items from them -- the bell its ready-made
sentences, Activity its events -- so a drive test confirmed or a filing
submitted is found one way, in one place.
"""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models.acceptance_case import (
    EVENT_APPROVED,
    EVENT_REJECTED,
    AcceptanceCase,
    AcceptanceCaseEvent,
)
from app.models.acceptance_workflow import AcceptanceSubmission
from app.models.reference import Contractor, Province, User
from app.models.workitem import Assignment, DriveTest, Site, Village, WorkItem
from app.services import kpi
from app.services.acceptance_cases.scope import case_contractor
from app.services.activity import imports


# ----- Shared with the bell (moved from notifications/feed.py, unchanged) ----
def _covering_assignment():
    """The assignment in force on a drive test's work item when it was handed
    in: assigned by then, and not yet returned."""
    submitted = func.coalesce(DriveTest.submitted_at, DriveTest.created_at)
    return (
        Assignment.work_item_id == DriveTest.work_item_id,
        Assignment.assigned_at <= submitted,
        or_(Assignment.returned_at.is_(None), Assignment.returned_at > submitted),
    )


def held_by(contractor_id: int):
    """The contractor held the site when this drive test was submitted."""
    return select(Assignment.id).where(
        *_covering_assignment(), Assignment.contractor_id == contractor_id,
    ).exists()


def submission_rows(db: Session, villages, *where, limit: int) -> list[tuple[AcceptanceSubmission, Village]]:
    return list(db.execute(
        select(AcceptanceSubmission, Village)
        .join(Village, AcceptanceSubmission.village_id == Village.id)
        .where(AcceptanceSubmission.village_id.in_(villages), *where)
        .order_by(AcceptanceSubmission.id.desc()).limit(limit)
    ).all())


def drive_test_rows(db: Session, *where, limit: int) -> list[tuple[DriveTest, str | None, str | None]]:
    return list(db.execute(
        select(DriveTest, Site.site_code, Contractor.name)
        .join(WorkItem, DriveTest.work_item_id == WorkItem.id)
        .join(Site, WorkItem.site_id == Site.id)
        .outerjoin(Contractor, Contractor.id == WorkItem.dt_sc_contractor_id)
        .where(DriveTest.source == "app", *where)
        .order_by(DriveTest.id.desc()).limit(limit)
    ).all())


# ----- Activity ---------------------------------------------------------------
def _live_village(db: Session):
    """Target villages of live sites: the villages the programme counts."""
    return (
        Village.deleted_at.is_(None), WorkItem.deleted_at.is_(None),
        Village.target_classification.in_(kpi.target_values(db) or [""]),
    )


def confirmed_drive_tests(db: Session, start: datetime, end: datetime) -> list:
    """Drive tests confirmed (Approved) in ``[start, end)``, not imported:
    ``(test id, work item id, reviewed at, reviewed by, site code, province)``."""
    return list(db.execute(
        select(DriveTest.id, DriveTest.work_item_id, DriveTest.coordinator_reviewed_at,
               DriveTest.coordinator_reviewed_by, Site.site_code, Province.name)
        .join(WorkItem, DriveTest.work_item_id == WorkItem.id)
        .join(Site, WorkItem.site_id == Site.id)
        .outerjoin(Province, Province.id == Site.province_id)
        .where(DriveTest.status == "Approved", imports.drive_test_counts(),
               DriveTest.coordinator_reviewed_at >= start, DriveTest.coordinator_reviewed_at < end,
               WorkItem.deleted_at.is_(None))
    ).all())


def holders(db: Session, test_ids: list[int]) -> dict[int, int]:
    """Who held each drive test's site when it was handed in (an imported
    assignment is not credit). The latest such assignment wins."""
    found: dict[int, int] = {}
    if not test_ids:
        return found
    rows = db.execute(
        select(DriveTest.id, Assignment.contractor_id)
        .where(DriveTest.id.in_(test_ids), *_covering_assignment(), imports.assignment_counts())
        .order_by(Assignment.assigned_at, Assignment.id)
    ).all()
    for test_id, contractor_id in rows:
        found[test_id] = contractor_id
    return found


def test_villages(db: Session, work_item_ids: list[int]) -> dict[int, list[int]]:
    """The target villages of each work item (a drive test's villages)."""
    out: dict[int, list[int]] = {}
    if not work_item_ids:
        return out
    for wid, vid in db.execute(
        select(Village.work_item_id, Village.id).join(WorkItem, Village.work_item_id == WorkItem.id)
        .where(Village.work_item_id.in_(work_item_ids), *_live_village(db)).order_by(Village.id)
    ):
        out.setdefault(wid, []).append(vid)
    return out


def filings(db: Session, start: datetime, end: datetime) -> list:
    """Filings submitted in ``[start, end)``, not imported:
    ``(id, village, authority, letter, submitted by, submitted at, source,
    submitter's company, site code, province, village's contractor)``."""
    return list(db.execute(
        select(AcceptanceSubmission.id, AcceptanceSubmission.village_id, AcceptanceSubmission.authority,
               AcceptanceSubmission.letter_number, AcceptanceSubmission.submitted_by,
               AcceptanceSubmission.submitted_at, AcceptanceSubmission.source, User.contractor_id,
               Site.site_code, Province.name, case_contractor())
        .join(Village, Village.id == AcceptanceSubmission.village_id)
        .join(WorkItem, Village.work_item_id == WorkItem.id)
        .join(Site, WorkItem.site_id == Site.id)
        .outerjoin(Province, Province.id == Site.province_id)
        .outerjoin(User, User.id == AcceptanceSubmission.submitted_by)
        .where(imports.filing_counts(), AcceptanceSubmission.submitted_at >= start,
               AcceptanceSubmission.submitted_at < end, *_live_village(db))
    ).all())


def decisions(db: Session, start: datetime, end: datetime) -> list:
    """Approvals and rejections recorded in ``[start, end)``, not imported:
    ``(id, kind, at, actor, authority, village, letter, request id, site code,
    province, village's contractor)``."""
    return list(db.execute(
        select(AcceptanceCaseEvent.id, AcceptanceCaseEvent.kind, AcceptanceCaseEvent.created_at,
               AcceptanceCaseEvent.actor_user_id, AcceptanceCase.authority, AcceptanceCase.village_id,
               AcceptanceCaseEvent.letter_no, AcceptanceCaseEvent.request_id,
               Site.site_code, Province.name, case_contractor())
        .join(AcceptanceCase, AcceptanceCase.id == AcceptanceCaseEvent.case_id)
        .join(Village, Village.id == AcceptanceCase.village_id)
        .join(WorkItem, Village.work_item_id == WorkItem.id)
        .join(Site, WorkItem.site_id == Site.id)
        .outerjoin(Province, Province.id == Site.province_id)
        .where(AcceptanceCaseEvent.kind.in_((EVENT_APPROVED, EVENT_REJECTED)), imports.event_counts(),
               AcceptanceCaseEvent.created_at >= start, AcceptanceCaseEvent.created_at < end,
               *_live_village(db))
    ).all())
