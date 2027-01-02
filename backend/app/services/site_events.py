"""A site's history: which user did what, from the referral to today (UEP-81).

Read from the records themselves, oldest first, in a fixed number of queries
however many villages the site has. Every line says what happened, when and who
did it, with its villages and letter where it has them. Nothing else.

**The user is never guessed.** A table with no user column (a health check
result, a drive test sent) is answered from ``audit_logs``. A row written by
Admin > Data import shows the person who imported it. With nobody recorded the
line carries the company, or "CPM import", and no user.

The drive test app's timeline is ``health_check.site_history``: the same
records with their comments, grouped by health check round, newest first.
"""
from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable, Iterator
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta, timezone

from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session, selectinload

from app.core import audit_actions, jalali
from app.models.acceptance import AuditLog, CpmChangeRequest, CpmImportBatch
from app.models.acceptance_case import (
    EVENT_APPROVED,
    EVENT_BASKET_CHANGED,
    EVENT_CORRECTED,
    EVENT_FIXED,
    EVENT_REJECTED,
    AcceptanceCase,
    AcceptanceCaseEvent,
)
from app.models.acceptance_workflow import (
    REVIEW_RETURNED,
    REVIEW_VALIDATED,
    SOURCE_CONTRACTOR,
    AcceptanceAuthorityRequest,
    AcceptanceSubmission,
)
from app.models.data_import import ImportBatch
from app.models.health_check import HcFixMove, HcRemediation, HcTask
from app.models.record_correction import RecordCorrection
from app.models.reference import Contractor, User
from app.models.submission import BATCH_SENT, SubmissionBatch, SubmissionItem
from app.models.workitem import Assignment, DriveTest, Village, WorkItem
from app.services import explorer_village_history as V
from app.services.data_import.columns import NO_LETTER
from app.services.explorer import hadaf_villages, on_air_date, raise_missing
from app.services.explorer_letters import letter_id, result_of
from app.services.performance.periods import tehran_day
from app.services.visibility import explorer_work_item_ids

BLOCK_START = "start"
BLOCK_CHECK = "health_check"
BLOCK_TEST = "drive_test"
BLOCK_ACCEPTANCE = "acceptance"
BLOCK_CORRECTION = "correction"

CPM_IMPORT = "CPM import"

#: A row and the audit entry of the same request are written moments apart.
SAME_REQUEST = timedelta(minutes=2)


@dataclass
class Event:
    at: datetime
    block: str
    event: str
    round_no: int = 1
    user_id: int | None = None
    #: Shown when no user is recorded: a contractor, or :data:`CPM_IMPORT`.
    company: str | None = None
    detail: str | None = None
    authority: str | None = None
    letter: str | None = None
    letter_id: str | None = None
    village_ids: list[int] = field(default_factory=list)
    #: Villages known only by code (removed from the site).
    named: list[dict] = field(default_factory=list)
    #: A corrected record: its id, old and new values, and why (UEP-110).
    correction_id: int | None = None
    changes: list[dict] = field(default_factory=list)
    reason: str | None = None

    def merge_key(self) -> tuple:
        who = self.user_id or self.company
        return (tehran_day(self.at), self.block, self.round_no, self.event, who, self.detail,
                self.authority, self.letter, self.correction_id)


# --------------------------------------------------------------------------
# Small helpers
# --------------------------------------------------------------------------
def _aware(moment: datetime) -> datetime:
    return moment if moment.tzinfo else moment.replace(tzinfo=timezone.utc)


def _on_day(day: date) -> datetime:
    """A fact known by its day only, at the start of that Tehran day."""
    return datetime.combine(day, time.min, tzinfo=jalali.TEHRAN)


def _nearest(rows: Iterable[AuditLog], moment: datetime) -> int | None:
    """The user of the audit entry written with a record at ``moment``."""
    close = [
        (abs(_aware(r.created_at) - _aware(moment)), r.user_id) for r in rows
        if abs(_aware(r.created_at) - _aware(moment)) <= SAME_REQUEST
    ]
    return min(close, key=lambda c: c[0])[1] if close else None


class _Audit:
    """The audit entries that name a user no table of the workflow keeps."""

    def __init__(self, db: Session, wi: WorkItem, batch_ids: set[int]) -> None:
        a = AuditLog
        task_ids = [t.id for t in wi.hc_tasks]
        check_ids = [t.hc_assignment_id for t in wi.hc_tasks]
        fix_ids = [r.id for t in wi.hc_tasks for r in t.remediations]
        self._rows: dict[tuple[str, int], list[AuditLog]] = defaultdict(list)
        for row in db.execute(
            select(a).where(
                a.action.in_((audit_actions.SUBMITTED, audit_actions.RETURNED, audit_actions.UPDATED)),
                or_(
                    and_(a.entity_type == "HcTask", a.entity_id.in_(task_ids)),
                    and_(a.entity_type == "HcAssignment", a.entity_id.in_(check_ids)),
                    and_(a.entity_type == "HcRemediation", a.entity_id.in_(fix_ids)),
                    and_(a.entity_type == "WorkItem", a.entity_id == wi.id),
                    and_(a.entity_type == "SubmissionBatch", a.entity_id.in_(batch_ids)),
                ),
            ).order_by(a.created_at, a.id)
        ).scalars():
            self._rows[(row.entity_type, row.entity_id)].append(row)

    def _of(self, entity: str, entity_id: int, action: str, key: str) -> list[AuditLog]:
        return [r for r in self._rows[(entity, entity_id)]
                if r.action == action and key in (r.new_value or {})]

    def result_by(self, task: HcTask) -> int | None:
        """Typed on the page, else uploaded in the assignment's Excel file."""
        typed = self._of("HcTask", task.id, audit_actions.SUBMITTED, "overall_result")
        if typed:
            return typed[-1].user_id
        return _nearest(self._of("HcAssignment", task.hc_assignment_id, audit_actions.UPDATED,
                                 "bulk_applied"), task.completed_at)

    def moves(self, fix: HcRemediation) -> list[AuditLog]:
        return self._of("HcRemediation", fix.id, audit_actions.SUBMITTED, "reroute_to")

    def test_sent_by(self, dt: DriveTest) -> int | None:
        rows = self._of("WorkItem", dt.work_item_id, audit_actions.SUBMITTED, "drive_test_id")
        return next((r.user_id for r in rows if r.new_value["drive_test_id"] == dt.id), None)

    def handed_back_by(self, assignment: Assignment) -> int | None:
        rows = self._of("WorkItem", assignment.work_item_id, audit_actions.RETURNED, "returned")
        return _nearest(rows, assignment.returned_at)

    def batch_sent_by(self, batch: SubmissionBatch) -> int | None:
        rows = self._of("SubmissionBatch", batch.id, audit_actions.UPDATED, "status")
        return next((r.user_id for r in rows if r.new_value["status"] == "sent"), None)


@dataclass
class _Facts:
    """Everything the events are read from, loaded once."""

    wi: WorkItem
    villages: list[Village]
    audit: _Audit
    importers: dict[int, int | None]

    @property
    def village_ids(self) -> list[int]:
        return [v.id for v in self.villages]

    def importer(self, record) -> int | None:
        return self.importers.get(record.import_batch_id) if record.import_batch_id else None


# --------------------------------------------------------------------------
# Start: referral, CPM import, on air, changed villages
# --------------------------------------------------------------------------
def _start_events(db: Session, f: _Facts) -> Iterator[Event]:
    wi = f.wi
    if wi.referral_date_gregorian:
        yield Event(_on_day(wi.referral_date_gregorian), BLOCK_START, "referral", company=CPM_IMPORT)
    yield Event(_aware(wi.created_at), BLOCK_START, "imported", company=CPM_IMPORT)
    launched = on_air_date(wi)
    if launched:
        yield Event(_on_day(launched), BLOCK_START, "on_air", company=CPM_IMPORT)
    yield from _village_changes(db, f)


def _village_changes(db: Session, f: _Facts) -> Iterator[Event]:
    """Villages a CPM file added or removed, once somebody accepted the change."""
    r, b = CpmChangeRequest, CpmImportBatch
    rows = db.execute(
        select(r.payload_json, r.decided_by, r.decided_at, b.imported_by, b.created_at)
        .join(b, r.import_batch_id == b.id)
        .where(r.work_item_id == f.wi.id, r.change_type == V.CHANGE_TYPE, r.status == "Accepted")
    ).all()
    names = {v.village_code: v.village_name for v in f.villages}
    for row in rows:
        for kind, villages in V.changed_villages(row.payload_json, names):
            yield Event(_aware(row.decided_at or row.created_at), BLOCK_START, f"villages_{kind}",
                        user_id=row.decided_by or row.imported_by, company=CPM_IMPORT, named=villages)


# --------------------------------------------------------------------------
# Health check rounds
# --------------------------------------------------------------------------
def _check_events(f: _Facts) -> Iterator[Event]:
    for task in f.wi.hc_tasks:
        assignment, n = task.assignment, task.round_no
        company = assignment.contractor.name if assignment.contractor else None
        yield Event(_aware(assignment.assigned_at), BLOCK_CHECK, "check_assigned", n,
                    f.importer(assignment) or assignment.assigned_by, detail=company)
        if task.completed_at is not None:
            yield _result_event(f, task, company)
        if task.reviewed_at is not None:
            yield from _review_event(f, task)
        for fix in task.remediations:
            yield from _fix_events(f, fix, n)


def _result_event(f: _Facts, task: HcTask, company: str | None) -> Event:
    passed = task.overall_result == "Ready"
    failed = [t.technology for t in task.technologies if t.result == "NotNormal"]
    return Event(_aware(task.completed_at), BLOCK_CHECK, "check_passed" if passed else "check_failed",
                 task.round_no, f.importer(task) or f.audit.result_by(task), company,
                 detail=None if passed else ", ".join(sorted(failed)) or None)


def _review_event(f: _Facts, task: HcTask) -> Iterator[Event]:
    teams = ", ".join(r.category.name for r in task.remediations if r.category)
    if not teams and task.overall_result != "Ready":
        return
    yield Event(_aware(task.reviewed_at), BLOCK_CHECK, "sent_to_team" if teams else "check_confirmed",
                task.round_no, f.importer(task) or task.reviewed_by, detail=teams or None)


def _fix_events(f: _Facts, fix: HcRemediation, round_no: int) -> Iterator[Event]:
    # Requests to move from before UEP-130 are in the audit log only.
    known = [(m.moved_by, _aware(m.moved_at)) for m in fix.moves]
    for row in f.audit.moves(fix):
        if any(who == row.user_id and abs(at - _aware(row.created_at)) < timedelta(minutes=1) for who, at in known):
            continue
        yield Event(_aware(row.created_at), BLOCK_CHECK, "move_asked", round_no, row.user_id,
                    detail=row.new_value["reroute_to"])
    for move in fix.moves:
        if move.kind == HcFixMove.FIXED:
            yield Event(_aware(move.moved_at), BLOCK_CHECK, "fix_reported", round_no, move.moved_by,
                        detail=move.from_category.name)
            continue
        asked = move.kind == HcFixMove.ASKED
        yield Event(_aware(move.moved_at), BLOCK_CHECK, "move_asked" if asked else "moved", round_no, move.moved_by,
                    detail="PM" if asked else move.to_category.name)
    if fix.closed_at is not None:
        yield Event(_aware(fix.closed_at), BLOCK_CHECK, "fix_confirmed" if fix.moves and fix.moves[-1].kind == HcFixMove.FIXED else "fixed", round_no, fix.closed_by,
                    detail=fix.category.name if fix.category else None)


# --------------------------------------------------------------------------
# Drive test rounds
# --------------------------------------------------------------------------
_TEST_DECISIONS = {"Approved": "test_approved", "Rejected": "test_sent_back", "Returned": "test_sent_back"}


def _test_events(f: _Facts) -> Iterator[Event]:
    official = sorted((a for a in f.wi.assignments if a.assignment_type == "official"),
                      key=lambda a: _aware(a.assigned_at))
    for a in official:
        company = a.contractor.name if a.contractor else None
        yield Event(_aware(a.assigned_at), BLOCK_TEST, "test_assigned", a.round_no,
                    f.importer(a) or a.assigned_by, detail=company)
        if a.returned_at is not None:
            yield Event(_aware(a.returned_at), BLOCK_TEST, "test_handed_back", a.round_no,
                        f.audit.handed_back_by(a), company)
    for dt in f.wi.drive_tests:
        yield from _one_test(f, dt, official)
    approved = any(dt.status == "Approved" for dt in f.wi.drive_tests)
    if f.wi.dt_status == "Done" and f.wi.dt_date_gregorian and not approved:
        yield Event(_on_day(f.wi.dt_date_gregorian), BLOCK_TEST, "test_approved",
                    max((a.round_no for a in official), default=1), company=CPM_IMPORT)


def _one_test(f: _Facts, dt: DriveTest, official: list[Assignment]) -> Iterator[Event]:
    sent_at = _aware(dt.submitted_at or dt.created_at)
    before = [a for a in official if _aware(a.assigned_at) <= sent_at]
    assignment = before[-1] if before else None
    round_no = assignment.round_no if assignment else 1
    company = assignment.contractor.name if assignment and assignment.contractor else None
    uploader = next((e.uploaded_by for e in dt.evidence if e.uploaded_by), None)
    yield Event(sent_at, BLOCK_TEST, "test_sent", round_no,
                f.importer(dt) or f.audit.test_sent_by(dt) or uploader, company)
    decision = _TEST_DECISIONS.get(dt.status)
    if decision and dt.coordinator_reviewed_at is not None:
        yield Event(_aware(dt.coordinator_reviewed_at), BLOCK_TEST, decision, round_no,
                    f.importer(dt) or dt.coordinator_reviewed_by)


# --------------------------------------------------------------------------
# ICT and CRA
# --------------------------------------------------------------------------
def _sent_events(items: list[tuple], f: _Facts) -> Iterator[Event]:
    """Every send to ICT HQ, also one sent again later."""
    for village_id, sent_at, batch in items:
        yield Event(
            _on_day(sent_at), BLOCK_ACCEPTANCE, "sent_to_ict" if batch else "sent_outside",
            user_id=f.audit.batch_sent_by(batch) if batch else None,
            company=None if batch else "Mojri tracker",
            detail=str(batch.number) if batch else None,
            letter=batch.mtn_letter_no if batch else None,
            village_ids=[village_id],
        )


def _request_events(db: Session, ids: list[int]) -> Iterator[Event]:
    r = AcceptanceAuthorityRequest
    for row in db.execute(select(r).where(r.village_id.in_(ids))).scalars():
        yield Event(_aware(row.sent_at), BLOCK_ACCEPTANCE, "request_sent", user_id=row.sent_by,
                    authority=row.authority, letter=row.letter_number, village_ids=[row.village_id])


def _number(raw: str | None) -> str | None:
    return raw if raw and raw != NO_LETTER else None


def _filing_events(rounds: list[AcceptanceSubmission]) -> Iterator[Event]:
    """Contractors' filings and the ones validation returned. A coordinator's
    own letter is decided as it is filed, so it is only its decision."""
    for s in rounds:
        common = {"authority": s.authority, "letter": _number(s.letter_number), "village_ids": [s.village_id]}
        if s.source == SOURCE_CONTRACTOR:
            yield Event(_aware(s.submitted_at), BLOCK_ACCEPTANCE, "letter_filed",
                        user_id=s.submitted_by, **common)
        if s.review_status == REVIEW_RETURNED and s.reviewed_at is not None:
            yield Event(_aware(s.reviewed_at), BLOCK_ACCEPTANCE, "letter_returned",
                        user_id=s.reviewed_by, **common)


_CASE_EVENTS = {EVENT_APPROVED: "approved", EVENT_REJECTED: "rejected",
                EVENT_FIXED: "rejection_fixed", EVENT_BASKET_CHANGED: "reason_changed",
                EVENT_CORRECTED: "result_corrected"}


def _decision_events(db: Session, f: _Facts, rounds: list[AcceptanceSubmission]) -> Iterator[Event]:
    """Answers from the cases, then the confirmed rounds no case has told."""
    e, c = AcceptanceCaseEvent, AcceptanceCase
    confirmed = {(s.village_id, s.authority, s.letter_number): s
                 for s in rounds if s.review_status == REVIEW_VALIDATED}
    told: set[tuple] = set()
    for event, village_id, authority in db.execute(
        select(e, c.village_id, c.authority).join(c, e.case_id == c.id)
        .options(selectinload(e.category))
        .where(c.village_id.in_(f.village_ids), e.kind.in_(_CASE_EVENTS))
    ).all():
        key = (village_id, authority, event.letter_no)
        told.add(key)
        if event.kind == EVENT_CORRECTED and (event.meta or {}).get("record_correction"):
            continue  # the correction's own line tells it
        answer = event.kind in (EVENT_APPROVED, EVENT_REJECTED)
        number = _number(event.letter_no) if answer else None
        yield Event(
            _aware(event.created_at), BLOCK_ACCEPTANCE, _CASE_EVENTS[event.kind],
            user_id=event.actor_user_id, company=CPM_IMPORT if answer else None,
            detail=event.category.label if event.category and event.kind != EVENT_FIXED else None,
            authority=authority, letter=number,
            letter_id=letter_id(authority, number) if number and key in confirmed else None,
            village_ids=[village_id],
        )
    for key, s in confirmed.items():
        if key in told:
            continue
        number = _number(s.letter_number)
        yield Event(_aware(s.reviewed_at or s.submitted_at), BLOCK_ACCEPTANCE, result_of(s),
                    user_id=s.reviewed_by, authority=s.authority, letter=number,
                    letter_id=letter_id(s.authority, number) if number else None,
                    village_ids=[s.village_id])


# --------------------------------------------------------------------------
# Corrected records (UEP-110)
# --------------------------------------------------------------------------
def _correction_events(db: Session, f: _Facts) -> Iterator[Event]:
    live = set(f.village_ids)
    for row in db.scalars(select(RecordCorrection).where(RecordCorrection.work_item_id == f.wi.id)):
        yield Event(_aware(row.corrected_at), BLOCK_CORRECTION, "record_corrected", user_id=row.corrected_by,
                    village_ids=[i for i in row.village_ids or [] if i in live],
                    correction_id=row.id, changes=row.changes, reason=row.reason)


# --------------------------------------------------------------------------
# Loading
# --------------------------------------------------------------------------
def _work_item(db: Session, user: User, work_item_id: int) -> WorkItem:
    wi = db.execute(
        select(WorkItem)
        .where(WorkItem.id == work_item_id, WorkItem.deleted_at.is_(None),
               WorkItem.id.in_(explorer_work_item_ids(user, db)))
        .options(
            selectinload(WorkItem.site),
            selectinload(WorkItem.assignments).selectinload(Assignment.contractor),
            selectinload(WorkItem.drive_tests),
            selectinload(WorkItem.hc_tasks).options(
                selectinload(HcTask.technologies),
                selectinload(HcTask.assignment),
                selectinload(HcTask.remediations).options(
                    selectinload(HcRemediation.category),
                    selectinload(HcRemediation.moves).options(
                        selectinload(HcFixMove.to_category), selectinload(HcFixMove.from_category)),
                ),
            ),
        )
    ).scalars().one_or_none()
    if wi is None:
        raise_missing(db, work_item_id)
    return wi


def _sent_items(db: Session, ids: list[int]) -> list[tuple]:
    i, b = SubmissionItem, SubmissionBatch
    return db.execute(
        select(i.village_id, i.sent_at, b).select_from(i).outerjoin(b, i.batch_id == b.id)
        .where(i.village_id.in_(ids), i.sent_at.isnot(None),
               or_(i.batch_id.is_(None), b.status == BATCH_SENT))
    ).all()


def _importers(db: Session, wi: WorkItem) -> dict[int, int | None]:
    records = [*wi.assignments, *wi.drive_tests, *wi.hc_tasks, *(t.assignment for t in wi.hc_tasks)]
    ids = {r.import_batch_id for r in records if r.import_batch_id}
    b = ImportBatch
    return {i: applied or uploaded for i, applied, uploaded in db.execute(
        select(b.id, b.applied_by, b.uploaded_by).where(b.id.in_(ids)))}


def _people(db: Session, events: list[Event]) -> dict[int, tuple[str, str | None]]:
    """Only the users the history names, with the company of a contractor's."""
    ids = {e.user_id for e in events if e.user_id}
    return {
        uid: (f"{first or ''} {family or ''}".strip(), company)
        for uid, first, family, company in db.execute(
            select(User.id, User.first_name, User.family_name, Contractor.name)
            .outerjoin(Contractor, User.contractor_id == Contractor.id).where(User.id.in_(ids)))
    }


# --------------------------------------------------------------------------
# Putting it together
# --------------------------------------------------------------------------
_BLOCK_ORDER = {BLOCK_START: 0, BLOCK_CHECK: 1, BLOCK_TEST: 2, BLOCK_ACCEPTANCE: 3,
                BLOCK_CORRECTION: 4}
#: Where events of one moment fall: a batch and its decision can share a time.
_EVENT_ORDER = {name: n for n, name in enumerate((
    "referral", "on_air", "imported", "villages_added", "villages_removed",
    "check_assigned", "check_passed", "check_failed", "check_confirmed", "sent_to_team",
    "move_asked", "moved", "fix_reported", "fix_confirmed", "fixed",
    # A drive test sent back opens the next round's assignment in one request.
    "test_sent", "test_approved", "test_handed_back", "test_sent_back", "test_assigned",
    "sent_to_ict", "sent_outside", "request_sent", "letter_filed", "letter_returned",
    "approved", "rejected", "rejection_fixed", "reason_changed", "result_corrected",
    "record_corrected",
))}


def _merged(events: list[Event]) -> list[Event]:
    """The same step by the same user on the same day is one line."""
    out: dict[tuple, Event] = {}
    for event in sorted(events, key=lambda e: (e.at, _BLOCK_ORDER[e.block], _EVENT_ORDER[e.event])):
        first = out.setdefault(event.merge_key(), event)
        if first is not event:
            first.village_ids += [i for i in event.village_ids if i not in first.village_ids]
            first.named += [v for v in event.named if v not in first.named]
    return list(out.values())


def _out(event: Event, people: dict, villages: dict[int, dict]) -> dict:
    name, employer = people.get(event.user_id, (None, None))
    return {
        "at": tehran_day(event.at),
        "block": event.block,
        "round": event.round_no,
        "event": event.event,
        "detail": event.detail,
        "authority": event.authority,
        "user": name,
        "company": employer if name else event.company,
        "villages": [*event.named, *(villages[i] for i in event.village_ids)],
        "letter": {"number": event.letter, "id": event.letter_id} if event.letter else None,
        "changes": event.changes,
        "reason": event.reason,
    }


def site_events(db: Session, user: User, work_item_id: int) -> list[dict]:
    """The site's history, oldest first. Raises ``SiteNotFound`` or
    ``SiteForbidden`` like the record page."""
    wi = _work_item(db, user, work_item_id)
    villages = hadaf_villages(db, wi.id)
    ids = [v.id for v in villages]
    items = _sent_items(db, ids)
    facts = _Facts(wi, villages, _Audit(db, wi, {b.id for _, _, b in items if b}), _importers(db, wi))
    rounds = list(db.execute(
        select(AcceptanceSubmission).where(AcceptanceSubmission.village_id.in_(ids))
        .order_by(AcceptanceSubmission.round_no, AcceptanceSubmission.id)
    ).scalars())
    events = _merged([
        *_start_events(db, facts), *_check_events(facts), *_test_events(facts),
        *_sent_events(items, facts),
        *_request_events(db, ids), *_filing_events(rounds), *_decision_events(db, facts, rounds),
        *_correction_events(db, facts),
    ])
    refs = {v.id: {"code": v.village_code, "name": v.village_name} for v in villages}
    people = _people(db, events)
    return [_out(e, people, refs) for e in events]
