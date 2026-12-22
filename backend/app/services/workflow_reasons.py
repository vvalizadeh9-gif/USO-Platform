"""Admin › Reasons (UEP-40): the lists people pick from, kept by the admin.

Three lists. ``dt_send_back`` and ``validation_return`` live in
``workflow_reasons``; rejection reasons keep their own table
(``acceptance_rejection_categories``), a list per authority, because each one
sets who owns the village (UEP-82).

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
    STATE_REJECTED,
    AcceptanceCase,
    AcceptanceRejectionCategory,
)
from app.models.reference import User
from app.models.workflow_reason import REASON_KINDS, WorkflowReason
from app.services.acceptance_cases import transitions
from app.services.acceptance_cases.owners import is_owner, owner_name

#: The API's kind names (URL) and the table's.
API_KINDS = {"dt-send-back": "dt_send_back", "validation-return": "validation_return"}
NOTE_REQUIRED = "Add a note: this reason needs one."
CODE_MAX = 30
AUTHORITIES = ("ICT", "CRA")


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


# ----- rejection reasons ------------------------------------------------------


def _check_owner(owner: str) -> str:
    if not is_owner(owner):
        raise ReasonError("Choose an owner for this reason.")
    return owner


def slug(label: str) -> str:
    text = unicodedata.normalize("NFKD", label).encode("ascii", "ignore").decode()
    text = re.sub(r"[^a-z0-9]+", "_", text.lower()).strip("_")
    return (text or "category")[:CODE_MAX]


def _unique_code(db: Session, authority: str, label: str) -> str:
    base = slug(f"{authority} {label}")
    taken = set(db.execute(select(AcceptanceRejectionCategory.code)).scalars())
    code, n = base, 2
    while code in taken:
        suffix = f"_{n}"
        code, n = f"{base[:CODE_MAX - len(suffix)]}{suffix}", n + 1
    return code


def category_dict(c: AcceptanceRejectionCategory, open_cases: int = 0) -> dict:
    return {"id": c.id, "code": c.code, "authority": c.authority, "label": c.label,
            "basket_role": c.basket_role, "owner": owner_name(c.basket_role),
            "sort": c.sort, "active": c.active, "open_cases": open_cases}


def open_case_counts(db: Session) -> dict[int, int]:
    rows = db.execute(
        select(AcceptanceCase.category_id, func.count())
        .where(AcceptanceCase.state == STATE_REJECTED, AcceptanceCase.category_id.is_not(None))
        .group_by(AcceptanceCase.category_id)
    ).all()
    return dict(rows)


def list_categories(db: Session) -> list[AcceptanceRejectionCategory]:
    """ICT's and CRA's reasons. The ones from before UEP-82, which belong to
    no authority, only name old rejections and are not kept here."""
    return list(db.execute(
        select(AcceptanceRejectionCategory).where(AcceptanceRejectionCategory.authority.is_not(None))
        .order_by(AcceptanceRejectionCategory.authority.desc(), AcceptanceRejectionCategory.sort,
                  AcceptanceRejectionCategory.id)
    ).scalars())


def _check_category_label(db: Session, authority: str | None, label: str, own_id: int | None = None) -> str:
    label = _clean_label(label)[:60]
    taken = db.execute(select(AcceptanceRejectionCategory.id).where(
        AcceptanceRejectionCategory.authority == authority,
        func.lower(AcceptanceRejectionCategory.label) == label.lower())).scalars()
    if any(i != own_id for i in taken):
        raise ReasonError(f"{label} is already a reason of {authority}.", status=409)
    return label


def create_category(db: Session, authority: str, label: str, owner: str) -> AcceptanceRejectionCategory:
    if authority not in AUTHORITIES:
        raise ReasonError("Choose ICT or CRA.")
    label = _check_category_label(db, authority, label)
    row = AcceptanceRejectionCategory(
        code=_unique_code(db, authority, label), authority=authority, label=label,
        basket_role=_check_owner(owner), active=True,
        sort=_next_sort(db, AcceptanceRejectionCategory.sort,
                        AcceptanceRejectionCategory.authority == authority),
    )
    db.add(row)
    db.flush()
    return row


def _cases_by_rule(db: Session, row: AcceptanceRejectionCategory) -> list[AcceptanceCase]:
    """The open villages this reason gave its owner to: not the ones whose
    owner a person chose, nor a recovery that waits for approval."""
    return list(db.execute(select(AcceptanceCase).where(
        AcceptanceCase.state == STATE_REJECTED, AcceptanceCase.category_id == row.id,
        AcceptanceCase.basket_role == row.basket_role, AcceptanceCase.recovery_since.is_(None),
    )).scalars())


def update_category(db: Session, row: AcceptanceRejectionCategory, changes: dict, actor: User, *,
                    confirmed: bool = False) -> tuple[dict, dict, list[int]]:
    """Rename, switch, reorder or change the owner. A new owner with open
    villages needs ``confirmed``: they move to it (409 otherwise, naming how
    many), except the ones whose owner a person chose. Returns (old, new,
    moved case ids). The code never changes."""
    old = category_dict(row)
    moved: list[int] = []
    if changes.get("label") is not None:
        row.label = _check_category_label(db, row.authority, changes["label"], row.id)
    for key in ("active", "sort"):
        if changes.get(key) is not None:
            setattr(row, key, changes[key])
    owner = changes.get("basket_role")
    if owner is not None and owner != row.basket_role:
        cases = _cases_by_rule(db, row)
        name = owner_name(_check_owner(owner))
        if cases and not confirmed:
            raise ReasonError(f"{len(cases)} open villages will move to {name}. Confirm to move them.",
                              status=409)
        row.basket_role = owner
        db.flush()
        for case in cases:
            transitions.change_basket(db, case, actor, row, f"Owner of {row.label} changed to {name}",
                                      owner_role=owner, basket_owner=name)
            moved.append(case.id)
    db.flush()
    return old, category_dict(row), moved

