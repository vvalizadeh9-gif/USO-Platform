"""The only code that changes a case: each move writes its event.

Three states, and the moves between them (§4.2):

    waiting  --approved-->   approved
    waiting  --rejected-->   rejected (with a reason and an owner)
    rejected --recovered-->  rejected (the recovery waits for approval)
             --fixed------>  waiting  (approved: back to the contractor)
             --recovery_returned--> rejected (same owner, days go on)
    rejected --approved/rejected / reason or owner change--> as above
    any      --corrected-->  what the corrected result says (UEP-104)

Entering a state or a new owner's basket restarts ``state_since``; a comment,
a recovery and a new reason with the same owner do not. Callers check who may
do what; these do not.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.acceptance_case import (
    BASKET_CONTRACTOR,
    EVENT_APPROVED,
    EVENT_BASKET_CHANGED,
    EVENT_COMMENT,
    EVENT_CORRECTED,
    EVENT_FIXED,
    EVENT_RECOVERED,
    EVENT_RECOVERY_RETURNED,
    EVENT_REJECTED,
    STATE_APPROVED,
    STATE_REJECTED,
    STATE_WAITING,
    AcceptanceCase,
    AcceptanceCaseEvent,
    AcceptanceRejectionCategory,
)
from app.models.acceptance_workflow import AcceptanceEvidence
from app.models.reference import User

from . import rules


@dataclass(frozen=True)
class Letter:
    no: str | None = None
    day: date | None = None
    evidence_id: int | None = None


def _now() -> datetime:
    return datetime.now(timezone.utc)


def case_for(db: Session, village_id: int, authority: str) -> AcceptanceCase | None:
    return db.execute(
        select(AcceptanceCase).where(
            AcceptanceCase.village_id == village_id, AcceptanceCase.authority == authority
        )
    ).scalar_one_or_none()


def lock(db: Session, case_ids) -> list[AcceptanceCase]:
    """The cases, row-locked in id order until the commit."""
    ids = sorted(set(case_ids))
    if not ids:
        return []
    return list(db.execute(
        select(AcceptanceCase).where(AcceptanceCase.id.in_(ids))
        .order_by(AcceptanceCase.id).with_for_update().execution_options(populate_existing=True)
    ).scalars())


def already_applied(db: Session, user: User, request_id: str | None) -> bool:
    """True when this person's save with this id was applied before."""
    if not request_id:
        return False
    return db.execute(
        select(AcceptanceCaseEvent.id).where(
            AcceptanceCaseEvent.request_id == request_id,
            AcceptanceCaseEvent.actor_user_id == user.id,
        ).limit(1)
    ).first() is not None


def first_evidence(db: Session, submission_id: int | None) -> int | None:
    if submission_id is None:
        return None
    return db.scalar(
        select(AcceptanceEvidence.id).where(AcceptanceEvidence.submission_id == submission_id)
        .order_by(AcceptanceEvidence.id).limit(1)
    )


def _event(db: Session, case: AcceptanceCase, kind: str, actor: User | None, *,
           comment: str | None = None, letter: Letter | None = None,
           category_id: int | None = None, request_id: str | None = None,
           meta: dict | None = None) -> AcceptanceCaseEvent:
    letter = letter or Letter()
    event = AcceptanceCaseEvent(
        case_id=case.id, kind=kind, category_id=category_id, letter_no=letter.no,
        letter_date=letter.day, evidence_id=letter.evidence_id, comment=comment,
        actor_user_id=actor.id if actor else None, meta=meta or None, request_id=request_id,
    )
    db.add(event)
    if comment:
        case.last_comment_at = _now()
    return event


def _enter(case: AcceptanceCase, state: str, basket_role: str | None,
           category_id: int | None, today: date | None = None) -> None:
    case.state = state
    case.basket_role = basket_role
    case.category_id = category_id
    case.state_since = today or rules.tehran_today()
    case.recovery_since = None


def comment(db: Session, case: AcceptanceCase, actor: User, text: str | None, *,
            request_id: str | None = None, meta: dict | None = None,
            letter: Letter | None = None) -> AcceptanceCaseEvent:
    return _event(db, case, EVENT_COMMENT, actor, comment=text, request_id=request_id,
                  meta=meta, letter=letter)


def approve(db: Session, case: AcceptanceCase, actor: User, *, letter: Letter,
            text: str | None, request_id: str | None = None, meta: dict | None = None) -> None:
    _enter(case, STATE_APPROVED, None, None)
    _event(db, case, EVENT_APPROVED, actor, comment=text, letter=letter,
           request_id=request_id, meta=meta)


def reject(db: Session, case: AcceptanceCase, actor: User, *,
           category: AcceptanceRejectionCategory | None, letter: Letter, text: str | None,
           owner_role: str | None = None, basket_owner: str | None = None, request_id: str | None = None,
           meta: dict | None = None) -> None:
    """``owner_role`` is who recovers it; absent, the reason's own owner."""
    owner = owner_role or (category.basket_role if category else None)
    _enter(case, STATE_REJECTED, owner, category.id if category else None)
    _event(db, case, EVENT_REJECTED, actor, comment=text, letter=letter,
           category_id=category.id if category else None, request_id=request_id,
           meta={**(meta or {}), "owner_role": owner, "basket_owner": basket_owner})


def recover(db: Session, case: AcceptanceCase, actor: User, text: str, *,
            request_id: str | None = None, meta: dict | None = None) -> None:
    """The owner says it is fixed. The case stays rejected, with the same owner
    and the same days, until a PM or coordinator approves or sends it back."""
    case.recovery_since = _now()
    _event(db, case, EVENT_RECOVERED, actor, comment=text, category_id=case.category_id,
           request_id=request_id, meta={"owner_role": case.basket_role, **(meta or {})})


def return_recovery(db: Session, case: AcceptanceCase, actor: User, reason: str, *,
                    request_id: str | None = None) -> None:
    """Not recovered: the case is the same owner's work again, days going on."""
    case.recovery_since = None
    _event(db, case, EVENT_RECOVERY_RETURNED, actor, comment=reason, category_id=case.category_id,
           request_id=request_id, meta={"owner_role": case.basket_role})


def fix(db: Session, case: AcceptanceCase, actor: User, text: str | None, *,
        contractor: str | None = None, request_id: str | None = None,
        meta: dict | None = None) -> None:
    """A recovery that counts: the case goes back to the contractor for a
    new letter. Only ``recovery.py`` calls this, so no path skips the approval."""
    previous = case.category_id
    _enter(case, STATE_WAITING, BASKET_CONTRACTOR, None)
    _event(db, case, EVENT_FIXED, actor, comment=text, category_id=previous,
           request_id=request_id, meta={"contractor": contractor, **(meta or {})})


def change_basket(db: Session, case: AcceptanceCase, actor: User,
                  category: AcceptanceRejectionCategory | None, comment: str | None, *,
                  owner_role: str | None = None, basket_owner: str | None = None,
                  request_id: str | None = None) -> bool:
    """A new reason, a new owner, or both. Only a new owner restarts the days
    in the basket. True when the owner changed."""
    owner = owner_role or (category.basket_role if category else None)
    moved = owner != case.basket_role
    old = {"category_id": case.category_id, "basket_role": case.basket_role}
    case.category_id = category.id if category else None
    if moved:
        case.basket_role = owner
        case.state_since = rules.tehran_today()
    _event(db, case, EVENT_BASKET_CHANGED, actor, comment=comment, category_id=case.category_id,
           request_id=request_id,
           meta={"from": old, "owner_role": owner, "owner_changed": moved, "basket_owner": basket_owner})
    return moved


def apply_verdict(db: Session, case: AcceptanceCase, actor: User, side_status: str, *,
                  category: AcceptanceRejectionCategory | None, letter: Letter,
                  text: str | None, owner_role: str | None = None, basket_owner: str | None = None,
                  request_id: str | None = None, meta: dict | None = None) -> bool:
    """Move a case to what the authority's letter now says (the village's side
    status after the round was decided). False when it says neither."""
    if side_status == "Approved":
        approve(db, case, actor, letter=letter, text=text, request_id=request_id, meta=meta)
        return True
    if side_status == "Rejected":
        reject(db, case, actor, category=category, letter=letter, text=text, owner_role=owner_role,
               basket_owner=basket_owner, request_id=request_id, meta=meta)
        return True
    return False


_STATE_OF = {"Approved": STATE_APPROVED, "Rejected": STATE_REJECTED}


def correct(db: Session, case: AcceptanceCase, actor: User, verdict: str, *, category_id: int | None,
            owner_role: str | None, letter: Letter, reason: str, meta: dict,
            request_id: str | None = None) -> None:
    """A recorded result was wrong: the case is where the right one puts it.
    The days restart only when the state or the owner changes."""
    state = _STATE_OF.get(verdict, STATE_WAITING)
    owner = {STATE_WAITING: BASKET_CONTRACTOR, STATE_REJECTED: owner_role}.get(state)
    category = category_id if state == STATE_REJECTED else None
    if (state, owner) != (case.state, case.basket_role):
        _enter(case, state, owner, category)
    case.category_id = category
    event = _event(db, case, EVENT_CORRECTED, actor, comment=reason, letter=letter, category_id=category_id,
                   request_id=request_id, meta={**meta, "owner_role": owner_role})
    # The column's default is cut to the second, so a correction made at once
    # would stand before the result it corrects.
    event.created_at = _now()


def realign(db: Session, case: AcceptanceCase, actor: User, verdict: str, reason: str) -> None:
    """The site is asked for other technologies now, so its letters answer
    more or less than before (UEP-110). Nothing happens where they do not."""
    state = _STATE_OF.get(verdict, STATE_WAITING)
    if state == case.state:
        return
    owner = {STATE_WAITING: BASKET_CONTRACTOR, STATE_REJECTED: case.basket_role}.get(state)
    _enter(case, state, owner, case.category_id if state == STATE_REJECTED else None)
    comment(db, case, actor, reason, meta={"record_correction": True})
