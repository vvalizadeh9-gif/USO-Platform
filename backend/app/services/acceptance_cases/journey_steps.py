"""The steps of the approval journey: who did what, and when.

One step is one thing that happened to a village with ICT or CRA, read from
what UEP already keeps: the drive test's approval, the sends to ICT HQ, what
each CPM file said and every case event. Read in bulk, so a list of one
person's work costs the same queries as one village.
"""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.deps import CONTRACTOR
from app.models.acceptance_case import (
    EVENT_APPROVED,
    EVENT_COMMENT,
    EVENT_CORRECTED,
    EVENT_CREATED,
    EVENT_FIXED,
    EVENT_RECOVERED,
    EVENT_RECOVERY_RETURNED,
    EVENT_REJECTED,
    AcceptanceCase,
    AcceptanceCaseEvent,
)
from app.models.acceptance_workflow import AcceptanceSubmission
from app.models.cpm_acceptance import CpmAcceptanceRecord
from app.models.reference import Contractor, Role, User
from app.models.submission import SubmissionBatch, SubmissionItem
from app.models.workitem import DriveTest, Village
from app.services.submissions.follow_up import is_sent

from . import rules
from .filed import utc
from .history import _labels, _rounds, _techs_text, letter_of
from .sync import at_noon

AUTHORITIES = ("ICT", "CRA")
#: Ties on the same moment keep the order things happen in.
_DT, _SENT, _CPM, _EVENT = range(4)


@dataclass(frozen=True)
class Person:
    name: str
    #: The role, or for a contractor's account the company.
    role: str


@dataclass
class Step:
    id: str
    village_id: int
    #: None: both authorities (the drive test).
    authority: str | None
    kind: str
    title: str
    at: datetime
    order: tuple[int, int]
    who_id: int | None = None
    result: str | None = None
    note: str | None = None
    letter: dict | None = None
    changes: list[dict] = field(default_factory=list)
    #: Only the day is known, so no time is shown.
    day_only: bool = False

    def out(self, people: dict[int, Person]) -> dict:
        person = people.get(self.who_id)
        return {
            "id": self.id, "authority": self.authority, "kind": self.kind, "title": self.title,
            "at": self.at.isoformat(), "day_only": self.day_only,
            "who": person.name if person else None, "role": person.role if person else None,
            "result": self.result, "note": self.note, "letter": self.letter, "changes": self.changes,
        }


def people_of(db: Session, ids) -> dict[int, Person]:
    wanted = {i for i in ids if i}
    if not wanted:
        return {}
    rows = db.execute(
        select(User.id, User.full_name, Role.name, Contractor.name)
        .join(Role, User.role_id == Role.id)
        .outerjoin(Contractor, User.contractor_id == Contractor.id)
        .where(User.id.in_(wanted))
    ).all()
    return {uid: Person(name, company if role == CONTRACTOR and company else role)
            for uid, name, role, company in rows}


# --------------------------------------------------------------------------
# The drive test and the sends to ICT HQ
# --------------------------------------------------------------------------
def _dt_steps(db: Session, village_ids: list[int]) -> list[Step]:
    """Each village's latest drive test approved in UEP."""
    rows = db.execute(
        select(Village.id, DriveTest.id, DriveTest.coordinator_reviewed_at,
               DriveTest.coordinator_reviewed_by)
        .join(DriveTest, DriveTest.work_item_id == Village.work_item_id)
        .where(Village.id.in_(village_ids), DriveTest.status == "Approved",
               DriveTest.coordinator_reviewed_at.isnot(None))
        .order_by(DriveTest.id)
    ).all()
    latest = {village_id: (dt_id, at, by) for village_id, dt_id, at, by in rows}
    return [Step(f"d{dt_id}-{village_id}", village_id, None, "dt_approved", "Drive test approved",
                 utc(at), (_DT, dt_id), who_id=by)
            for village_id, (dt_id, at, by) in latest.items()]


def _sent_steps(db: Session, village_ids: list[int], authorities) -> list[Step]:
    rows = db.execute(
        select(SubmissionItem.id, SubmissionItem.village_id, SubmissionItem.sent_at, SubmissionBatch)
        .outerjoin(SubmissionBatch, SubmissionItem.batch_id == SubmissionBatch.id)
        .where(SubmissionItem.village_id.in_(village_ids), is_sent())
    ).all()
    return [_sent_step(item_id, village_id, sent_at, batch, authority)
            for item_id, village_id, sent_at, batch in rows for authority in authorities]


def _sent_step(item_id: int, village_id: int, sent_at, batch: SubmissionBatch | None, authority: str) -> Step:
    prefix = "cra" if authority == "CRA" and batch is not None and batch.cra_letter_no else "mtn"
    number = getattr(batch, f"{prefix}_letter_no") if batch else None
    day = getattr(batch, f"{prefix}_letter_date") if batch else None
    return Step(f"h{item_id}-{authority}", village_id, authority, "submitted", f"Sent to {authority}",
                at_noon(sent_at), (_SENT, item_id), who_id=batch.created_by if batch else None,
                letter=letter_of(number, day or sent_at), day_only=True)


# --------------------------------------------------------------------------
# The CPM files
# --------------------------------------------------------------------------
def _cpm_step(record: CpmAcceptanceRecord) -> Step:
    result = ", ".join(f"{tech} {value}" for tech, value in record.techs.items())
    if not record.decided:
        kind, title = "cpm", "Pending in the CPM file"
    elif "Rejected" in record.techs.values():
        kind, title = "rejected", "Rejected in the CPM file"
    else:
        kind, title = "approved", "Approved in the CPM file"
    return Step(f"c{record.id}", record.village_id, record.authority, kind, title,
                utc(record.recorded_at), (_CPM, record.id), result=result or None,
                note=record.comment, letter=letter_of(record.letter_number, record.letter_date))


# --------------------------------------------------------------------------
# What was done in UEP
# --------------------------------------------------------------------------
@dataclass(frozen=True)
class _Book:
    """What the events point at."""

    labels: dict[int, str]
    rounds: dict[int, AcceptanceSubmission]


def _round_of(event: AcceptanceCaseEvent) -> int | None:
    meta = event.meta or {}
    return (meta.get("submission_id") or (meta.get("filing") or {}).get("submission_id")
            or meta.get("returned_submission"))


def _words(event: AcceptanceCaseEvent, authority: str, book: _Book) -> tuple[str, str, str | None]:
    """(kind, title, result) of one event."""
    meta = event.meta or {}
    sub = book.rounds.get(_round_of(event))
    said = (_techs_text(sub, None) or None) if sub is not None else None
    label = book.labels.get(event.category_id)
    if event.kind == EVENT_APPROVED:
        return "approved", f"Approved by {authority}", said
    if event.kind == EVENT_REJECTED:
        owner = meta.get("basket_owner")
        return "rejected", f"Rejected, {label or rules.NEEDS_REASON}", f"Owner: {owner}" if owner else said
    if event.kind == EVENT_COMMENT:
        return _comment_words(event, meta, sub, said)
    if event.kind == EVENT_FIXED and meta.get("approved"):
        return "recovery_approved", "Recovery approved", None
    if event.kind in (EVENT_FIXED, EVENT_RECOVERED):
        return "recovered", "Recovered", None
    if event.kind == EVENT_RECOVERY_RETURNED:
        return "recovery_returned", "Recovery sent back", None
    if event.kind == EVENT_CORRECTED:
        return "corrected", "Result corrected", None
    return _owner_words(meta, label)


def _comment_words(event: AcceptanceCaseEvent, meta: dict, sub: AcceptanceSubmission | None,
                   said: str | None) -> tuple[str, str, str | None]:
    if meta.get("filing"):
        again = sub is not None and sub.round_no > 1
        said = _techs_text(sub, meta["filing"].get("choice")) or None
        return "filed", "Result filed again" if again else "Result filed", said
    if meta.get("returned_submission"):
        return "returned", "Returned to the contractor", None
    if meta.get("submission_id"):
        return "partial", "Part of the result recorded", said
    if event.comment is None:
        return "comment", "Letter recorded", None
    return "comment", "Comment", None


def _owner_words(meta: dict, label: str | None) -> tuple[str, str, str | None]:
    """A basket change: a new owner, or only a new reason."""
    why = f"Why: {label}" if label else None
    if meta.get("owner_changed", True):
        return "owner", f"Owner set to {meta.get('basket_owner') or label}", why
    return "owner", "Reason changed", why


def _note(event: AcceptanceCaseEvent, book: _Book) -> str | None:
    """A return's note is the reviewer's reason, without the stored prefix."""
    sid = (event.meta or {}).get("returned_submission")
    if not sid:
        return event.comment
    sub = book.rounds.get(sid)
    reason = sub.review_comment if sub is not None else None
    return reason or (event.comment or "").removeprefix("Returned: ") or None


def _event_step(event: AcceptanceCaseEvent, village_id: int, authority: str, book: _Book) -> Step:
    kind, title, result = _words(event, authority, book)
    meta = event.meta or {}
    return Step(f"e{event.id}", village_id, authority, kind, title, utc(event.created_at),
                (_EVENT, event.id), who_id=event.actor_user_id, result=result,
                note=_note(event, book), letter=letter_of(event.letter_no, event.letter_date),
                changes=meta.get("changes") or [], day_only=bool(meta.get("backfill")))


def _is_copy_of_cpm(event: AcceptanceCaseEvent, key: tuple[int, str], in_cpm: set) -> bool:
    """A case opened from a CPM result repeats what the file's own step says."""
    return event.actor_user_id is None and bool((event.meta or {}).get("backfill")) and key in in_cpm


def _event_steps(db: Session, village_ids: list[int], authorities, in_cpm: set) -> list[Step]:
    rows = db.execute(
        select(AcceptanceCaseEvent, AcceptanceCase.village_id, AcceptanceCase.authority)
        .join(AcceptanceCase, AcceptanceCaseEvent.case_id == AcceptanceCase.id)
        .where(AcceptanceCase.village_id.in_(village_ids), AcceptanceCase.authority.in_(authorities),
               AcceptanceCaseEvent.kind != EVENT_CREATED)
    ).all()
    book = _Book(_labels(db), _rounds(db, {_round_of(e) for e, _v, _a in rows} - {None}))
    return [_event_step(event, village_id, authority, book)
            for event, village_id, authority in rows
            if not _is_copy_of_cpm(event, (village_id, authority), in_cpm)]


def steps_of(db: Session, village_ids: list[int], authorities=AUTHORITIES) -> dict[int, list[Step]]:
    """Village -> its steps, oldest first."""
    records = list(db.scalars(select(CpmAcceptanceRecord).where(
        CpmAcceptanceRecord.village_id.in_(village_ids),
        CpmAcceptanceRecord.authority.in_(authorities))))
    in_cpm = {(r.village_id, r.authority) for r in records if r.decided}
    found = [
        *_dt_steps(db, village_ids),
        *_sent_steps(db, village_ids, authorities),
        *(_cpm_step(r) for r in records),
        *_event_steps(db, village_ids, authorities, in_cpm),
    ]
    out: dict[int, list[Step]] = defaultdict(list)
    for step in sorted(found, key=lambda s: (s.at, s.order)):
        out[step.village_id].append(step)
    return out
