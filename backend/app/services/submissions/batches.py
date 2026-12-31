"""Batches: create a draft, edit it, cancel it, mark it sent, add letters.

* **Draft** locks its villages: each gets an active item, and the partial
  unique index refuses a village already in another draft or already sent.
  Creating a draft is one transaction; a lost race is a 409.
* **Remove** deletes one draft item. **Cancel** supersedes them all, which
  releases the villages back to Ready.
* **Mark as sent** needs no letter (UEP-120): MTN's automation system gives the
  letter its number and date only once it is signed. Every item is stamped with
  the letter's date, or with today until that date is known. Idempotent: a
  second call on a sent batch changes nothing.
* **Letters** (MTN -> ICT HQ, ICT HQ -> provinces + CRA, CRA HQ -> regions) can
  be added to a sent batch, or corrected, at any time. They never age and never
  warn. The MTN letter's date is the day the batch went, so its items follow it.
* The **file** of any letter can be added or replaced once the batch is sent,
  also before the letter's number and date are known.
* The next number is the highest live (not cancelled) number plus one.
"""
from __future__ import annotations

from collections import Counter
from datetime import date, datetime, timezone

from fastapi import HTTPException
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.access import Area, allows
from app.models.reference import User
from app.models.submission import (
    BATCH_CANCELLED,
    BATCH_DRAFT,
    BATCH_SENT,
    LETTERS,
    REASON_RESEND,
    SOURCE_BATCH,
    SubmissionBatch,
    SubmissionItem,
    SubmissionLetterFile,
)
from app.models.workitem import Village, WorkItem
from app.services import evidence_store
from app.services.submissions import follow_up, links, package, ready, scope
from app.services.visibility import explorer_work_item_ids

#: Letter scans: PDF or an image, checked by magic bytes in the evidence store.
LETTER_TYPES = frozenset({"pdf", "jpg", "jpeg", "png", "webp"})

MTN_LETTER = "mtn"

STATUS_DRAFT = "draft"
STATUS_SENT = "sent"
STATUS_FOLLOW_UP = "follow_up"
STATUS_CLOSED = "closed"


def _now() -> datetime:
    return datetime.now(timezone.utc)


def next_number(db: Session) -> int:
    top = db.execute(
        select(func.max(SubmissionBatch.number)).where(SubmissionBatch.status != BATCH_CANCELLED)
    ).scalar()
    return (top or 0) + 1


def get_batch(db: Session, number: int) -> SubmissionBatch:
    batch = db.execute(
        select(SubmissionBatch).where(
            SubmissionBatch.number == number, SubmissionBatch.status != BATCH_CANCELLED
        )
    ).scalar_one_or_none()
    if batch is None:
        raise HTTPException(404, "Batch not found")
    return batch


def sent_day(batch: SubmissionBatch) -> date | None:
    """The day a sent batch left MTN: its letter's date, or the day it was marked
    as sent while the letter has none."""
    if batch.status != BATCH_SENT:
        return None
    return batch.mtn_letter_date or follow_up.tehran_day(batch.sent_at)


def last_sent(db: Session) -> SubmissionBatch | None:
    sent = db.execute(select(SubmissionBatch).where(SubmissionBatch.status == BATCH_SENT)).scalars()
    return max(sent, key=lambda b: (sent_day(b) or date.min, b.number), default=None)


# ----- Draft ----------------------------------------------------------------


def _resend_sources(db: Session, village_ids: list[int]) -> dict[int, SubmissionItem]:
    """The superseded sent item each re-sent village points back to."""
    rows = db.execute(
        select(SubmissionItem)
        .where(
            SubmissionItem.village_id.in_(village_ids),
            SubmissionItem.superseded_at.isnot(None),
            SubmissionItem.sent_at.isnot(None),
            SubmissionItem.superseded_by_id.is_(None),
        )
        .order_by(SubmissionItem.superseded_at)
    ).scalars()
    return {item.village_id: item for item in rows}


def create_draft(db: Session, user: User, village_ids: list[int]) -> SubmissionBatch:
    wanted = list(dict.fromkeys(village_ids))
    if not wanted:
        raise HTTPException(400, "Select at least one village")
    available = {v.village_id: v for v in ready.ready_villages(db, user)}
    locked = [vid for vid in wanted if vid not in available]
    if locked:
        raise HTTPException(
            409, f"{len(locked)} of the selected villages are no longer ready. Refresh and try again."
        )
    package.require_packable(db, [available[vid] for vid in wanted])
    batch = SubmissionBatch(number=next_number(db), status=BATCH_DRAFT, created_by=user.id)
    db.add(batch)
    sources = _resend_sources(db, wanted)
    try:
        db.flush()
        for vid in wanted:
            v = available[vid]
            item = SubmissionItem(
                batch_id=batch.id, village_id=vid, site_code=v.site_code,
                site_type=v.site_type, village_code=v.village_code,
                reason=v.reason, source=SOURCE_BATCH,
            )
            db.add(item)
            if v.reason == REASON_RESEND and vid in sources:
                db.flush()
                sources[vid].superseded_by_id = item.id
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Someone else locked some of these villages. Refresh and try again.") from None
    return batch


def _require_status(batch: SubmissionBatch, status: str, message: str) -> None:
    if batch.status != status:
        raise HTTPException(409, message)


def remove_village(db: Session, batch: SubmissionBatch, village_id: int) -> None:
    _require_status(batch, BATCH_DRAFT, "Only a draft can be edited")
    item = db.execute(
        select(SubmissionItem).where(
            SubmissionItem.batch_id == batch.id, SubmissionItem.village_id == village_id
        )
    ).scalar_one_or_none()
    if item is None:
        raise HTTPException(404, "That village is not in this draft")
    _unlink_resend(db, item)
    db.delete(item)
    links.revoke(db, batch)  # a link never opens other villages than it was made for
    db.flush()


def _unlink_resend(db: Session, item: SubmissionItem) -> None:
    """A removed or cancelled re-send frees its source to be re-sent again."""
    db.execute(
        SubmissionItem.__table__.update()
        .where(SubmissionItem.superseded_by_id == item.id)
        .values(superseded_by_id=None)
    )


def cancel(db: Session, batch: SubmissionBatch) -> None:
    _require_status(batch, BATCH_DRAFT, "Only a draft can be cancelled")
    now = _now()
    for item in batch.items:
        _unlink_resend(db, item)
        item.superseded_at = now
    links.revoke(db, batch)
    batch.status = BATCH_CANCELLED
    db.flush()


# ----- Letters --------------------------------------------------------------


def store_letter(db: Session, user: User, filename: str, content: bytes) -> int:
    ext = evidence_store.validate(filename, content)
    if ext not in LETTER_TYPES:
        raise evidence_store.EvidenceError("Attach the letter as a PDF or an image")
    stored = evidence_store.store(db, filename, content)
    row = SubmissionLetterFile(
        sha256=stored["sha256"], stored_path=stored["stored_path"],
        original_filename=evidence_store.safe_filename(filename),
        size_bytes=stored["size_bytes"], uploaded_by=user.id,
    )
    db.add(row)
    db.flush()
    return row.id


def mark_sent(
    db: Session, batch: SubmissionBatch,
    letter_no: str | None = None, letter_date: date | None = None, file_id: int | None = None,
) -> bool:
    """Returns False when the batch was already sent (nothing changed)."""
    if batch.status == BATCH_SENT:
        return False
    _require_status(batch, BATCH_DRAFT, "Only a draft can be sent")
    if not batch.items:
        raise HTTPException(409, "This draft has no villages")
    batch.status = BATCH_SENT
    batch.sent_at = _now()
    batch.mtn_letter_no = (letter_no or "").strip()[:120] or None
    batch.mtn_letter_date = letter_date
    batch.mtn_letter_file_id = file_id or batch.mtn_letter_file_id
    _stamp_items(batch)
    db.flush()
    return True


def _stamp_items(batch: SubmissionBatch) -> None:
    """Every village of the batch went on the batch's day, sent again ones too."""
    for item in batch.items:
        item.sent_at = sent_day(batch)


def add_letter(
    db: Session, batch: SubmissionBatch, kind: str,
    letter_no: str, letter_date: date, file_id: int | None,
) -> None:
    require_letter(batch, kind)
    setattr(batch, f"{kind}_letter_no", (letter_no or "").strip()[:120] or None)
    setattr(batch, f"{kind}_letter_date", letter_date)
    if file_id:
        setattr(batch, f"{kind}_letter_file_id", file_id)
    if kind == MTN_LETTER:
        _stamp_items(batch)
    db.flush()


def require_letter(batch: SubmissionBatch, kind: str) -> None:
    """Letters and their files are added to a sent batch."""
    if kind not in LETTERS:
        raise HTTPException(404, "Unknown letter")
    _require_status(batch, BATCH_SENT, "Mark the batch as sent first")


def set_letter_file(db: Session, batch: SubmissionBatch, kind: str, file_id: int) -> int | None:
    """Returns the file it replaces, which stays stored."""
    require_letter(batch, kind)
    column = f"{kind}_letter_file_id"
    before = getattr(batch, column)
    setattr(batch, column, file_id)
    db.flush()
    return before


def opened_letter_file(db: Session, user: User, file_id: int) -> SubmissionLetterFile:
    """The file for whoever reads Submissions, or whoever may open a site whose
    villages went with that letter (UEP-120). Anything else is a 404."""
    if not allows(user, Area.SUBMISSIONS) and not _on_own_site(db, user, file_id):
        raise HTTPException(404, "File not found")
    return letter_file(db, file_id)


def _on_own_site(db: Session, user: User, file_id: int) -> bool:
    b = SubmissionBatch
    return allows(user, Area.EXPLORER) and db.execute(
        select(SubmissionItem.id)
        .join(b, SubmissionItem.batch_id == b.id)
        .join(Village, SubmissionItem.village_id == Village.id)
        .where(
            or_(*(getattr(b, f"{kind}_letter_file_id") == file_id for kind in LETTERS)),
            follow_up.is_sent(), Village.work_item_id.in_(explorer_work_item_ids(user, db)),
        )
        .limit(1)
    ).first() is not None


def letter_file(db: Session, file_id: int) -> SubmissionLetterFile:
    row = db.get(SubmissionLetterFile, file_id)
    if row is None:
        raise HTTPException(404, "File not found")
    return row


# ----- Reads ----------------------------------------------------------------


def letters_of(batch: SubmissionBatch) -> dict:
    return {
        kind: {
            "no": getattr(batch, f"{kind}_letter_no"),
            "date": getattr(batch, f"{kind}_letter_date"),
            "file_id": getattr(batch, f"{kind}_letter_file_id"),
        }
        for kind in LETTERS
    }


def _named_letters(db: Session, batch: SubmissionBatch) -> dict:
    """The letters with their files' names, for one batch's page."""
    letters = letters_of(batch)
    ids = [v["file_id"] for v in letters.values() if v["file_id"]]
    names = dict(db.execute(
        select(SubmissionLetterFile.id, SubmissionLetterFile.original_filename)
        .where(SubmissionLetterFile.id.in_(ids))
    ).all()) if ids else {}
    named = {kind: {**v, "file_name": names.get(v["file_id"])} for kind, v in letters.items()}
    return {**named, "sent_on": sent_day(batch)}


def display_status(batch: SubmissionBatch, split: dict | None) -> str:
    if batch.status == BATCH_DRAFT:
        return STATUS_DRAFT
    if split and split["follow_up"]:
        return STATUS_FOLLOW_UP
    if split and not split["waiting"] and split["in_mojri"]:
        return STATUS_CLOSED
    return STATUS_SENT


def _item_counts(db: Session, user: User, batch_ids: list[int]) -> dict[int, dict]:
    """Villages and sites per batch, inside the user's scope."""
    if not batch_ids:
        return {}
    stmt = follow_up.item_select(SubmissionItem.batch_id, WorkItem.id).where(
        SubmissionItem.batch_id.in_(batch_ids)
    )
    out: dict[int, dict] = {bid: {"villages": 0, "sites": set()} for bid in batch_ids}
    for batch_id, work_item_id in db.execute(scope.in_scope(stmt, db, user)).all():
        out[batch_id]["villages"] += 1
        out[batch_id]["sites"].add(work_item_id)
    return {bid: {"villages": c["villages"], "sites": len(c["sites"])} for bid, c in out.items()}


def batch_list(db: Session, user: User) -> list[dict]:
    batches = list(
        db.execute(
            select(SubmissionBatch)
            .where(SubmissionBatch.status != BATCH_CANCELLED)
            .order_by(SubmissionBatch.number.desc())
        ).scalars()
    )
    ids = [b.id for b in batches]
    c = follow_up.clock(db)
    splits = follow_up.mojri_split(db, ids, c)
    counts = _item_counts(db, user, ids)
    rows = []
    for b in batches:
        split = splits.get(b.id) if b.status == BATCH_SENT else None
        letters = letters_of(b)
        rows.append({
            "number": b.number, "status": display_status(b, split), "imported": b.imported,
            "mtn_letter_date": b.mtn_letter_date, "letters": {**letters, "sent_on": sent_day(b)},
            "letters_recorded": sum(1 for v in letters.values() if v["no"] or v["date"]),
            "mojri": split, **counts.get(b.id, {"villages": 0, "sites": 0}),
        })
    return rows


def batch_detail(db: Session, user: User, batch: SubmissionBatch) -> dict:
    c = follow_up.clock(db)
    sent_on = sent_day(batch)
    stmt = follow_up.item_select(
        SubmissionItem.id, SubmissionItem.reason, SubmissionItem.superseded_at,
        SubmissionItem.mojri_confirmed_at,
        func.coalesce(follow_up.in_mojri(), False).label("confirmed"),
        func.coalesce(follow_up.late_condition(c), False).label("late"),
        *scope.VILLAGE_COLUMNS,
    ).where(SubmissionItem.batch_id == batch.id)
    rows = db.execute(scope.in_scope(stmt, db, user)).all()
    villages = [_village(r, batch) for r in rows]
    villages.sort(key=lambda v: (v["site_code"] or "", v["village_code"] or ""))
    split = follow_up.mojri_split(db, [batch.id], c).get(batch.id) if batch.status == BATCH_SENT else None
    regions = Counter(v["cra_region"] or "—" for v in villages)
    return {
        "number": batch.number, "status": display_status(batch, split),
        "imported": batch.imported, "sent_at": batch.sent_at,
        "letters": _named_letters(db, batch), "mojri": split,
        "villages_count": len(villages),
        "sites_count": len({v["work_item_id"] for v in villages}),
        "regions": [{"name": k, "count": n} for k, n in regions.most_common()],
        "days_since_sent": (c.today - sent_on).days if sent_on else None,
        "follow_up_days": c.days,
        "excel_filename": package.batch_label(batch.number).excel,
        "villages": villages,
    }


def _village(r, batch: SubmissionBatch) -> dict:
    if batch.status != BATCH_SENT:
        mojri = None
    elif r.superseded_at is not None:
        mojri = "resent"
    elif r.confirmed:
        mojri = "in_mojri"
    elif r.late:
        mojri = "follow_up"
    else:
        mojri = "waiting"
    return {
        "item_id": r.id, "village_id": r.village_id, "village_code": r.village_code,
        "village_name": r.village_name, "work_item_id": r.work_item_id,
        "site_code": r.site_code, "site_type": r.site_type, "province": r.province,
        "cra_region": r.cra_region, "reason": r.reason, "mojri": mojri,
    }


def batch_village_ids(db: Session, batch: SubmissionBatch) -> list[int]:
    return list(
        db.execute(select(SubmissionItem.village_id).where(SubmissionItem.batch_id == batch.id)).scalars()
    )


def active_village_ids(db: Session, village_ids: list[int]) -> set[int]:
    if not village_ids:
        return set()
    return set(
        db.execute(
            select(SubmissionItem.village_id).where(
                SubmissionItem.village_id.in_(village_ids), SubmissionItem.superseded_at.is_(None)
            )
        ).scalars()
    )

