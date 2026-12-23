"""UEP-83: the contractor's own submissions, read only.

The drive-test-done sites of their company and which of their target villages
went to ICT. A village is **submitted** when it is in a sent batch or was found
in ICT's Mojri tracker, the same two facts the staff pages read. A contractor
sees the batch number and the letter's date; never a letter number, a letter
file or another company's site.
"""
from __future__ import annotations

from collections import defaultdict
from datetime import date

from sqlalchemy import and_, func, select
from sqlalchemy.orm import Session

from app.models.reference import User
from app.models.submission import SubmissionBatch, SubmissionItem
from app.models.workitem import Assignment, Village, WorkItem
from app.services.submissions import counts, follow_up, scope
from app.services.visibility import visible_work_item_ids

SUBMITTED, NOT_SUBMITTED = "submitted", "not_submitted"


def _tested_by_others(contractor_id: int):
    """Sites this company once held whose drive test now belongs to another."""
    last = (
        select(func.max(Assignment.id)).where(Assignment.assignment_type == "official")
        .group_by(Assignment.work_item_id)
    )
    return select(Assignment.work_item_id).where(
        Assignment.id.in_(last), Assignment.contractor_id != contractor_id
    )


def _village_rows(db: Session, user: User) -> list:
    stmt = (
        scope.village_select(
            WorkItem.dt_date_gregorian, follow_up.went_to_ict().label("submitted"),
            SubmissionBatch.number, SubmissionBatch.mtn_letter_date,
        )
        .outerjoin(SubmissionItem, and_(
            SubmissionItem.village_id == Village.id,
            SubmissionItem.superseded_at.is_(None), SubmissionItem.sent_at.isnot(None),
        ))
        .outerjoin(SubmissionBatch, SubmissionItem.batch_id == SubmissionBatch.id)
        .where(
            scope.universe(db),
            WorkItem.id.in_(visible_work_item_ids(user, db)),
            WorkItem.id.not_in(_tested_by_others(user.contractor_id)),
        )
        .order_by(Village.village_code, Village.id)
    )
    return list(db.execute(stmt).all())


def _village(row) -> dict:
    return {
        "id": row.village_id, "code": row.village_code, "name": row.village_name,
        "state": SUBMITTED if row.submitted else NOT_SUBMITTED,
        "batch_number": row.number, "letter_date": row.mtn_letter_date,
    }


def _site(work_item_id: int, rows: list) -> dict:
    villages = [_village(r) for r in rows]
    first = rows[0]
    return {
        "work_item_id": work_item_id, "site_code": first.site_code, "site_type": first.site_type,
        "province": first.province, "dt_date": first.dt_date_gregorian,
        "submitted": sum(1 for v in villages if v["state"] == SUBMITTED),
        "total": len(villages), "villages": villages,
    }


def my_submissions(db: Session, user: User, today: date | None = None) -> dict:
    if user.contractor_id is None:
        return {"sites": [], "submitted": 0, "next_batch_in": None}
    by_site: dict[int, list] = defaultdict(list)
    for row in _village_rows(db, user):
        by_site[row.work_item_id].append(row)
    sites = sorted((_site(wi, rows) for wi, rows in by_site.items()), key=lambda s: s["site_code"] or "")
    return {
        "sites": sites,
        "submitted": sum(1 for s in sites if s["submitted"] == s["total"]),
        "next_batch_in": counts.cycle(db, today or follow_up.clock(db).today)["due_in"],
    }
