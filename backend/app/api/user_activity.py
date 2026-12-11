"""Admin › User activity (UEP-48). PM and Viewer, read only."""
from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.access import Feature as F, require_access
from app.core.database import get_db
from app.models.reference import User
from app.services import user_activity

router = APIRouter(prefix="/admin/activity", tags=["admin"])
READER = require_access(F.USER_ACTIVITY)


@router.get("/summary")
def activity_summary(
    range_: str = Query("7", alias="range", description="today | 7 | 30 | custom"),
    frm: date | None = Query(None, alias="from", description="custom: first day (Gregorian)"),
    to: date | None = Query(None, description="custom: last day; at most 92 days in all"),
    role: str | None = Query(None, max_length=60),
    user_id: int | None = Query(None),
    db: Session = Depends(get_db),
    _: User = Depends(READER),
) -> dict:
    """The tiles, the heatmap (one row per user, one column per Tehran day),
    the quiet users and the days."""
    return user_activity.summary(db, range_, frm, to, role, user_id)


@router.get("/feed")
def activity_feed(
    user_id: int = Query(...),
    day: date = Query(...),
    db: Session = Depends(get_db),
    _: User = Depends(READER),
) -> dict:
    """One user's actions on one day, newest first, in plain words."""
    return user_activity.feed(db, user_id, day)
