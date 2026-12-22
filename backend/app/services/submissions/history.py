"""UEP-83: the submission part of a site's history.

Read from ``submission_items`` like the rest of the history is read from its
own records, never from an event log. One event per batch the site's villages
went in, per day they were found in Mojri, raised with ICT or marked Send
again. A contractor sees the same events without letter numbers and without the
note written to ICT.
"""
from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable
from datetime import date, datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core import jalali
from app.models.mojri import MojriImportRun
from app.models.submission import BATCH_SENT, SubmissionBatch, SubmissionItem
from app.models.workitem import Village


def _villages(n: int) -> str:
    return f"{n} village" if n == 1 else f"{n} villages"


def _event(kind: str, at: datetime, title: str, items: list, **more) -> dict:
    return {"kind": kind, "at": at, "title": title, "subject": str(len(items)),
            "phase": "submission", "phase_round": 1, **more}


def _tehran_day(at: datetime) -> date:
    return (at if at.tzinfo else at.replace(tzinfo=timezone.utc)).astimezone(jalali.TEHRAN).date()


def _by(items: Iterable, key) -> dict:
    groups: dict = defaultdict(list)
    for item in items:
        value = key(item)
        if value is not None:
            groups[value].append(item)
    return groups


def _sent_items(db: Session, work_item_id: int) -> list[SubmissionItem]:
    """Every village of the site that left MTN, sent again ones included."""
    return list(db.execute(
        select(SubmissionItem)
        .join(Village, SubmissionItem.village_id == Village.id)
        .outerjoin(SubmissionBatch, SubmissionItem.batch_id == SubmissionBatch.id)
        .where(Village.work_item_id == work_item_id, SubmissionItem.sent_at.isnot(None),
               SubmissionItem.batch_id.is_(None) | (SubmissionBatch.status == BATCH_SENT))
        .options(selectinload(SubmissionItem.batch))
    ).scalars())


def _letter(batch: SubmissionBatch | None, for_contractor: bool) -> str | None:
    if batch is None or for_contractor or not batch.mtn_letter_no:
        return None
    return f"Letter {batch.mtn_letter_no}"


def _submitted(items: list[SubmissionItem], for_contractor: bool) -> list[dict]:
    out = []
    for (sent_at, _), group in _by(items, lambda i: (i.sent_at, i.batch_id)).items():
        batch = group[0].batch
        where = f"submitted in batch #{batch.number}" if batch else "submitted to ICT outside UEP"
        out.append(_event("submitted", jalali.start_of_day(sent_at), f"{_villages(len(group))} {where}", group,
                          detail=_letter(batch, for_contractor)))
    return out


def _in_mojri(items: list[SubmissionItem]) -> list[dict]:
    return [_event("in_mojri", jalali.start_of_day(day), f"{_villages(len(group))} found in Mojri", group)
            for day, group in _by(items, lambda i: i.mojri_confirmed_at).items()]


def _raised(items: list[SubmissionItem], users: dict[int, str], for_contractor: bool) -> list[dict]:
    return [_event("raised", at if at.tzinfo else at.replace(tzinfo=timezone.utc),
                   f"{_villages(len(group))} raised with ICT", group,
                   detail=None if for_contractor else group[0].raised_note,
                   actor=users.get(group[0].raised_by))
            for at, group in _by(items, lambda i: i.raised_at).items()]


def _resent(items: list[SubmissionItem]) -> list[dict]:
    """Superseded after it was sent: marked Send again, one event per day."""
    days = _by(items, lambda i: i.superseded_at and _tehran_day(i.superseded_at))
    return [_event("resent", jalali.start_of_day(day), f"{_villages(len(group))} to send again", group)
            for day, group in days.items()]


def _counted(db: Session, work_item_id: int) -> list[dict]:
    """Villages the Mojri tracker lists that UEP never sent itself."""
    rows = db.execute(
        select(Village.id, MojriImportRun.file_date, MojriImportRun.created_at)
        .join(MojriImportRun, Village.counted_as_sent_import_id == MojriImportRun.id)
        .where(Village.work_item_id == work_item_id, Village.deleted_at.is_(None))
    ).all()
    days = _by(rows, lambda r: r.file_date or _tehran_day(r.created_at))
    return [_event("in_mojri", jalali.start_of_day(day), f"{_villages(len(group))} found in Mojri", group)
            for day, group in days.items()]


def submission_events(
    db: Session, work_item_id: int, users: dict[int, str], round_no: int, *, for_contractor: bool = False
) -> list[dict]:
    """``round_no`` is the health-check round older callers group events by."""
    items = _sent_items(db, work_item_id)
    events = [
        *_submitted(items, for_contractor), *_in_mojri(items),
        *_raised(items, users, for_contractor), *_resent(items), *_counted(db, work_item_id),
    ]
    return [{"round_no": round_no, **event} for event in events]
