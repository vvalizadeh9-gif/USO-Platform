"""Insights, Contractors: progress, late work and months of each drive test
contractor (UEP-100). Holds no rules: see ``services/contractor_progress``.
For people who see every contractor: PM, Coordinator and Viewer.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.access import Feature, require_access
from app.core.database import get_db
from app.models.reference import User
from app.services import contractor_progress

router = APIRouter(prefix="/contractor-progress", tags=["contractor-progress"])


@router.get("")
def contractor_progress_page(
    db: Session = Depends(get_db),
    user: User = Depends(require_access(Feature.INSIGHTS_CONTRACTORS)),
) -> dict:
    return contractor_progress.build(db, user)
