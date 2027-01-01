"""Admin › User activity (UEP-48). The PM only, read only."""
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
    range_: str = Query("7", alias="range", description="7 | 30 | custom"),
    frm: date | None = Query(None, alias="from", description="custom: first day (Gregorian)"),
    to: date | None = Query(None, description="custom: last day; at most 92 days in all"),
    db: Session = Depends(get_db),
    _: User = Depends(READER),
) -> dict:
    """The heat map: one row per account, one column per Tehran day."""
    return user_activity.summary(db, range_, frm, to)


@router.get("/feed")
def activity_feed(
    user_id: int = Query(...),
    frm: date = Query(..., alias="from"),
    to: date = Query(...),
    db: Session = Depends(get_db),
    _: User = Depends(READER),
) -> dict:
    """One person's actions from one day to another, newest first, in plain words."""
    return user_activity.feed(db, user_id, frm, to)
