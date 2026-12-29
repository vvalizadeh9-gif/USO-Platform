"""Admin > People > Assignment owner (UEP-114)."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core import access
from app.core.access import Feature as F, require_access, require_any
from app.core.database import get_db
from app.models.reference import User
from app.services import assignment_owner

router = APIRouter(prefix="/assignment-owner", tags=["assignment-owner"])

CHOOSER = require_access(F.ASSIGNMENT_OWNER, "edit")
READER = require_any((F.HC_ASSIGN, F.DT_ASSIGNMENT))


class CandidateOut(BaseModel):
    id: int
    full_name: str
    provinces: list[str]


class OwnerOut(BaseModel):
    owner_id: int | None
    coordinators: list[CandidateOut]


class OwnerIn(BaseModel):
    #: None: no owner, only the PM assigns. Required, so an empty body is an
    #: error and never removes somebody.
    user_id: int | None


class OwnerNameOut(BaseModel):
    full_name: str | None


@router.get("", response_model=OwnerOut)
def get_owner(db: Session = Depends(get_db), _: User = Depends(CHOOSER)) -> dict:
    return assignment_owner.overview(db)


@router.put("", response_model=OwnerOut)
def put_owner(body: OwnerIn, db: Session = Depends(get_db), user: User = Depends(CHOOSER)) -> dict:
    """Choose the owner, or nobody. The one before stops at once."""
    try:
        assignment_owner.choose(db, body.user_id, user)
    except assignment_owner.NotACoordinator as exc:
        raise HTTPException(422, str(exc)) from None
    db.commit()
    access.invalidate()
    return assignment_owner.overview(db)


@router.get("/name", response_model=OwnerNameOut)
def get_owner_name(db: Session = Depends(get_db), _: User = Depends(READER)) -> dict:
    """Who assigns, for the coordinators who only see the progress."""
    now = assignment_owner.owner(db)
    return {"full_name": now.full_name if now else None}
