"""UEP-37: what changed on my villages since I last looked.

A contractor is accountable for every village of theirs, wherever it sits, and
a team owns the rejections in its basket. Both need to hear when someone else
comments, moves, fixes, approves or returns a case, without opening each
village. This is that feed: the case events on the cases the caller may see,
written by somebody else, newest first. Nothing is stored: "unread" is the
client's own last-seen moment against these timestamps.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.acceptance_case import (
    EVENT_APPROVED,
    EVENT_BASKET_CHANGED,
    EVENT_COMMENT,
    EVENT_FIXED,
    EVENT_REJECTED,
    AcceptanceCaseEvent,
)
from app.models.reference import User

from . import counts, history, scope

FEED_EVENTS = (EVENT_COMMENT, EVENT_APPROVED, EVENT_REJECTED, EVENT_FIXED, EVENT_BASKET_CHANGED)
FEED_ROLES = (scope.KIND_CONTRACTOR, scope.KIND_TEAM)
DAYS = 30
LIMIT = 40

_WORDS = {
    EVENT_APPROVED: "Approved",
    EVENT_FIXED: "Marked fixed",
}


def _text(event: AcceptanceCaseEvent, labels: dict[int, str]) -> str:
    if event.kind == EVENT_COMMENT:
        return event.comment or ""
    label = labels.get(event.category_id) if event.category_id else None
    if event.kind == EVENT_REJECTED:
        return f"Rejected · {label}" if label else "Rejected"
    if event.kind == EVENT_BASKET_CHANGED:
        return f"Moved to {label}" if label else "Basket changed"
    return _WORDS.get(event.kind, event.kind)


def feed(db: Session, user: User, now: datetime | None = None) -> list[dict]:
    """The caller's recent updates; empty for a role that has no basket."""
    kind = scope.viewer_kind(user)
    if kind not in FEED_ROLES:
        return []
    now = now or datetime.now(timezone.utc)
    clock = counts.clock(db)
    load_kind = scope.KIND_CONTRACTOR_READ if kind == scope.KIND_CONTRACTOR else kind
    rows = {r.case_id: r for r in scope.load_cases(db, user, clock, open_only=False, kind=load_kind)}
    if not rows:
        return []
    events = db.execute(
        select(AcceptanceCaseEvent)
        .where(
            AcceptanceCaseEvent.case_id.in_(list(rows)),
            AcceptanceCaseEvent.kind.in_(FEED_EVENTS),
            AcceptanceCaseEvent.created_at >= now - timedelta(days=DAYS),
        )
        .order_by(AcceptanceCaseEvent.created_at.desc(), AcceptanceCaseEvent.id.desc())
    ).scalars().all()
    events = [e for e in events if e.actor_user_id != user.id][:LIMIT]
    names = history._names(db, [e.actor_user_id for e in events if e.actor_user_id])
    labels = history._labels(db)
    out = []
    for e in events:
        r = rows[e.case_id]
        out.append({
            "id": e.id,
            "at": e.created_at.isoformat(),
            "kind": e.kind,
            "text": _text(e, labels),
            "by": names.get(e.actor_user_id),
            "village_id": r.village_id,
            "village": r.village_name or r.village_code,
            "village_code": r.village_code,
            "authority": r.authority,
        })
    return out
