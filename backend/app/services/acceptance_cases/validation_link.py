"""What a filed or a confirmed letter does to a case (§5.3).

Called from ``acceptance_letters`` -- the one path every ICT or CRA letter
takes, from Filing or anywhere else:

* a **PM or coordinator**'s letter is decided at once, so the case moves now;
* a **contractor**'s letter is a claim: the case keeps its state and gets a
  comment carrying the filing (its choice, reason and owner). It moves only
  when a coordinator confirms the round in ICT/CRA validation, which approves
  the reason and the owner. Both can be corrected there first, so a contractor
  cannot shift a rejection onto the wrong team;
* a **returned** round leaves the case waiting and records the reason as a
  comment.
"""
from __future__ import annotations

from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.deps import CONTRACTOR
from app.models.acceptance_case import (
    BASKET_CONTRACTOR,
    EVENT_COMMENT,
    STATE_REJECTED,
    AcceptanceCase,
    AcceptanceCaseEvent,
    AcceptanceRejectionCategory,
)
from app.models.acceptance_workflow import AcceptanceSubmission
from app.models.reference import Contractor, User
from app.models.workitem import Village, WorkItem

from . import reasons, rules, transitions
from .owners import owner_name
from .transitions import Letter


@dataclass(frozen=True)
class CaseContext:
    """What the results page adds to a letter: choice, reason, owner, comment."""

    choice: str
    comment: str | None = None
    category_id: int | None = None
    owner_role: str | None = None
    request_id: str | None = None


def _side(village: Village, authority: str) -> str:
    return getattr(village, f"{authority.lower()}_status")


def _claim_reasons(submission: AcceptanceSubmission) -> str | None:
    reasons = [t.comment for t in submission.technologies if t.comment]
    return "; ".join(dict.fromkeys(reasons)) or None


def _category(db: Session, category_id: int | None) -> AcceptanceRejectionCategory | None:
    return db.get(AcceptanceRejectionCategory, category_id) if category_id else None


def _contractor_name(db: Session, village_id: int) -> str | None:
    from .scope import case_contractor

    return db.execute(
        select(Contractor.name)
        .select_from(Village).join(WorkItem, Village.work_item_id == WorkItem.id)
        .join(Contractor, Contractor.id == case_contractor())
        .where(Village.id == village_id)
    ).scalar_one_or_none()


def basket_owner(db: Session, village_id: int, owner_role: str | None) -> str | None:
    """The owner's name for a village's history."""
    return rules.basket_owner(STATE_REJECTED, owner_role, _contractor_name(db, village_id))


def letter_problems(db: Session, user: User, authority: str, village_ids: list[int]) -> dict[int, tuple[str, str]]:
    """Village id -> (code, message) where no letter may be filed now: a
    recovery waits for approval, or (for a contractor) another team owns it."""
    found = db.execute(select(AcceptanceCase).where(
        AcceptanceCase.village_id.in_(village_ids), AcceptanceCase.authority == authority,
        AcceptanceCase.state == STATE_REJECTED,
    )).scalars()
    out: dict[int, tuple[str, str]] = {}
    for case in found:
        if case.recovery_since is not None:
            out[case.village_id] = ("recovery_waits", "A recovery of this village waits in validation")
        elif user.role.name == CONTRACTOR and case.basket_role != BASKET_CONTRACTOR:
            owner = rules.basket_owner(STATE_REJECTED, case.basket_role, None)
            out[case.village_id] = ("other_owner", f"This village is with {owner}")
    return out


def on_filed(db: Session, user: User, authority: str, filed, *, decided: bool,
             letter_number: str, letter_date, ctx: CaseContext | None) -> None:
    """After a letter's rounds are written: ``filed`` is (village, submission)."""
    for village, submission in filed:
        case = transitions.case_for(db, village.id, authority)
        if case is None:
            continue
        letter = Letter(letter_number, letter_date, transitions.first_evidence(db, submission.id))
        text = (ctx.comment if ctx else None) or _claim_reasons(submission)
        request_id = ctx.request_id if ctx else None
        if decided:
            category = _category(db, ctx.category_id if ctx else None)
            owner = _owner_role(category, ctx.owner_role if ctx else None)
            moved = transitions.apply_verdict(
                db, case, user, _side(village, authority), category=category, letter=letter,
                text=text, owner_role=owner, basket_owner=basket_owner(db, village.id, owner),
                request_id=request_id, meta={"submission_id": submission.id},
            )
            if not moved and text:
                # UEP-35: a partial letter leaves the village waiting; its
                # comment and letter still go in the history.
                transitions.comment(db, case, user, text, request_id=request_id,
                                    meta={"submission_id": submission.id}, letter=letter)
            continue
        filing = {"submission_id": submission.id,
                  "choice": ctx.choice if ctx else _choice_of(submission),
                  "category_id": ctx.category_id if ctx else None,
                  "owner_role": ctx.owner_role if ctx else None}
        if text:
            transitions.comment(db, case, user, text, request_id=request_id,
                                meta={"filing": filing}, letter=letter)


def _owner_role(category: AcceptanceRejectionCategory | None, chosen: str | None) -> str | None:
    """The chosen owner, else the reason's own."""
    return chosen or (category.basket_role if category else None)


def _choice_of(submission: AcceptanceSubmission) -> str:
    rejected = any(t.claimed_status == "Rejected" for t in submission.technologies)
    return "rejected" if rejected else "approved"


@dataclass(frozen=True)
class Proposal:
    """The reason and owner a contractor filed a rejection with."""

    category: AcceptanceRejectionCategory
    owner_role: str | None
    comment: str | None

    def out(self) -> dict:
        return {"category": self.category.code, "reason": self.category.label,
                "owner_role": self.owner_role, "owner": owner_name(self.owner_role)}


def proposals(db: Session, submissions: list[tuple[int, int]]) -> dict[int, Proposal]:
    """Submission id -> its proposal; ``submissions`` are (id, village id)."""
    if not submissions:
        return {}
    wanted = {sid for sid, _v in submissions}
    cases = select(AcceptanceCase.id).where(AcceptanceCase.village_id.in_({v for _s, v in submissions}))
    categories = {c.id: c for c in db.execute(select(AcceptanceRejectionCategory)).scalars()}
    out: dict[int, Proposal] = {}
    for event in db.execute(
        select(AcceptanceCaseEvent).where(
            AcceptanceCaseEvent.case_id.in_(cases), AcceptanceCaseEvent.kind == EVENT_COMMENT
        ).order_by(AcceptanceCaseEvent.id)
    ).scalars():
        filing = (event.meta or {}).get("filing") or {}
        category = categories.get(filing.get("category_id"))
        if filing.get("submission_id") in wanted and category is not None:
            out[filing["submission_id"]] = Proposal(
                category, _owner_role(category, filing.get("owner_role")), event.comment)
    return out


@dataclass(frozen=True)
class Correction:
    """What the reviewer sends for a rejected village; empty keeps the filing's."""

    category: str | None = None
    owner_role: str | None = None
    comment: str | None = None


@dataclass(frozen=True)
class Approved:
    """The reason and owner a confirmed rejection gets."""

    category: AcceptanceRejectionCategory | None
    owner_role: str | None
    comment: str | None = None


def approved_reasons(db: Session, reviewer: User, authority: str, submissions: list[AcceptanceSubmission],
                     corrections: dict[int, Correction]) -> dict[int, Approved]:
    """Submission id -> the reason and owner its confirmation approves. Raises
    :class:`reasons.ReasonProblem` (with the submission) for a bad correction."""
    filed = proposals(db, [(s.id, s.village_id) for s in submissions])
    out: dict[int, Approved] = {}
    for submission in (s for s in submissions if _choice_of(s) == "rejected"):
        proposal, asked = filed.get(submission.id), corrections.get(submission.id) or Correction()
        try:
            out[submission.id] = _approved(db, reviewer, authority, proposal, asked)
        except reasons.ReasonProblem as problem:
            problem.submission = submission
            raise
    return out


def _approved(db: Session, reviewer: User, authority: str, filed: Proposal | None, asked: Correction) -> Approved:
    code = asked.category or (filed.category.code if filed else None)
    same_reason = filed is not None and code == filed.category.code
    owner = asked.owner_role or (filed.owner_role if same_reason else None)
    if code is None or (same_reason and owner == filed.owner_role):
        return Approved(filed.category if filed else None, filed.owner_role if filed else None, asked.comment)
    verdict = reasons.choose(db, reviewer, authority, code, owner, asked.comment)
    return Approved(verdict.category, verdict.owner_role, asked.comment)


def on_reviewed(db: Session, reviewer: User, authority: str, submissions, *, returned: bool,
                return_reasons: dict[int, str | None], approved: dict[int, Approved]) -> None:
    """After a coordinator or PM decided contractor rounds in validation."""
    for submission in submissions:
        case = transitions.case_for(db, submission.village_id, authority)
        if case is None:
            continue
        if returned:
            reason = return_reasons.get(submission.id)
            if reason:
                transitions.comment(db, case, reviewer, f"Returned: {reason}",
                                    meta={"returned_submission": submission.id})
            continue
        why = approved.get(submission.id) or Approved(None, None)
        letter = Letter(submission.letter_number, submission.letter_date,
                        transitions.first_evidence(db, submission.id))
        transitions.apply_verdict(
            db, case, reviewer, _side(submission.village, authority), category=why.category,
            letter=letter, text=(why.comment or "").strip() or _claim_reasons(submission),
            owner_role=why.owner_role, basket_owner=basket_owner(db, submission.village_id, why.owner_role),
            meta={"submission_id": submission.id, "filed_by": submission.submitted_by},
        )
