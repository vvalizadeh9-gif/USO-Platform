"""Freezing, reading, noting and reopening Month book months.

A frozen row is written once and never recomputed: :func:`freeze` does
nothing when the row exists. Only :func:`set_note` (the PM note) and
:func:`reopen` (PM, with a reason, keeping the old payload in the history
table) change a frozen month, and both are audited.
"""
from __future__ import annotations

from datetime import date, datetime, timezone

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import audit_actions, jalali
from app.core.deps import PM
from app.models.month_book import SCOPE_COUNTRY, MonthBookSnapshot, MonthBookSnapshotHistory
from app.models.reference import User
from app.services import kpi
from app.services.audit import record_audit
from app.services.month_book import compute as C
from app.services.performance.periods import ShamsiMonth

MODULE, ENTITY = "Insights", "MonthBookSnapshot"
NOTE_MAX = 4000
REASON_MIN = 10


def _now() -> datetime:
    return datetime.now(timezone.utc)


def get(db: Session, month: ShamsiMonth) -> MonthBookSnapshot | None:
    return db.execute(
        select(MonthBookSnapshot).where(
            MonthBookSnapshot.shamsi_year == month.year,
            MonthBookSnapshot.shamsi_month == month.month,
            MonthBookSnapshot.scope_kind == SCOPE_COUNTRY,
            MonthBookSnapshot.scope_key.is_(None),
        )
    ).scalar_one_or_none()


def is_closed(month: ShamsiMonth, today: date) -> bool:
    return month < ShamsiMonth.of(today)


def freeze(db: Session, month: ShamsiMonth, *, backfilled: bool = False,
           src: C.Sources | None = None, today: date | None = None,
           user_id: int | None = None) -> MonthBookSnapshot | None:
    """Write the month's row if it has none. Returns the new row, or None
    when the month was already frozen (idempotent) or has not closed yet.
    The caller commits."""
    today = today or jalali.tehran_today()
    if month < C.FIRST_MONTH or not is_closed(month, today) or get(db, month) is not None:
        return None
    row = MonthBookSnapshot(
        shamsi_year=month.year, shamsi_month=month.month, scope_kind=SCOPE_COUNTRY,
        scope_key=None, frozen_at=_now(), payload=C.compute(db, month, src, today),
        schema_version=C.SCHEMA_VERSION, backfilled=backfilled,
    )
    db.add(row)
    db.flush()
    record_audit(db, user_id=user_id, action=audit_actions.MONTH_BOOK_FROZEN, module=MODULE,
                 entity_type=ENTITY, entity_id=row.id,
                 new_value={"month": month.key, "backfilled": backfilled})
    return row


def freeze_due(db: Session, today: date | None = None) -> str | None:
    """The daily job: freeze the month that has just closed (after 23:59
    Tehran time on its last day). Returns the month frozen, or None."""
    today = today or jalali.tehran_today()
    closed = ShamsiMonth.of(today).previous()
    return closed.key if freeze(db, closed, today=today) is not None else None


def backfill(db: Session, today: date | None = None) -> list[str]:
    """Freeze every closed month from Farvardin 1404 that has no row, from
    today's data, marked ``backfilled``. One load for all of them."""
    today = today or jalali.tehran_today()
    src = C.Sources.load(db, today)
    done = []
    for month in C.months_until(today):
        if freeze(db, month, backfilled=True, src=src, today=today) is not None:
            done.append(month.key)
    return done


# ----- Reading ---------------------------------------------------------------


def parse(text: str) -> ShamsiMonth:
    try:
        month = ShamsiMonth.parse(text)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
    today = jalali.tehran_today()
    if month < C.FIRST_MONTH or month > ShamsiMonth.of(today):
        raise HTTPException(404, "The Month book covers Farvardin 1404 to the running month")
    return month


def _state(row: MonthBookSnapshot | None, month: ShamsiMonth, today: date) -> dict:
    running = month == ShamsiMonth.of(today)
    return {
        "frozen": row is not None,
        "open": running,
        "backfilled": bool(row and row.backfilled),
        "frozen_at": row.frozen_at.isoformat() if row else None,
    }


def view(db: Session, user: User, month: ShamsiMonth) -> dict:
    """One month: its frozen payload, or a live one while it is open (or
    closed but not frozen yet). PM and Viewer."""
    kpi.require_compare(user)
    today = jalali.tehran_today()
    row = get(db, month)
    payload = row.payload if row is not None else C.compute(db, month, today=today)
    return {
        **payload,
        **_state(row, month, today),
        "note": row.note if row else None,
        "note_at": row.note_at.isoformat() if row and row.note_at else None,
        "can_edit": user.role.name == PM,
    }


def strip(db: Session, user: User) -> dict:
    """Every month for the strip: frozen state and the flow per measure.
    Frozen months read their stored tiles; the rest are counted live."""
    kpi.require_compare(user)
    today = jalali.tehran_today()
    rows = {(r.shamsi_year, r.shamsi_month): r for r in db.execute(
        select(MonthBookSnapshot).where(MonthBookSnapshot.scope_kind == SCOPE_COUNTRY,
                                        MonthBookSnapshot.scope_key.is_(None))
    ).scalars()}
    src = None
    months = []
    for month in C.months_until(today):
        row = rows.get((month.year, month.month))
        if row is not None:
            flow = {t["key"]: t["value"] for t in row.payload["tiles"]}
        else:
            src = src or C.Sources.load(db, today)
            flow = C.flows(src, month, today)
        months.append({**C.month_dict(month), **_state(row, month, today), "flow": flow})
    return {
        "measures": [{"key": m.measure.key, "label": m.label, "unit": m.measure.unit} for m in C.MEASURES],
        "months": months,
        "current": ShamsiMonth.of(today).key,
    }


# ----- Changing a frozen month ----------------------------------------------


def _require_pm(user: User) -> None:
    if user.role.name != PM:
        raise HTTPException(403, "Only the PM may change a frozen month")


def _frozen(db: Session, month: ShamsiMonth) -> MonthBookSnapshot:
    row = get(db, month)
    if row is None:
        raise HTTPException(409, "That month is not frozen yet")
    return row


def set_note(db: Session, user: User, month: ShamsiMonth, note: str | None) -> MonthBookSnapshot:
    """The PM note: the only thing in a frozen month anyone can edit."""
    _require_pm(user)
    row = _frozen(db, month)
    text = (note or "").strip() or None
    if text and len(text) > NOTE_MAX:
        raise HTTPException(422, f"The note may be at most {NOTE_MAX} characters")
    old = row.note
    row.note, row.note_by, row.note_at = text, user.id, _now()
    record_audit(db, user_id=user.id, action=audit_actions.MONTH_BOOK_NOTE_CHANGED, module=MODULE,
                 entity_type=ENTITY, entity_id=row.id,
                 old_value={"note": old}, new_value={"month": month.key, "note": text})
    return row


def reopen(db: Session, user: User, month: ShamsiMonth, reason: str) -> MonthBookSnapshot:
    """Recompute a frozen month after a real data correction. The old
    payload goes to the history table; the note is kept."""
    _require_pm(user)
    text = (reason or "").strip()
    if len(text) < REASON_MIN:
        raise HTTPException(422, f"Say why, in at least {REASON_MIN} characters")
    row = _frozen(db, month)
    db.add(MonthBookSnapshotHistory(
        snapshot_id=row.id, frozen_at=row.frozen_at, payload=row.payload,
        schema_version=row.schema_version, backfilled=row.backfilled, reason=text,
        reopened_by=user.id, reopened_at=_now(),
    ))
    old = {"frozen_at": row.frozen_at.isoformat(), "backfilled": row.backfilled}
    row.payload = C.compute(db, month)
    row.schema_version = C.SCHEMA_VERSION
    row.frozen_at = _now()
    row.backfilled = False
    record_audit(db, user_id=user.id, action=audit_actions.MONTH_BOOK_REOPENED, module=MODULE,
                 entity_type=ENTITY, entity_id=row.id, old_value=old,
                 new_value={"month": month.key}, reason=text)
    return row


def history(db: Session, month: ShamsiMonth) -> list[MonthBookSnapshotHistory]:
    row = get(db, month)
    if row is None:
        return []
    return list(db.execute(
        select(MonthBookSnapshotHistory).where(MonthBookSnapshotHistory.snapshot_id == row.id)
        .order_by(MonthBookSnapshotHistory.id)
    ).scalars())
