"""The ICT and CRA half of a correction: what an authority said of a village.

The result that counts is one filing round (``filed.current_results``), so:

* a wrong result, letter, reason or file is put right **in that round**;
* an answer that was missing gets a round of its own, already confirmed, when
  the village has none or when it came with another letter. A result that only
  the CPM file has gets one too: the CPM history stays what the file said;
* an answer taken back to Waiting leaves its round, and a round with no answer
  left is withdrawn.

Then, as after any decision: ``acceptances`` (which marks the value as decided
in UEP, so a CPM file leaves it alone), the cached status and the case.
"""
from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass, field, replace
from datetime import date, datetime, timezone

from sqlalchemy import select, update
from sqlalchemy.orm import Session, selectinload

from app.models.acceptance_case import (
    STATE_WAITING,
    AcceptanceCase,
    AcceptanceCaseEvent,
    AcceptanceRejectionCategory,
)
from app.models.acceptance_workflow import (
    REVIEW_PENDING,
    REVIEW_VALIDATED,
    REVIEW_WITHDRAWN,
    SOURCE_COORDINATOR,
    AcceptanceEvidence,
    AcceptanceSubmission,
    AcceptanceSubmissionTech,
)
from app.models.reference import User
from app.models.workitem import Village, WorkItem
from app.services import acceptance_letters as letters
from app.services import acceptance_workflow as flow
from app.services import cpm_columns as C
from app.services import evidence_store
from app.services.acceptance_cases import filed as F
from app.services.acceptance_cases import reasons, transitions
from app.services.acceptance_cases.correction import ResultValues, changes_between
from app.services.acceptance_cases.owners import owner_name
from app.services.acceptance_cases.validation_link import basket_owner
from app.services.data_import.columns import NO_LETTER
from app.services.scan_tokens import Scan

from . import uploads
from .changes import Change
from .errors import CorrectionError
from .fields import day_text

APPROVED, REJECTED, WAITING = "Approved", "Rejected", "Waiting"
RESULTS = (APPROVED, REJECTED, WAITING)
PENDING = "Pending"


@dataclass(frozen=True)
class AnswerValues:
    """One authority's answer for one village, as the page shows it."""

    techs: dict[str, str]
    no: str = ""
    date: str = ""
    category: str = ""
    owner: str = ""
    comment: str = ""

    def has(self, result: str) -> bool:
        return result in self.techs.values()


@dataclass(frozen=True)
class FileEdits:
    remove: tuple[int, ...] = ()       # ids of the files the page showed
    add: tuple[str, ...] = ()          # tokens of held uploads

    def __bool__(self) -> bool:
        return bool(self.remove or self.add)


@dataclass
class Side:
    """What UEP holds of one authority for one village."""

    village: Village
    authority: str
    now: AnswerValues
    rounds: list[AcceptanceSubmission]         # confirmed, oldest first
    filed_id: int | None                       # the result that counts; negative for CPM's
    case: AcceptanceCase | None
    waits_for_check: bool

    @property
    def files(self) -> list[AcceptanceEvidence]:
        """The files of the letter that counts."""
        return sorted(self.rounds[-1].evidence, key=lambda e: e.id) if self.rounds else []


# --------------------------------------------------------------------------
# Reading, in bulk
# --------------------------------------------------------------------------
def _techs(village: Village, authority: str) -> dict[str, str]:
    said = {a.technology: getattr(a, f"{authority.lower()}_status") for a in village.acceptances}
    return {t: said[t] if said.get(t) in (APPROVED, REJECTED) else WAITING
            for t in flow.requested_technologies(village)}


def _rounds(db: Session, authority: str, ids: list[int], status: str) -> dict[int, list[AcceptanceSubmission]]:
    s = AcceptanceSubmission
    out: dict[int, list[AcceptanceSubmission]] = defaultdict(list)
    for submission in db.scalars(
        select(s).where(s.village_id.in_(ids), s.authority == authority, s.review_status == status)
        .options(selectinload(s.evidence), selectinload(s.technologies)).order_by(s.round_no, s.id)
    ):
        out[submission.village_id].append(submission)
    return out


def _values(village: Village, authority: str, filed: F.Filed | None, book: F.Notebook) -> AnswerValues:
    now = AnswerValues(_techs(village, authority))
    if filed is not None and set(now.techs.values()) != {WAITING}:
        number = filed.letter_no if filed.letter_no != NO_LETTER else None
        now = replace(now, no=number or "", date=day_text(filed.letter_date))
    if not now.has(REJECTED):
        return now
    case = book.cases.get(village.id)
    category = book.categories.get(case.category_id) if case else None
    return replace(now, category=category.label if category else "", owner=(case.basket_role if case else "") or "",
                   comment=(book.comment(filed) if filed else "") or "")


def load(db: Session, authority: str, villages: Iterable[Village]) -> dict[int, Side]:
    """Every village's side, in a fixed number of queries."""
    villages = list(villages)
    ids = [v.id for v in villages]
    current = F.current_results(db, authority, ids)
    filed = F.load(db, list(current.values()))
    book = F.read_notes(db, authority, list(filed.values()))
    c = AcceptanceCase
    book.cases = {x.village_id: x for x in db.scalars(select(c).where(c.village_id.in_(ids), c.authority == authority))}
    book.categories = book.categories or {x.id: x for x in db.scalars(select(AcceptanceRejectionCategory))}
    confirmed = _rounds(db, authority, ids, REVIEW_VALIDATED)
    pending = _rounds(db, authority, ids, REVIEW_PENDING)
    return {
        v.id: Side(
            village=v, authority=authority, now=_values(v, authority, filed.get(current.get(v.id)), book),
            rounds=confirmed.get(v.id, []), filed_id=current.get(v.id), case=book.cases.get(v.id),
            waits_for_check=v.id in pending or bool(book.cases.get(v.id) and book.cases[v.id].recovery_since),
        )
        for v in villages
    }


# --------------------------------------------------------------------------
# Checks
# --------------------------------------------------------------------------
@dataclass(frozen=True)
class _Plan:
    """A checked correction of one side."""

    side: Side
    target: AnswerValues
    day: date | None = None
    category: AcceptanceRejectionCategory | None = None
    files: FileEdits = field(default_factory=FileEdits)

    @property
    def changed(self) -> dict[str, str]:
        return {t: r for t, r in self.target.techs.items() if r != self.side.now.techs[t]}

    @property
    def decided(self) -> dict[str, str]:
        return {t: r for t, r in self.target.techs.items() if r != WAITING}

    @property
    def new_letter(self) -> bool:
        return (self.target.no, self.target.date) != (self.side.now.no, self.side.now.date)


def _stop(side: Side, message: str, status: int = 422) -> CorrectionError:
    return CorrectionError(f"{side.authority}, village {side.village.village_code}: {message}", status)


def _wanted(side: Side, asked: AnswerValues) -> AnswerValues:
    """``asked`` completed with today's values; what no longer applies is empty."""
    if not set(asked.techs) <= set(side.now.techs) or not set(asked.techs.values()) <= set(RESULTS):
        raise _stop(side, "pick a result for the technologies of the site.")
    target = replace(asked, techs={**side.now.techs, **asked.techs},
                     no=letters.normalize_letter_number(asked.no) or "")
    if set(target.techs.values()) == {WAITING}:
        return AnswerValues(target.techs)
    return target if target.has(REJECTED) else replace(target, category="", owner="", comment="")


def _letter_day(side: Side, target: AnswerValues) -> date:
    try:
        day = letters.parse_letter_date(target.date)
    except ValueError as exc:
        raise _stop(side, str(exc)) from None
    if day is None:
        raise _stop(side, "write the letter date.")
    # A date that is not touched stays, whatever today's rule says of it.
    problem = letters.letter_date_error(side.village, day) if day_text(day) != side.now.date else None
    if problem:
        raise _stop(side, problem)
    return day


def _category(db: Session, user: User, side: Side, target: AnswerValues) -> AcceptanceRejectionCategory:
    if side.case is not None and side.case.category and side.case.category.label == target.category:
        found = side.case.category  # one that was retired since stays where it is
    else:
        found = next((c for c in reasons.list_active(db, side.authority) if c.label == target.category), None)
    if found is None:
        raise _stop(side, "pick why it is rejected.")
    if not target.comment.strip():
        raise _stop(side, "write why it is rejected.")
    try:
        reasons.owner_for(user, found, target.owner)
    except reasons.ReasonProblem as problem:
        raise _stop(side, problem.message) from None
    return found


def _checked(db: Session, user: User, side: Side, asked: AnswerValues, files: FileEdits) -> _Plan | None:
    """The plan, or None when nothing would change."""
    if not side.now.techs:
        raise _stop(side, "the site has no technology. Correct it in the Site tab first.")
    target = _wanted(side, asked)
    if target == side.now and not files:
        return None
    if C.normalize_dt_status(side.village.work_item.dt_status) != C.DT_STATUS_DONE:
        raise _stop(side, "it starts after the drive test is done.")
    if side.waits_for_check:
        raise _stop(side, "something waits to be checked in Validation. Decide that first.", 409)
    plan = _Plan(side, target, files=files)
    if not plan.decided:
        return plan
    if not target.no:
        raise _stop(side, "write the letter number.")
    plan = replace(plan, day=_letter_day(side, target))
    return replace(plan, category=_category(db, user, side, target)) if target.has(REJECTED) else plan


# --------------------------------------------------------------------------
# Writing the rounds
# --------------------------------------------------------------------------
def _claim(plan: _Plan, tech: str) -> AcceptanceSubmissionTech:
    result = plan.target.techs[tech]
    return AcceptanceSubmissionTech(technology=tech, claimed_status=result,
                                    comment=plan.target.comment if result == REJECTED else None)


def _new_round(db: Session, user: User, plan: _Plan, techs: Iterable[str]) -> AcceptanceSubmission:
    village, authority = plan.side.village, plan.side.authority
    now = datetime.now(timezone.utc)
    submission = AcceptanceSubmission(
        village_id=village.id, authority=authority, round_no=flow._next_round(db, village.id, authority),
        letter_number=plan.target.no, letter_date=plan.day, source=SOURCE_COORDINATOR,
        review_status=REVIEW_VALIDATED, submitted_by=user.id, submitted_at=now, reviewed_by=user.id,
        reviewed_at=now, version=1,
    )
    submission.technologies = [_claim(plan, t) for t in techs]
    submission.village = village
    db.add(submission)
    return submission


def _take_back(plan: _Plan) -> list[AcceptanceSubmission]:
    """Drop the answers that wait again. Returns the rounds that still count."""
    waits = {t for t, r in plan.changed.items() if r == WAITING}
    left = []
    for submission in plan.side.rounds:
        gone = [t for t in submission.technologies if t.technology in waits]
        if gone and len(gone) == len(submission.technologies):
            submission.review_status = REVIEW_WITHDRAWN
            flow.bump_version(submission)
            continue
        for tech in gone:
            submission.technologies.remove(tech)
        left.append(submission)
    return left


def _put_right(plan: _Plan, submission: AcceptanceSubmission) -> None:
    """The round that counts, in place."""
    submission.letter_number, submission.letter_date = plan.target.no, plan.day
    held = {t.technology: t for t in submission.technologies}
    for tech in plan.changed.keys() & plan.decided.keys() - held.keys():
        submission.technologies.append(_claim(plan, tech))
    for tech, claim in held.items():
        if tech not in plan.target.techs:
            continue  # the site is no longer asked for it
        right = _claim(plan, tech)
        claim.claimed_status, claim.comment = right.claimed_status, right.comment
    flow.bump_version(submission)


def _write_rounds(db: Session, user: User, plan: _Plan) -> tuple[AcceptanceSubmission | None, bool]:
    """The round that counts from now on, and whether it is a new one."""
    left = _take_back(plan)
    if not plan.decided:
        return None, False
    if not left:
        return _new_round(db, user, plan, plan.decided), True
    answered = [t for t in plan.changed if plan.side.now.techs[t] == WAITING]
    if answered and plan.new_letter:
        return _new_round(db, user, plan, plan.changed.keys() & plan.decided.keys()), True
    _put_right(plan, left[-1])
    return left[-1], False


# --------------------------------------------------------------------------
# Files
# --------------------------------------------------------------------------
def _same_letter(db: Session, submission: AcceptanceSubmission) -> list[AcceptanceSubmission]:
    """The rounds of the site's other villages on the same letter: the page
    shows a letter's files once for the whole site."""
    s = AcceptanceSubmission
    return list(db.scalars(
        select(s).join(Village, Village.id == s.village_id)
        .where(Village.work_item_id == submission.village.work_item_id, s.authority == submission.authority,
               s.letter_number == submission.letter_number, s.review_status == REVIEW_VALIDATED,
               s.id != submission.id)
    ))


def _drop_files(db: Session, submission: AcceptanceSubmission, digests: set[str]) -> None:
    gone = [e for e in submission.evidence if e.sha256 in digests]
    if not gone:
        return
    e = AcceptanceCaseEvent
    db.execute(update(e).where(e.evidence_id.in_([x.id for x in gone])).values(evidence_id=None))
    for record in gone:
        submission.evidence.remove(record)


def _add_files(user: User, submission: AcceptanceSubmission, scans: list[Scan]) -> None:
    held = {e.sha256 for e in submission.evidence}
    for scan in scans:
        if scan.sha256 in held:
            continue
        submission.evidence.append(AcceptanceEvidence(
            sha256=scan.sha256, stored_path=scan.stored_path, original_filename=scan.filename,
            content_type=scan.content_type, size_bytes=scan.size_bytes, uploaded_by=user.id,
            uploaded_at=datetime.now(timezone.utc)))


def _names(files: Iterable[AcceptanceEvidence]) -> str:
    return ", ".join(sorted(f.original_filename for f in files))


def _write_files(db: Session, user: User, plan: _Plan, submission: AcceptanceSubmission,
                 removed: set[str]) -> None:
    scans = [uploads.take(user, token) for token in plan.files.add]
    db.flush()
    letter = [submission] if plan.new_letter else [submission, *_same_letter(db, submission)]
    for each in letter:
        _drop_files(db, each, removed)
        _add_files(user, each, scans)
    if len(submission.evidence) > evidence_store.MAX_FILES_PER_SUBMISSION:
        raise _stop(plan.side, f"a letter takes up to {evidence_store.MAX_FILES_PER_SUBMISSION} files.")


# --------------------------------------------------------------------------
# After the round
# --------------------------------------------------------------------------
def _project(plan: _Plan, submission: AcceptanceSubmission | None) -> None:
    side = plan.side
    if submission is not None:
        flow.project_results(side.village, side.authority,
                             {t.technology: t.claimed_status for t in submission.technologies}, plan.day)
    waits = {t: PENDING for t, r in plan.changed.items() if r == WAITING}
    if waits:
        flow.project_results(side.village, side.authority, waits, None)


def _told(values: AnswerValues, day: date | None, category_id: int | None) -> ResultValues:
    """In the words of the acceptance history."""
    return ResultValues(
        techs={t: r.lower() for t, r in values.techs.items()}, letter_no=values.no or None, letter_date=day,
        comment=values.comment or None, category_id=category_id, category=values.category or None,
        owner_role=values.owner or None)


def _was_day(side: Side) -> date | None:
    try:
        return letters.parse_letter_date(side.now.date) if side.now.date else None
    except ValueError:
        return None


def _move_case(db: Session, user: User, plan: _Plan, submission: AcceptanceSubmission | None, is_new: bool,
               reason: str) -> None:
    side, case = plan.side, plan.side.case
    if case is None:
        return
    verdict = flow.authority_verdict(side.village, side.authority)
    letter = transitions.Letter(plan.target.no or None, plan.day)
    owner = plan.target.owner or None
    named = basket_owner(db, side.village.id, owner) if owner else None
    if is_new and case.state == STATE_WAITING:  # answered for the first time
        transitions.apply_verdict(
            db, case, user, verdict, category=plan.category, letter=letter, text=plan.target.comment or None,
            owner_role=owner, basket_owner=named, meta={"submission_id": submission.id, "record_correction": True})
        return
    old = _told(side.now, _was_day(side), case.category_id)
    new = _told(plan.target, plan.day, plan.category.id if plan.category else None)
    transitions.correct(
        db, case, user, verdict, category_id=new.category_id, owner_role=owner, letter=letter, reason=reason,
        meta={"corrected_filing": submission.id if submission else side.filed_id, "record_correction": True,
              "changes": changes_between(old, new), "comment": new.comment, "was": old.result,
              "result": new.result, "basket_owner": named, "before": old.kept()})


def _say(techs: dict[str, str]) -> str:
    return next(iter(techs.values())) if len(set(techs.values())) == 1 else ", ".join(f"{t} {r}" for t, r in techs.items())


def _changes(plan: _Plan, files_before: str, files_after: str) -> list[Change]:
    side, now, new = plan.side, plan.side.now, plan.target
    rows = (
        ("", _say(now.techs), _say(new.techs)), ("letter", now.no, new.no), ("letter date", now.date, new.date),
        ("reason", now.category, new.category), ("owner", owner_name(now.owner or None) or "", owner_name(new.owner or None) or ""),
        ("comment", now.comment, new.comment), ("files", files_before, files_after),
    )
    return [Change(f"{side.authority}{f' {what}' if what else ''}, {side.village.village_code}", was, to, side.village.id)
            for what, was, to in rows if was != to]


def apply(db: Session, user: User, side: Side, asked: AnswerValues, files: FileEdits, reason: str) -> list[Change]:
    """Put one side right. Caller holds the village's lock and commits."""
    plan = _checked(db, user, side, asked, files)
    if plan is None:
        return []
    files_before = _names(side.files)
    removed = {e.sha256 for e in side.files if e.id in files.remove}
    submission, is_new = _write_rounds(db, user, plan)
    if files.add and submission is None:
        raise _stop(side, "a village that waits has no letter to attach files to.")
    if files and submission is not None:
        _write_files(db, user, plan, submission, removed)
    db.flush()
    _project(plan, submission)
    flow.refresh_authority_status(db, side.village, side.authority)
    if plan.target != side.now:
        _move_case(db, user, plan, submission, is_new, reason)
    db.flush()
    return _changes(plan, files_before, _names(submission.evidence) if submission else "")


def realign_cases(db: Session, user: User, work_items: Iterable[WorkItem], reason: str) -> None:
    """The site's technology changed, and with it what its villages wait for."""
    villages = {v.id: v for wi in work_items for v in wi.villages if v.deleted_at is None}
    flow.recompute_authority_statuses(db, villages.values())
    db.flush()
    c = AcceptanceCase
    for case in db.scalars(select(c).where(c.village_id.in_(villages), c.recovery_since.is_(None))):
        transitions.realign(db, case, user, flow.authority_verdict(villages[case.village_id], case.authority), reason)
