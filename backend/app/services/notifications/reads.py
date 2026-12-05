"""What each person has read in the notification center (UEP-41).

An item is unread when it is newer than ``users.notifications_read_all_at``
and has no ``notification_reads`` row. Stored per user, so the state follows
them to another computer. Rows older than the feed window are pruned on write.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models.notification_read import NotificationRead
from app.models.reference import User

from . import feed

MAX_KEYS = 100


def _aware(at: datetime | None) -> datetime | None:
    if at is None:
        return None
    return at if at.tzinfo else at.replace(tzinfo=timezone.utc)


def read_keys(db: Session, user: User) -> set[str]:
    return set(db.execute(select(NotificationRead.item_key).where(NotificationRead.user_id == user.id)).scalars())


def is_unread(item: feed.Item, read_all_at: datetime | None, keys: set[str]) -> bool:
    if item.key in keys:
        return False
    return read_all_at is None or item.moment > read_all_at


def feed_for(db: Session, user: User, *, unread_only: bool = False, now: datetime | None = None) -> dict:
    """``{items, unread_count}``: the feed with each item's ``unread`` flag."""
    found = feed.items(db, user, now)
    read_all_at = _aware(user.notifications_read_all_at)
    keys = read_keys(db, user)
    rows = [{**i.out(), "unread": is_unread(i, read_all_at, keys)} for i in found]
    unread = sum(r["unread"] for r in rows)
    if unread_only:
        rows = [r for r in rows if r["unread"]]
    return {"items": rows, "unread_count": unread}


def _prune(db: Session, user: User, now: datetime) -> None:
    db.execute(delete(NotificationRead).where(
        NotificationRead.user_id == user.id,
        NotificationRead.read_at < now - timedelta(days=feed.DAYS),
    ))


def mark_read(db: Session, user: User, keys: list[str], now: datetime | None = None) -> None:
    """Mark these items read; already-read keys are left as they are. Caller commits."""
    now = now or datetime.now(timezone.utc)
    _prune(db, user, now)
    have = read_keys(db, user)
    for key in dict.fromkeys(k for k in keys if k and len(k) <= 80):
        if key not in have:
            db.add(NotificationRead(user_id=user.id, item_key=key, read_at=now))


def mark_all_read(db: Session, user: User, now: datetime | None = None) -> None:
    """Everything up to now is read. Caller commits."""
    now = now or datetime.now(timezone.utc)
    user.notifications_read_all_at = now
    _prune(db, user, now)
