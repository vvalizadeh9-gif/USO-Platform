"""Admin › Reasons (UEP-40): the lists people pick from, kept by the admin.

Three lists. ``dt_send_back`` and ``validation_return`` live in
``workflow_reasons``; rejection categories keep their own table
(``acceptance_rejection_categories``) because each one is a basket.

Rules for all three: no hard delete (``active`` hides one from the pickers),
a rename keeps the row id, order is ``sort``. The decisions still store the
reason's text, so old records keep their wording; the only server-side check
is "note required" for a reason that needs one.
"""
from __future__ import annotations

import re
import unicodedata

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.acceptance_case import (
    BASKET_CONTRACTOR,
    STATE_REJECTED,
    AcceptanceCase,
    AcceptanceRejectionCategory,
)
from app.models.reference import Role, User
from app.models.workflow_reason import REASON_KINDS, WorkflowReason
from app.services.acceptance_cases import transitions

#: The API's kind names (URL) and the table's.
API_KINDS = {"dt-send-back": "dt_send_back", "validation-return": "validation_return"}
NOTE_REQUIRED = "Add a note: this reason needs one."
CODE_MAX = 30


class ReasonError(ValueError):
    """A refused change: ``status`` is the HTTP status to answer with."""

    def __init__(self, message: str, status: int = 422):
        super().__init__(message)
        self.status = status


def kind_of(api_kind: str) -> str:
    kind = API_KINDS.get(api_kind, api_kind)
    if kind not in REASON_KINDS:
        raise ReasonError(f"Unknown list: {api_kind}", status=404)
    return kind


# ----- workflow_reasons ------------------------------------------------------


def reason_dict(r: WorkflowReason) -> dict:
    return {"id": r.id, "kind": r.kind, "label": r.label, "sort": r.sort,
            "active": r.active, "needs_note": r.needs_note}


def list_reasons(db: Session, kind: str, *, active_only: bool = False) -> list[WorkflowReason]:
    stmt = select(WorkflowReason).where(WorkflowReason.kind == kind)
    if active_only:
        stmt = stmt.where(WorkflowReason.active.is_(True))
    return list(db.execute(stmt.order_by(WorkflowReason.sort, WorkflowReason.id)).scalars())


def _clean_label(label: str) -> str:
    text = " ".join((label or "").split())
    if len(text) < 2:
        raise ReasonError("Give the reason a name of at least 2 characters.")
    return text


def _label_taken(db: Session, kind: str, label: str, own_id: int | None = None) -> bool:
    stmt = select(WorkflowReason.id).where(
        WorkflowReason.kind == kind, func.lower(WorkflowReason.label) == label.lower()
    )
    return any(rid != own_id for rid in db.execute(stmt).scalars())


def _next_sort(db: Session, column, *where) -> int:
    top = db.execute(select(func.max(column)).where(*where)).scalar()
    return (top or 0) + 10


def create_reason(db: Session, kind: str, label: str, needs_note: bool = False) -> WorkflowReason:
    label = _clean_label(label)
    if _label_taken(db, kind, label):
        raise ReasonError(f"{label} is already in this list.", status=409)
    row = WorkflowReason(kind=kind, label=label, needs_note=bool(needs_note), active=True,
                         sort=_next_sort(db, WorkflowReason.sort, WorkflowReason.kind == kind))
    db.add(row)
    db.flush()
    return row


def update_reason(db: Session, row: WorkflowReason, changes: dict) -> tuple[dict, dict]:
    """Apply a rename, a switch, a note rule or a new place; returns (old, new)."""
    old = reason_dict(row)
    if "label" in changes and changes["label"] is not None:
        label = _clean_label(changes["label"])
        if _label_taken(db, row.kind, label, row.id):
            raise ReasonError(f"{label} is already in this list.", status=409)
        row.label = label
    for key in ("active", "needs_note", "sort"):
        if changes.get(key) is not None:
            setattr(row, key, changes[key])
    db.flush()
    return old, reason_dict(row)


def note_missing(db: Session, kind: str, text: str | None) -> bool:
    """True when ``text`` is exactly a reason that needs a note, with none
    added (the screens join reason and note as "Reason · note")."""
    value = (text or "").strip().lower()
    if not value:
        return False
    return any(r.needs_note and r.label.lower() == value for r in list_reasons(db, kind))


# ----- rejection categories ---------------------------------------------------


def owner_choices(db: Session) -> list[str]:
    """Who a category's basket may belong to: the village's own contractor, a
    role flagged ``is_category_owner``, or a team role that already owns a
    basket (CpgPso keeps CPG PSO's basket without being a problem-category
    owner). Each team has its own login."""
    owning = select(AcceptanceRejectionCategory.basket_role)
    roles = db.execute(
        select(Role.name)
        .where(Role.is_category_owner.is_(True) | Role.name.in_(owning))
        .order_by(Role.name)
    ).scalars()
    return [BASKET_CONTRACTOR, *roles]


def _check_owner(db: Session, owner: str) -> str:
    if owner not in owner_choices(db):
        raise ReasonError("Choose an owner for this category.")
    return owner


def slug(label: str) -> str:
    text = unicodedata.normalize("NFKD", label).encode("ascii", "ignore").decode()
    text = re.sub(r"[^a-z0-9]+", "_", text.lower()).strip("_")
    return (text or "category")[:CODE_MAX]


def _unique_code(db: Session, label: str) -> str:
    base = slug(label)
    taken = set(db.execute(select(AcceptanceRejectionCategory.code)).scalars())
    code, n = base, 2
    while code in taken:
        suffix = f"_{n}"
        code, n = f"{base[:CODE_MAX - len(suffix)]}{suffix}", n + 1
    return code


def category_dict(c: AcceptanceRejectionCategory, open_cases: int = 0) -> dict:
    return {"id": c.id, "code": c.code, "label": c.label, "basket_role": c.basket_role,
            "sort": c.sort, "active": c.active, "open_cases": open_cases}


def open_case_counts(db: Session) -> dict[int, int]:
    rows = db.execute(
        select(AcceptanceCase.category_id, func.count())
        .where(AcceptanceCase.state == STATE_REJECTED, AcceptanceCase.category_id.is_not(None))
        .group_by(AcceptanceCase.category_id)
    ).all()
    return dict(rows)


def list_categories(db: Session) -> list[AcceptanceRejectionCategory]:
    return list(db.execute(
        select(AcceptanceRejectionCategory).order_by(AcceptanceRejectionCategory.sort,
                                                     AcceptanceRejectionCategory.id)
    ).scalars())


def create_category(db: Session, label: str, owner: str) -> AcceptanceRejectionCategory:
    label = _clean_label(label)[:60]
    owner = _check_owner(db, owner)
    if db.execute(select(AcceptanceRejectionCategory.id).where(
            func.lower(AcceptanceRejectionCategory.label) == label.lower())).first():
        raise ReasonError(f"{label} is already a category.", status=409)
    row = AcceptanceRejectionCategory(
        code=_unique_code(db, label), label=label, basket_role=owner, active=True,
        sort=_next_sort(db, AcceptanceRejectionCategory.sort),
    )
    db.add(row)
    db.flush()
    return row


def update_category(db: Session, row: AcceptanceRejectionCategory, changes: dict, actor: User, *,
                    confirmed: bool = False) -> tuple[dict, dict, list[int]]:
    """Rename, switch, reorder or change the owner. A new owner with open
    villages needs ``confirmed``: they move to the new basket (409 otherwise,
    naming how many). Returns (old, new, moved case ids). The code never changes."""
    old = category_dict(row)
    moved: list[int] = []
    if changes.get("label") is not None:
        label = _clean_label(changes["label"])[:60]
        if db.execute(select(AcceptanceRejectionCategory.id).where(
                func.lower(AcceptanceRejectionCategory.label) == label.lower(),
                AcceptanceRejectionCategory.id != row.id)).first():
            raise ReasonError(f"{label} is already a category.", status=409)
        row.label = label
    for key in ("active", "sort"):
        if changes.get(key) is not None:
            setattr(row, key, changes[key])
    owner = changes.get("basket_role")
    if owner is not None and owner != row.basket_role:
        owner = _check_owner(db, owner)
        cases = list(db.execute(select(AcceptanceCase).where(
            AcceptanceCase.state == STATE_REJECTED, AcceptanceCase.category_id == row.id
        )).scalars())
        if cases and not confirmed:
            raise ReasonError(
                f"{len(cases)} open villages will move to {owner}'s basket. Confirm to move them.",
                status=409,
            )
        row.basket_role = owner
        db.flush()
        for case in cases:
            transitions.change_basket(db, case, actor, row, f"Category owner changed to {owner}")
            moved.append(case.id)
    db.flush()
    return old, category_dict(row), moved

