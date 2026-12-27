"""One result as the History tab reads it, wherever it came from (UEP-104).

A result is a filing round made in UEP (``AcceptanceSubmission``) or one a CPM
file gave (``CpmAcceptanceRecord``). :class:`Filed` is what the two share. Its
``id`` is the submission's own; a CPM record's is negative, so one number names
either kind in the API.

:class:`Notebook` holds what the case events add to results: the comment, the
reason with its owner, and the corrections.
"""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.acceptance_case import (
    EVENT_CORRECTED,
    EVENT_REJECTED,
    STATE_REJECTED,
    AcceptanceCase,
    AcceptanceCaseEvent,
    AcceptanceRejectionCategory,
)
from app.models.acceptance_workflow import (
    CLAIM_APPROVED,
    CLAIM_REJECTED,
    REVIEW_PENDING,
    REVIEW_RETURNED,
    REVIEW_VALIDATED,
    REVIEW_WITHDRAWN,
    SOURCE_COORDINATOR,
    AcceptanceSubmission,
)
from app.models.cpm_acceptance import CpmAcceptanceRecord
from app.models.reference import User

from . import scope
from .owners import owner_name
from .validation_link import Proposal, proposals

SOURCE_CPM, SOURCE_UEP = "cpm", "uep"
CPM_FILE = "CPM file"
STATUS_OF = {REVIEW_PENDING: "waiting", REVIEW_VALIDATED: "confirmed", REVIEW_RETURNED: "returned"}
#: "approved" / "rejected" on the page, by the stored word.
RESULTS = {CLAIM_APPROVED: "approved", CLAIM_REJECTED: "rejected"}


@dataclass(frozen=True)
class Filed:
    id: int
    village_id: int
    authority: str
    at: datetime
    techs: dict[str, str]                 # tech -> approved | rejected
    letter_no: str | None
    letter_date: date | None
    #: What the row itself carries; :meth:`Notebook.comment` has the rest.
    comment: str | None
    status: str = "confirmed"
    round_no: int | None = None
    filed_by: int | None = None
    by_staff: bool = False
    reviewed_by: int | None = None
    reviewed_at: datetime | None = None
    review_comment: str | None = None

    @property
    def is_cpm(self) -> bool:
        return self.id < 0

    @property
    def source(self) -> str:
        return SOURCE_CPM if self.is_cpm else SOURCE_UEP

    @property
    def has_rejection(self) -> bool:
        return "rejected" in self.techs.values()


def utc(at: datetime) -> datetime:
    """SQLite gives naive moments; both kinds are compared here."""
    return at if at.tzinfo else at.replace(tzinfo=timezone.utc)


def of_submission(sub: AcceptanceSubmission) -> Filed:
    techs = sorted(sub.technologies, key=lambda t: t.technology)
    return Filed(
        id=sub.id, village_id=sub.village_id, authority=sub.authority, at=utc(sub.submitted_at),
        techs={t.technology: RESULTS.get(t.claimed_status, "rejected") for t in techs},
        letter_no=sub.letter_number, letter_date=sub.letter_date,
        comment=next((t.comment for t in techs if t.comment), None),
        status=STATUS_OF.get(sub.review_status, "waiting"), round_no=sub.round_no,
        filed_by=sub.submitted_by, by_staff=sub.source == SOURCE_COORDINATOR,
        reviewed_by=sub.reviewed_by, reviewed_at=sub.reviewed_at, review_comment=sub.review_comment,
    )


def of_record(record: CpmAcceptanceRecord) -> Filed:
    return Filed(
        id=-record.id, village_id=record.village_id, authority=record.authority, at=utc(record.recorded_at),
        techs={tech: RESULTS[said] for tech, said in sorted(record.techs.items()) if said in RESULTS},
        letter_no=record.letter_number, letter_date=record.letter_date, comment=record.comment,
    )


def load(db: Session, ids: list[int]) -> dict[int, Filed]:
    """The results with these ids, of either kind."""
    s = AcceptanceSubmission
    subs = select(s).where(s.id.in_([i for i in ids if i > 0]), s.review_status != REVIEW_WITHDRAWN)
    records = select(CpmAcceptanceRecord).where(CpmAcceptanceRecord.id.in_([-i for i in ids if i < 0]))
    found = [*map(of_submission, db.scalars(subs)), *map(of_record, db.scalars(records))]
    return {f.id: f for f in found}


def readable(db: Session, user: User, filing_id: int) -> Filed | None:
    """One result of a village this user may read; None for any other."""
    filed = load(db, [filing_id]).get(filing_id)
    if filed is None:
        return None
    allowed = scope.readable_villages(db, user).where(AcceptanceCase.village_id == filed.village_id)
    return filed if db.execute(allowed.limit(1)).first() else None


def current_results(db: Session, authority: str, village_ids: list[int]) -> dict[int, int]:
    """Village id -> the result that counts today: its latest confirmed filing,
    else what the latest CPM file says, when that is a result."""
    r, s = CpmAcceptanceRecord, AcceptanceSubmission
    out: dict[int, int] = {}
    for record_id, village_id, decided in db.execute(
        select(r.id, r.village_id, r.decided).where(r.village_id.in_(village_ids), r.authority == authority)
        .order_by(r.recorded_at, r.id)
    ):
        out[village_id] = -record_id if decided else 0
    for submission_id, village_id in db.execute(
        select(s.id, s.village_id).where(
            s.village_id.in_(village_ids), s.authority == authority, s.review_status == REVIEW_VALIDATED)
        .order_by(s.round_no, s.id)
    ):
        out[village_id] = submission_id
    return {village_id: found for village_id, found in out.items() if found}


def has_open_round(db: Session, authority: str, village_id: int) -> bool:
    s = AcceptanceSubmission
    return db.scalar(select(s.id).where(
        s.village_id == village_id, s.authority == authority, s.review_status == REVIEW_PENDING,
    ).limit(1)) is not None


def rounds_of(db: Session, authority: str, village_id: int) -> list[Filed]:
    """The village's filing rounds in UEP, oldest first."""
    s = AcceptanceSubmission
    return [of_submission(sub) for sub in db.scalars(
        select(s).where(s.village_id == village_id, s.authority == authority, s.review_status != REVIEW_WITHDRAWN)
        .order_by(s.round_no, s.submitted_at, s.id))]


# --------------------------------------------------------------------------
# What the case events say about results
# --------------------------------------------------------------------------
@dataclass(frozen=True)
class Why:
    """A rejection's reason and owner."""

    category: AcceptanceRejectionCategory
    owner_role: str | None
    owner: str | None

    def out(self) -> dict:
        return {"reason": self.category.label, "owner": self.owner}


def filing_of(event: AcceptanceCaseEvent) -> int | None:
    """The result an event is about, filed, decided or corrected."""
    meta = event.meta or {}
    return meta.get("corrected_filing") or meta.get("submission_id") or (meta.get("filing") or {}).get("submission_id")


@dataclass
class Notebook:
    """The comments, reasons and corrections of a set of results, read once."""

    cases: dict[int, AcceptanceCase] = field(default_factory=dict)      # by village
    events: dict[int, list[AcceptanceCaseEvent]] = field(default_factory=lambda: defaultdict(list))
    current: dict[int, int] = field(default_factory=dict)
    proposed: dict[int, Proposal] = field(default_factory=dict)
    categories: dict[int, AcceptanceRejectionCategory] = field(default_factory=dict)

    def corrections(self, filing_id: int) -> list[AcceptanceCaseEvent]:
        return [e for e in self.events[filing_id] if e.kind == EVENT_CORRECTED]

    def comment(self, filed: Filed) -> str | None:
        """What was written with the result: as corrected, else as filed."""
        corrected = self.corrections(filed.id)
        if corrected:
            return corrected[-1].meta.get("comment")
        return next((e.comment for e in self.events[filed.id] if e.comment), None) or filed.comment

    def why(self, filed: Filed) -> Why | None:
        """As the village's case has it now for the result that counts, else
        as it was corrected, decided or filed."""
        if not filed.has_rejection:
            return None
        case = self.cases.get(filed.village_id)
        if case is not None and case.state == STATE_REJECTED and self.current.get(filed.village_id) == filed.id:
            return self._why(case.category_id, case.basket_role)
        decided = [e for e in self.events[filed.id] if e.kind in (EVENT_REJECTED, EVENT_CORRECTED) and e.category_id]
        if decided:
            meta = decided[-1].meta or {}
            return self._why(decided[-1].category_id, meta.get("owner_role"), meta.get("basket_owner"))
        proposal = self.proposed.get(filed.id)
        return self._why(proposal.category.id, proposal.owner_role) if proposal else None

    def _why(self, category_id: int | None, role: str | None, owner: str | None = None) -> Why | None:
        category = self.categories.get(category_id)
        return Why(category, role, owner or owner_name(role)) if category else None


def read_notes(db: Session, authority: str, results: list[Filed]) -> Notebook:
    """The notebook of ``results``, all of one authority."""
    book = Notebook()
    villages = list({f.village_id for f in results})
    if not villages:
        return book
    book.cases = {c.village_id: c for c in db.scalars(select(AcceptanceCase).where(
        AcceptanceCase.village_id.in_(villages), AcceptanceCase.authority == authority))}
    for event in db.scalars(select(AcceptanceCaseEvent).where(
        AcceptanceCaseEvent.case_id.in_([c.id for c in book.cases.values()])).order_by(AcceptanceCaseEvent.id)
    ):
        about = filing_of(event)
        if about:
            book.events[about].append(event)
    book.current = current_results(db, authority, villages)
    book.categories = {c.id: c for c in db.scalars(select(AcceptanceRejectionCategory))}
    book.proposed = proposals(db, [(f.id, f.village_id) for f in results if f.has_rejection and not f.is_cpm])
    return book
