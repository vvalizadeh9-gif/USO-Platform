"""Which reason and which owner a rejection gets (UEP-82 §1).

One rule for every path that rejects a village or changes its reason: a
letter, a correction in validation, "Reason and owner" and the data import.

* A reason belongs to one authority; the other authority's is refused.
* The reason brings its owner. Only the PM and coordinators choose another.
* "Other" has no owner of its own: whoever picks it picks the owner.
* "Other", or an owner that differs from the reason's, needs a comment.
"""
from __future__ import annotations

from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.acceptance_case import AcceptanceRejectionCategory
from app.models.acceptance_workflow import AcceptanceSubmission
from app.models.reference import User

from .owners import is_owner
from .scope import DECIDING_ROLES


@dataclass(frozen=True)
class Verdict:
    """A reason with the owner it goes to."""

    category: AcceptanceRejectionCategory
    owner_role: str


class ReasonProblem(Exception):
    """``field`` is the form field at fault; ``code`` and message say why."""

    def __init__(self, field: str, code: str, message: str):
        super().__init__(message)
        self.field, self.code, self.message = field, code, message
        #: The filing the problem is on, where there is one (validation).
        self.submission: AcceptanceSubmission | None = None

    def error(self, village_id: int | None = None) -> dict:
        out = {"field": self.field, "code": self.code, "message": self.message}
        return {**out, "village_id": village_id} if village_id else out


def find(db: Session, authority: str, code: str | None) -> AcceptanceRejectionCategory:
    """An active reason of ``authority`` by its code."""
    if not code:
        raise ReasonProblem("category", "missing", "Pick a reason.")
    found = db.execute(
        select(AcceptanceRejectionCategory).where(
            AcceptanceRejectionCategory.code == code,
            AcceptanceRejectionCategory.authority == authority,
            AcceptanceRejectionCategory.active.is_(True),
        )
    ).scalar_one_or_none()
    if found is None:
        raise ReasonProblem("category", "invalid", f"This is not a reason of {authority}.")
    return found


def list_active(db: Session, authority: str | None = None) -> list[AcceptanceRejectionCategory]:
    stmt = select(AcceptanceRejectionCategory).where(
        AcceptanceRejectionCategory.active.is_(True), AcceptanceRejectionCategory.authority.is_not(None))
    if authority:
        stmt = stmt.where(AcceptanceRejectionCategory.authority == authority)
    return list(db.execute(stmt.order_by(AcceptanceRejectionCategory.sort, AcceptanceRejectionCategory.id)).scalars())


def may_choose_owner(user: User) -> bool:
    return user.role.name in DECIDING_ROLES


def needs_comment(category: AcceptanceRejectionCategory, owner_role: str) -> bool:
    return category.basket_role is None or category.basket_role != owner_role


def owner_for(user: User, category: AcceptanceRejectionCategory, asked: str | None) -> str:
    """The owner this user's choice gives: the reason's own, unless the reason
    has none or the user may choose another."""
    if asked and not is_owner(asked):
        raise ReasonProblem("owner", "invalid", "Pick an owner from the list.")
    if category.basket_role is not None and not may_choose_owner(user):
        return category.basket_role
    owner = asked or category.basket_role
    if owner is None:
        raise ReasonProblem("owner", "missing", "Pick an owner.")
    return owner


def choose(db: Session, user: User, authority: str, code: str | None, owner: str | None,
           comment: str | None) -> Verdict:
    """The checked reason and owner, or a :class:`ReasonProblem`."""
    category = find(db, authority, code)
    owner_role = owner_for(user, category, owner)
    if needs_comment(category, owner_role) and not (comment or "").strip():
        raise ReasonProblem("comment", "missing", "Write the reason in the comment.")
    return Verdict(category, owner_role)
