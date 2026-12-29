"""Putting a recorded ICT or CRA result right (UEP-104).

A PM (any village) or a coordinator (own provinces) changes the result, the
letter, the reason with its owner, or the comment of a confirmed result, made
in UEP or taken from a CPM file. It counts at once, with no second approval,
and says why. A contractor cannot: they ask the PM by email.

Only the result that counts today can be corrected, and not while something
waits to be checked for the village. The result is changed in place, so every
screen reads the right one; the case keeps one ``corrected`` event with the old
and the new values, and nothing of the past is lost (``village_story``).
"""
from __future__ import annotations

from dataclasses import dataclass, replace
from datetime import date

from sqlalchemy.orm import Session

from app.core import audit_actions, jalali
from app.models.acceptance_case import STATE_WAITING, AcceptanceCase
from app.models.acceptance_workflow import CLAIM_APPROVED, CLAIM_REJECTED, AcceptanceSubmission
from app.models.cpm_acceptance import CpmAcceptanceRecord
from app.models.reference import User
from app.models.workitem import Village
from app.services import acceptance_letters as letters
from app.services import acceptance_workflow as flow
from app.services.audit import record_audit

from . import filed as F
from . import reasons, scope, transitions
from .errors import UpdateError
from .filed import Filed, Notebook, Why
from .owners import owner_name
from .validation_link import basket_owner

CLAIMS = {"approved": CLAIM_APPROVED, "rejected": CLAIM_REJECTED}


@dataclass(frozen=True)
class CorrectionRequest:
    techs: dict[str, str]              # tech -> approved | rejected
    letter_no: str | None
    letter_date: str | None
    reason: str | None                 # why it is corrected
    category: str | None = None        # rejection reason code
    owner: str | None = None
    comment: str | None = None
    request_id: str | None = None


@dataclass(frozen=True)
class ResultValues:
    """What a correction can change, before or after it."""

    techs: dict[str, str]
    letter_no: str | None
    letter_date: date | None
    comment: str | None
    category_id: int | None = None
    category: str | None = None
    owner_role: str | None = None

    @property
    def result(self) -> str:
        said = set(self.techs.values())
        return next((result for result in ("rejected", "waiting") if result in said), "approved")

    def shown(self) -> dict[str, str]:
        """By the name each value has on the page."""
        return {
            **{tech: result.capitalize() for tech, result in self.techs.items()},
            "Why rejected": self.category or "", "Owner": owner_name(self.owner_role) or "",
            "Letter": self.letter_no or "", "Letter date": jalali.format_shamsi(self.letter_date) or "",
            "Comment": self.comment or "",
        }

    def kept(self) -> dict:
        """As the case event keeps it, for the village's story."""
        return {"techs": self.techs, "letter_no": self.letter_no, "comment": self.comment,
                "letter_date": self.letter_date.isoformat() if self.letter_date else None}


# --------------------------------------------------------------------------
# Who may correct what
# --------------------------------------------------------------------------
def may_correct(db: Session, user: User, filed: Filed, book: Notebook) -> bool:
    if user.role.name not in scope.DECIDING_ROLES or filed.status != "confirmed":
        return False
    case = book.cases.get(filed.village_id)
    if case is None or case.recovery_since is not None or book.current.get(filed.village_id) != filed.id:
        return False
    if case.state == STATE_WAITING and filed.has_rejection:
        return False  # recovered since: the village waits for a new letter
    return not F.has_open_round(db, filed.authority, filed.village_id)


# --------------------------------------------------------------------------
# Checks
# --------------------------------------------------------------------------
def _refuse(field: str, code: str, message: str, status: int = 400) -> UpdateError:
    return UpdateError(message, [{"field": field, "code": code, "message": message}], status=status)


def _text(value: str | None) -> str | None:
    return (value or "").strip() or None


def _checked_day(village: Village, asked: str | None, was: date | None) -> date:
    try:
        day = letters.parse_letter_date(asked)
    except ValueError as exc:
        raise _refuse("letter_date", "invalid", str(exc)) from None
    if day is None:
        raise _refuse("letter_date", "missing", "Letter date is missing.")
    # A date that is not touched stays, whatever today's rule says of it.
    problem = letters.letter_date_error(village, day) if day != was else None
    if problem:
        raise _refuse("letter_date", "out_of_range", problem)
    return day


def _verdict(db: Session, user: User, authority: str, req: CorrectionRequest) -> reasons.Verdict:
    if not _text(req.comment):
        raise _refuse("comment", "missing", "Write why it is rejected.")
    try:
        return reasons.choose(db, user, authority, req.category, req.owner, req.comment)
    except reasons.ReasonProblem as problem:
        raise UpdateError(problem.message, [problem.error()]) from None


def _new_values(db: Session, user: User, filed: Filed, village: Village, req: CorrectionRequest) -> ResultValues:
    if set(req.techs) != set(filed.techs) or not set(req.techs.values()) <= set(CLAIMS):
        raise _refuse("techs", "invalid", "Give a result for every technology of the letter.")
    letter_no = letters.normalize_letter_number(req.letter_no)
    if not letter_no:
        raise _refuse("letter_no", "missing", "Letter number is missing.")
    values = ResultValues(
        techs={tech: req.techs[tech] for tech in filed.techs}, letter_no=letter_no,
        letter_date=_checked_day(village, req.letter_date, filed.letter_date), comment=_text(req.comment),
    )
    if values.result == "approved":
        return values
    verdict = _verdict(db, user, filed.authority, req)
    return replace(values, category_id=verdict.category.id, category=verdict.category.label,
                   owner_role=verdict.owner_role)


def _old_values(filed: Filed, book: Notebook) -> ResultValues:
    why: Why | None = book.why(filed)
    return ResultValues(
        techs=filed.techs, letter_no=filed.letter_no, letter_date=filed.letter_date, comment=book.comment(filed),
        category_id=why.category.id if why else None, category=why.category.label if why else None,
        owner_role=why.owner_role if why else None,
    )


def changes_between(old: ResultValues, new: ResultValues) -> list[dict]:
    before, after = old.shown(), new.shown()
    return [{"name": name, "from": before[name], "to": after[name]} for name in after if before[name] != after[name]]


# --------------------------------------------------------------------------
# Writing
# --------------------------------------------------------------------------
def _write_submission(db: Session, submission_id: int, new: ResultValues) -> None:
    submission = db.get(AcceptanceSubmission, submission_id)
    submission.letter_number, submission.letter_date = new.letter_no, new.letter_date
    for tech in submission.technologies:
        tech.claimed_status = CLAIMS[new.techs[tech.technology]]
        tech.comment = new.comment if new.techs[tech.technology] == "rejected" else None
    flow.bump_version(submission)


def _write_record(db: Session, record_id: int, new: ResultValues) -> None:
    record = db.get(CpmAcceptanceRecord, record_id)
    record.techs = {**record.techs, **{tech: CLAIMS[result] for tech, result in new.techs.items()}}
    record.letter_number, record.letter_date, record.comment = new.letter_no, new.letter_date, new.comment


def _move_case(db: Session, user: User, filed: Filed, case: AcceptanceCase, village: Village,
               old: ResultValues, new: ResultValues, changes: list[dict], req: CorrectionRequest) -> None:
    transitions.correct(
        db, case, user, flow.authority_verdict(village, filed.authority), category_id=new.category_id,
        owner_role=new.owner_role, letter=transitions.Letter(new.letter_no, new.letter_date),
        reason=req.reason.strip(), request_id=req.request_id,
        meta={
            "corrected_filing": filed.id, "changes": changes, "comment": new.comment,
            "was": old.result, "result": new.result,
            "basket_owner": basket_owner(db, village.id, new.owner_role) if new.owner_role else None,
            "before": old.kept(),
        },
    )


def correct(db: Session, user: User, filed: Filed, req: CorrectionRequest) -> None:
    """Apply one correction to a result the user may read. Caller commits, or
    rolls back on an error."""
    if user.role.name not in scope.DECIDING_ROLES:
        raise UpdateError("Only a PM or coordinator can correct a result", status=403)
    if transitions.already_applied(db, user, req.request_id):
        return
    if not _text(req.reason):
        raise _refuse("reason", "missing", "Write why it is corrected.")
    flow.lock_villages(db, [filed.village_id])
    case = transitions.case_for(db, filed.village_id, filed.authority)
    if case is not None:
        transitions.lock(db, [case.id])
    filed = F.load(db, [filed.id])[filed.id]
    book = F.read_notes(db, filed.authority, [filed])
    if not may_correct(db, user, filed, book):
        raise UpdateError("This result cannot be corrected now: something newer is on the village", status=409)
    village = db.get(Village, filed.village_id)
    old, new = _old_values(filed, book), _new_values(db, user, filed, village, req)
    changes = changes_between(old, new)
    if not changes:
        raise _refuse("nothing", "unchanged", "Nothing is changed yet")
    if filed.is_cpm:
        _write_record(db, -filed.id, new)
    else:
        _write_submission(db, filed.id, new)
    flow.project_results(village, filed.authority, {t: CLAIMS[r] for t, r in new.techs.items()}, new.letter_date)
    flow.refresh_authority_status(db, village, filed.authority)
    _move_case(db, user, filed, case, village, old, new, changes, req)
    record_audit(
        db, user_id=user.id, action=audit_actions.UPDATED, module="AcceptanceCase",
        entity_type="AcceptanceResult", entity_id=filed.id,
        old_value={c["name"]: c["from"] for c in changes}, new_value={c["name"]: c["to"] for c in changes},
        reason=req.reason.strip(),
    )
    db.flush()

