"""The header notification center (UEP-41): the feed and its read state.

Holds no rules: the feed is ``services/notifications/feed.py`` (derived from
existing records) and the read state ``services/notifications/reads.py``.
A role with no bell (Viewer, regional manager) gets an empty feed.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.reference import User
from app.services.notifications import feed, reads

router = APIRouter(tags=["notifications"])


class ReadIn(BaseModel):
    keys: list[str] = Field(..., max_length=reads.MAX_KEYS)


@router.get("/me/notifications/feed")
def get_feed(
    unread: int = Query(0, ge=0, le=1),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """The last 30 days, newest first, at most 60, with the unread count."""
    out = reads.feed_for(db, user, unread_only=bool(unread))
    out["enabled"] = feed.audience(user) is not None
    return out


@router.post("/me/notifications/read", status_code=204)
def post_read(body: ReadIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> None:
    reads.mark_read(db, user, body.keys)
    db.commit()


@router.post("/me/notifications/read-all", status_code=204)
def post_read_all(db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> None:
    reads.mark_all_read(db, user)
    db.commit()
