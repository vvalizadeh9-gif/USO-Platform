"""Explorer's "Sent to ICT" step (UEP-21 §5.9): what went, when, and whether
ICT HQ's Mojri tracker has it yet. One entry per batch the site's villages
went in (or one "sent outside UEP" entry), earliest first."""
from __future__ import annotations

from datetime import date

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.submission import LETTERS, SubmissionBatch, SubmissionItem
from app.models.workitem import Village
from app.services.submissions import batches, follow_up


def _letter(batch: SubmissionBatch | None, kind: str) -> dict | None:
    if batch is None:
        return None
    letter = batches.letters_of(batch)[kind]
    return letter if any(letter.values()) else None


def site_sends(db: Session, work_item_id: int) -> list[dict]:
    stmt = (
        follow_up.item_select(
            SubmissionItem.batch_id,
            func.min(SubmissionItem.sent_at).label("sent_at"),
            func.count(SubmissionItem.id).label("villages"),
            func.min(SubmissionItem.mojri_confirmed_at).label("first_confirmed"),
            func.count(SubmissionItem.mojri_confirmed_at).label("confirmed"),
        )
        .where(Village.work_item_id == work_item_id, follow_up.is_sent())
        .group_by(SubmissionItem.batch_id)
    )
    out = []
    for r in db.execute(stmt).all():
        batch = db.get(SubmissionBatch, r.batch_id) if r.batch_id else None
        out.append({
            "batch_number": batch.number if batch else None,
            "outside_uep": batch is None,
            "sent_at": r.sent_at,
            "villages": r.villages,
            "mtn": _letter(batch, "mtn"),
            "ict": _letter(batch, "ict"),
            "cra": _letter(batch, "cra"),
            "in_mojri_since": r.first_confirmed if r.confirmed == r.villages else None,
            "in_mojri": r.confirmed,
        })
    out.sort(key=lambda s: s["sent_at"] or date.max)
    return out


def last_letters(db: Session, village_ids: list[int]) -> dict[int, dict]:
    """The letters each village went with, and the day it left MTN. A village
    found only in Mojri has the day alone."""
    if not village_ids:
        return {}
    rows = db.execute(
        select(SubmissionItem.village_id, SubmissionItem.sent_at, SubmissionBatch)
        .outerjoin(SubmissionBatch, SubmissionItem.batch_id == SubmissionBatch.id)
        .where(SubmissionItem.village_id.in_(village_ids), follow_up.is_sent())
    ).all()
    return {
        village_id: {"sent_on": sent_at, **{kind: _letter(batch, kind) for kind in LETTERS}}
        for village_id, sent_at, batch in rows
    }


def first_sent(sends: list[dict]) -> date | None:
    return sends[0]["sent_at"] if sends else None


def first_sent_by_work_item(db: Session, work_item_ids: list[int]) -> dict[int, date]:
    """:func:`first_sent` for many sites in one query: the earliest day any of
    each site's villages left MTN (UEP-28, the list's stage)."""
    if not work_item_ids:
        return {}
    stmt = (
        follow_up.item_select(Village.work_item_id, func.min(SubmissionItem.sent_at))
        .where(Village.work_item_id.in_(work_item_ids), follow_up.is_sent())
        .group_by(Village.work_item_id)
    )
    return {wi_id: sent for wi_id, sent in db.execute(stmt).all() if sent is not None}
