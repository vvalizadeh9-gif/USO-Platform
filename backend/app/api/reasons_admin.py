"""Admin › Reasons (UEP-40): rejection categories, drive test send-back
reasons and validation return reasons.

Writes need feature ``reasons`` at Edit (Admin by default); reads at View (PM
too). Every change writes an audit row with the old and new values. The
pickers read the active rows through their own endpoints, gated by the screen
that uses them.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.core import audit_actions
from app.core.access import VALIDATION_TAB, Feature as F, require_access, require_any
from app.core.database import get_db
from app.models.acceptance_case import AcceptanceRejectionCategory
from app.models.reference import User
from app.models.workflow_reason import DT_SEND_BACK, VALIDATION_RETURN, WorkflowReason
from app.services import workflow_reasons as R
from app.services.acceptance_cases.owners import owner_options
from app.services.audit import record_audit

router = APIRouter(tags=["reasons"])

can_read = require_access(F.REASONS, "view")
can_edit = require_access(F.REASONS, "edit")

LABEL_MAX = 80


class ReasonIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    label: str = Field(min_length=1, max_length=LABEL_MAX)
    needs_note: bool = False


class ReasonPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    label: str | None = Field(None, min_length=1, max_length=LABEL_MAX)
    active: bool | None = None
    needs_note: bool | None = None
    sort: int | None = Field(None, ge=0, le=100000)


class CategoryIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    authority: str = Field(pattern="^(ICT|CRA)$")
    label: str = Field(min_length=1, max_length=60)
    basket_role: str = Field(min_length=1, max_length=50)


class CategoryPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    label: str | None = Field(None, min_length=1, max_length=60)
    basket_role: str | None = Field(None, min_length=1, max_length=50)
    active: bool | None = None
    sort: int | None = Field(None, ge=0, le=100000)
    #: Moving a category's open villages to a new owner needs this.
    confirm_move: bool = False


def _refuse(exc: R.ReasonError) -> HTTPException:
    return HTTPException(exc.status, str(exc))


def _kind(api_kind: str) -> str:
    try:
        return R.kind_of(api_kind)
    except R.ReasonError as exc:
        raise _refuse(exc) from None


def _audit(db: Session, user: User, action: str, entity: str, entity_id: int,
           old: dict | None, new: dict | None) -> None:
    record_audit(db, user_id=user.id, action=action, module="admin", entity_type=entity,
                 entity_id=entity_id, old_value=old, new_value=new)


# ----- Pickers (active only, in order) ---------------------------------------


def _picker(db: Session, kind: str) -> list[dict]:
    return [{"id": r.id, "label": r.label, "needs_note": r.needs_note}
            for r in R.list_reasons(db, kind, active_only=True)]


@router.get("/reasons/dt-send-back")
def dt_send_back_reasons(db: Session = Depends(get_db),
                         _: User = Depends(require_access(F.DT_REVIEW, "view"))) -> list[dict]:
    return _picker(db, DT_SEND_BACK)


@router.get("/reasons/validation-return")
def validation_return_reasons(db: Session = Depends(get_db),
                              _: User = Depends(require_any(tuple(VALIDATION_TAB.values())))) -> list[dict]:
    return _picker(db, VALIDATION_RETURN)


# ----- Rejection categories ---------------------------------------------------
# Declared before /admin/reasons/{kind} so the two paths never collide.


@router.get("/admin/rejection-categories")
def get_categories(db: Session = Depends(get_db), _: User = Depends(can_read)) -> dict:
    open_cases = R.open_case_counts(db)
    return {
        "categories": [R.category_dict(c, open_cases.get(c.id, 0)) for c in R.list_categories(db)],
        "owners": owner_options(),
    }


@router.post("/admin/rejection-categories", status_code=201)
def add_category(payload: CategoryIn, db: Session = Depends(get_db),
                 user: User = Depends(can_edit)) -> dict:
    try:
        row = R.create_category(db, payload.authority, payload.label, payload.basket_role)
    except R.ReasonError as exc:
        raise _refuse(exc) from None
    _audit(db, user, audit_actions.REASON_CREATED, "AcceptanceRejectionCategory", row.id,
           None, R.category_dict(row))
    db.commit()
    return R.category_dict(row)


@router.patch("/admin/rejection-categories/{category_id}")
def edit_category(category_id: int, payload: CategoryPatch, db: Session = Depends(get_db),
                  user: User = Depends(can_edit)) -> dict:
    row = db.get(AcceptanceRejectionCategory, category_id)
    if row is None:
        raise HTTPException(404, "Reason not found")
    try:
        old, new, moved = R.update_category(
            db, row, payload.model_dump(exclude={"confirm_move"}), user, confirmed=payload.confirm_move,
        )
    except R.ReasonError as exc:
        db.rollback()
        raise _refuse(exc) from None
    _audit(db, user, audit_actions.REASON_CHANGED, "AcceptanceRejectionCategory", row.id,
           old, {**new, **({"moved_case_ids": moved} if moved else {})})
    db.commit()
    return {**new, "moved": len(moved)}


# ----- DT send-back and validation return reasons ------------------------------


@router.get("/admin/reasons/{kind}")
def get_reasons(kind: str, db: Session = Depends(get_db), _: User = Depends(can_read)) -> list[dict]:
    return [R.reason_dict(r) for r in R.list_reasons(db, _kind(kind))]


@router.post("/admin/reasons/{kind}", status_code=201)
def add_reason(kind: str, payload: ReasonIn, db: Session = Depends(get_db),
               user: User = Depends(can_edit)) -> dict:
    try:
        row = R.create_reason(db, _kind(kind), payload.label, payload.needs_note)
    except R.ReasonError as exc:
        raise _refuse(exc) from None
    _audit(db, user, audit_actions.REASON_CREATED, "WorkflowReason", row.id, None, R.reason_dict(row))
    db.commit()
    return R.reason_dict(row)


@router.patch("/admin/reasons/{kind}/{reason_id}")
def edit_reason(kind: str, reason_id: int, payload: ReasonPatch, db: Session = Depends(get_db),
                user: User = Depends(can_edit)) -> dict:
    row = db.get(WorkflowReason, reason_id)
    if row is None or row.kind != _kind(kind):
        raise HTTPException(404, "Reason not found")
    try:
        old, new = R.update_reason(db, row, payload.model_dump())
    except R.ReasonError as exc:
        db.rollback()
        raise _refuse(exc) from None
    _audit(db, user, audit_actions.REASON_CHANGED, "WorkflowReason", row.id, old, new)
    db.commit()
    return new
