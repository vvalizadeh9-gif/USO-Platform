"""The drive test assignment history (UEP-115): every time sites were given to
a contractor, by whom, and what became of each site. Read only.

There is no table of batches. A batch is the assignments that one person gave
to one contractor in one go, so the rows of files and of every older release
have their batches too. A send back opens a round of its own with the same
contractor; nobody assigned that, so it belongs to the assignment before it.
"""
from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from itertools import groupby

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core import jalali
from app.models.reference import Contractor, User
from app.models.workitem import Assignment, DriveTest, RepeatDriveTest, Site, WorkItem
from app.services import pipeline
from app.services.action_queues import sla
from app.services.dt_workflow import DT_TEST_QUEUE, villages_of
from app.services.visibility import visible_work_item_ids
from app.services.workflow import finished_before_uep

#: The newest batches the list holds, as for health checks.
MAX_BATCHES = 1000
#: Sites assigned in one go are written one after another, never this far apart.
ONE_GO = timedelta(seconds=30)

DONE, REVIEW, SENT_BACK, WAITING, RETURNED, MOVED = "done", "review", "sent_back", "waiting", "returned", "moved"
#: The contractor still owes a drive test.
OWED = (WAITING, SENT_BACK)
_DECIDED = {"Approved": DONE, "Submitted": REVIEW, "Rejected": SENT_BACK, "Returned": SENT_BACK}


@dataclass(slots=True)
class _Given:
    """One site given to one contractor, with the rounds that followed."""

    site: WorkItem | None
    first: Assignment
    last: Assignment
    until: datetime | None = None

    @property
    def at(self) -> datetime:
        return sla.as_datetime(self.first.assigned_at)


def _given(site: WorkItem | None, rows: list[Assignment] | None = None) -> list[_Given]:
    """The site's assignments in order, each with its later rounds."""
    out: list[_Given] = []
    for row in sorted(site.assignments if rows is None else rows, key=lambda a: a.id):
        opened_by_send_back = (
            out and (row.round_no or 1) > (out[-1].last.round_no or 1)
            and row.contractor_id == out[-1].last.contractor_id
        )
        if opened_by_send_back:
            out[-1].last = row
            continue
        if out:
            out[-1].until = sla.as_datetime(row.assigned_at)
        out.append(_Given(site, row, row))
    return out


def _tested_at(test: DriveTest) -> datetime:
    return sla.as_datetime(test.submitted_at or test.created_at)


@dataclass(frozen=True, slots=True)
class _Outcome:
    """What became of a site under one assignment: since when, and why."""

    state: str
    at: datetime | None = None
    reason: str | None = None


def _outcome(given: _Given, is_first: bool) -> _Outcome:
    tests = [
        test for test in given.site.drive_tests
        if test.status in _DECIDED
        and (is_first or _tested_at(test) >= given.at)
        and (given.until is None or _tested_at(test) < given.until)
    ]
    latest = max(tests, key=lambda test: test.id, default=None)
    if latest is not None and latest.status in ("Approved", "Submitted"):
        return _Outcome(_DECIDED[latest.status], _tested_at(latest))
    if given.last.returned_at is not None:
        return _Outcome(RETURNED, sla.as_datetime(given.last.returned_at), given.last.return_reason)
    if finished_before_uep(given.site.dt_status, given.last, latest):
        day = given.site.dt_date_gregorian
        return _Outcome(DONE, jalali.start_of_day(day) if day else None)
    if not given.last.is_active:
        return _Outcome(MOVED, given.until)
    if latest is None:
        return _Outcome(WAITING)
    return _Outcome(_DECIDED[latest.status], _tested_at(latest), latest.coordinator_comment or latest.pm_comment)


def _in_batches(rows: Iterable[tuple[_Given, _Outcome]]) -> list[list[tuple[_Given, _Outcome]]]:
    def who(row: tuple[_Given, _Outcome]) -> tuple:
        first = row[0].first
        return (first.contractor_id, first.assigned_by or 0, first.source, first.import_batch_id or 0)

    batches = []
    for _, same in groupby(sorted(rows, key=lambda row: (who(row), row[0].at, row[0].first.id)), key=who):
        batch: list[tuple[_Given, _Outcome]] = []
        for row in same:
            if batch and row[0].at - batch[-1][0].at > ONE_GO:
                batches.append(batch)
                batch = []
            batch.append(row)
        batches.append(batch)
    return batches


def _names(db: Session, column, ids: set[int | None]) -> dict[int, str]:
    model = column.class_
    return dict(db.execute(select(model.id, column).where(model.id.in_(ids - {None}))).all())


def codes(db: Session) -> dict[int, str]:
    """Every assignment's batch number. It comes from the whole batch, so the
    PM, a coordinator of some provinces and the contractor read the same one."""
    by_site: dict[int, list[Assignment]] = defaultdict(list)
    for row in db.scalars(select(Assignment)):
        by_site[row.work_item_id].append(row)
    given = [(one, _Outcome(WAITING)) for rows in by_site.values() for one in _given(None, rows)]
    return {
        row_id: f"DT-{batch[0][0].first.id}"
        for batch in _in_batches(given) for one, _ in batch for row_id in {one.first.id, one.last.id}
    }


def history(db: Session, user: User) -> list[dict]:
    """The batches, newest first, with the sites this person may see."""
    return _batches(db, WorkItem.id.in_(visible_work_item_ids(user, db)))


def mine(db: Session, user: User) -> list[dict]:
    """The batches a contractor was given, without the sites that went back or
    to another contractor since (UEP-130)."""
    if user.contractor_id is None:
        return []
    return _batches(db, WorkItem.id.in_(
        select(Assignment.work_item_id).where(Assignment.contractor_id == user.contractor_id)), user.contractor_id)


def _batches(db: Session, scope, contractor_id: int | None = None) -> list[dict]:
    sites = db.execute(
        select(WorkItem)
        .where(scope, WorkItem.id.in_(select(Assignment.work_item_id)))
        .options(
            selectinload(WorkItem.site).selectinload(Site.province),
            selectinload(WorkItem.assignments), selectinload(WorkItem.drive_tests),
        )
    ).scalars()
    given = [(one, _outcome(one, i == 0)) for site in sites for i, one in enumerate(_given(site))]
    if contractor_id is not None:
        given = [(one, outcome) for one, outcome in given
                 if one.first.contractor_id == contractor_id and outcome.state not in (RETURNED, MOVED)]
    batches = sorted(_in_batches(given), key=lambda batch: batch[0][0].at, reverse=True)[:MAX_BATCHES]

    firsts = [batch[0][0].first for batch in batches]
    contractors = _names(db, Contractor.name, {a.contractor_id for a in firsts})
    people = dict(db.execute(select(User.id, User.full_name).where(User.id.in_({a.assigned_by for a in firsts} - {None}))).all())
    villages = villages_of(db, {one.site.id for batch in batches for one, _ in batch})
    days = pipeline.sla_days_for(db, [DT_TEST_QUEUE])[DT_TEST_QUEUE]
    numbers = codes(db)
    again = _repeated(db, [one for batch in batches for one, _ in batch])
    return [_batch(batch, contractors, people, villages, days, numbers, again) for batch in batches]


def _repeated(db: Session, given: list[_Given]) -> set[int]:
    """The assignments that were for villages CPM added to a tested site."""
    opened: dict[int, list[tuple[datetime, datetime | None]]] = defaultdict(list)
    for work_item_id, at, closed in db.execute(
        select(RepeatDriveTest.work_item_id, RepeatDriveTest.opened_at, RepeatDriveTest.closed_at)
        .where(RepeatDriveTest.work_item_id.in_({one.site.id for one in given}))
    ):
        opened[work_item_id].append((sla.as_datetime(at), sla.as_datetime(closed)))
    return {one.first.id for one in given
            if any(at <= one.at and (closed is None or one.at < closed) for at, closed in opened[one.site.id])}


def _aging_days(at: datetime, outcomes: list[_Outcome]) -> int | None:
    """How long the contractor has the batch, or had it: from the assignment to
    the last answer. None when a finished batch has an answer without a date."""
    if any(one.state in OWED for one in outcomes):
        end = datetime.now(timezone.utc)
    elif any(one.at is None for one in outcomes):
        return None
    else:
        end = max(one.at for one in outcomes)
    return max((end - at).days, 0)


def _batch(batch: list[tuple[_Given, _Outcome]], contractors: dict, people: dict, villages: dict, days: int | None,
           numbers: dict[int, str], again: set[int]) -> dict:
    first = batch[0][0].first
    counts: dict[str, int] = defaultdict(int)
    for _, one in batch:
        counts[one.state] += 1
    at = batch[0][0].at
    return {
        "id": first.id,
        "code": numbers[first.id],
        "contractor_id": first.contractor_id,
        "contractor": contractors.get(first.contractor_id),
        # Written by the CPM import: nobody in UEP assigned it.
        "assigned_by": people.get(first.assigned_by) or "CPM",
        "assigned_at": at,
        "due_at": at + timedelta(days=days) if days else None,
        "aging_days": _aging_days(at, [outcome for _, outcome in batch]),
        "done": counts[DONE],
        "review": counts[REVIEW],
        "owed": sum(counts[state] for state in OWED),
        # Some of it is a second test, for villages CPM added (UEP-130).
        "from_cpm": any(one.first.id in again for one, _ in batch),
        "sites": sorted(({
            "work_item_id": one.site.id,
            "site_code": one.site.site.site_code if one.site.site else None,
            "province": one.site.site.province.name if one.site.site and one.site.site.province else None,
            "villages": villages.get(one.site.id, []),
            "state": outcome.state,
            "reason": outcome.reason,
        } for one, outcome in batch), key=lambda row: row["site_code"] or ""),
    }
