"""The drive test half of a correction, written through the records the app
itself writes, so every page keeps reading one truth.

* **Contractor**: the active assignment is closed and one of the same round is
  opened for the new contractor, over the same villages. Open ICT and CRA
  results follow, because a case reads the site's DT contractor.
* **Done**: the test that waits for review is approved; else the site gets an
  approved test of that day. Missing ICT and CRA cases open.
* **Ongoing, Problematic, Not started**: the active test is closed, so ICT and
  CRA stop until the site is done again. Nothing of them is deleted.
"""
from __future__ import annotations

from dataclasses import dataclass, replace
from datetime import date, datetime, timezone

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models.data_import import SOURCE_IMPORT
from app.models.reference import ProblemCategory, User
from app.models.workitem import Assignment, AssignmentVillage, DriveTest, DriveTestReport, WorkItem
from app.services import cpm_columns as C
from app.services import dt_ssv, dt_workflow
from app.services.acceptance_cases.sync import at_noon
from app.services.performance.periods import tehran_day
from app.services.work_item_rows import active_drive_test

from .errors import CorrectionError
from .fields import Lookups, checked_day, day_text

NOT_STARTED = "Not started"
RESULTS = (NOT_STARTED, C.DT_STATUS_ONGOING, C.DT_STATUS_DONE, C.DT_STATUS_PROBLEMATIC)
LABELS = {"contractor": "DT contractor", "assigned": "Assigned on", "result": "Drive test",
          "date": "Drive test date", "category": "Problem"}
#: Written on records that a correction adds.
REMARK = "Corrected record"
SOURCE_APP = "app"


@dataclass(frozen=True)
class DriveTestValues:
    contractor: str
    assigned: str
    result: str
    date: str
    category: str


def active_assignment(wi: WorkItem) -> Assignment | None:
    active = [a for a in wi.assignments if a.is_active]
    return max(active, key=lambda a: a.id) if active else None


def _result(wi: WorkItem) -> str:
    status = C.normalize_dt_status(wi.dt_status)
    if status in RESULTS:
        return status
    return C.DT_STATUS_ONGOING if active_assignment(wi) else NOT_STARTED


def values(wi: WorkItem) -> DriveTestValues:
    """Today's values, as the page shows them."""
    held = active_assignment(wi)
    contractor = held.contractor if held else wi.dt_sc_contractor
    return DriveTestValues(
        contractor=contractor.name if contractor else "",
        assigned=day_text(tehran_day(held.assigned_at)) if held else "",
        result=_result(wi), date=day_text(wi.dt_date_gregorian), category=wi.dt_problem_category or "",
    )


def from_cpm(wi: WorkItem) -> dict[str, bool]:
    """Which values the CPM file gave: UEP has no record of its own for them."""
    held, test = active_assignment(wi), active_drive_test(wi)
    assigned = held is None or (held.source == SOURCE_IMPORT and held.assigned_by is None)
    tested = test is None and C.normalize_dt_status(wi.dt_status) != C.DT_STATUS_ONGOING
    return {"contractor": assigned, "assigned": assigned, "result": tested, "date": tested, "category": tested}


# --------------------------------------------------------------------------
# Checks
# --------------------------------------------------------------------------
def _target(now: DriveTestValues, asked: dict[str, str]) -> DriveTestValues:
    """``asked`` over today's values. A day belongs to Done and a problem to
    Problematic: with another result they are empty."""
    target = replace(now, **asked)
    if target.result != C.DT_STATUS_DONE:
        target = replace(target, date="")
    if target.result != C.DT_STATUS_PROBLEMATIC:
        target = replace(target, category="")
    return target


def _check(db: Session, now: DriveTestValues, target: DriveTestValues) -> None:
    if target.result not in RESULTS:
        raise CorrectionError("Pick a drive test result from the list.")
    started = target.result != NOT_STARTED
    if target.assigned != now.assigned:
        if not started:
            raise CorrectionError("A site that is not started has no assignment date. Pick Ongoing or Done first.")
        if not target.assigned:
            raise CorrectionError("Assigned on: write the day.")
    if not target.contractor and (started or now.contractor):
        raise CorrectionError("Pick the DT contractor.")
    if target.result == C.DT_STATUS_DONE and not target.date:
        raise CorrectionError("Write the drive test date.")
    if target.result == C.DT_STATUS_PROBLEMATIC and target.category != now.category:
        known = db.scalar(select(ProblemCategory.id).where(ProblemCategory.name == target.category).limit(1))
        if known is None:
            raise CorrectionError("Pick a problem from the list.")


# --------------------------------------------------------------------------
# Writing
# --------------------------------------------------------------------------
@dataclass(frozen=True)
class _Job:
    """One site with its values before and after."""

    db: Session
    user: User
    wi: WorkItem
    now: DriveTestValues
    target: DriveTestValues
    contractor_id: int | None

    def differs(self, *keys: str) -> bool:
        return any(getattr(self.now, k) != getattr(self.target, k) for k in keys)

    @property
    def assigned(self) -> date | None:
        return checked_day(self.target.assigned, LABELS["assigned"])

    @property
    def tested(self) -> date | None:
        return checked_day(self.target.date, LABELS["date"])


def _covered(db: Session, assignment: Assignment | None) -> list[int] | None:
    if assignment is None:
        return None
    a = AssignmentVillage
    return list(db.scalars(select(a.village_id).where(a.assignment_id == assignment.id))) or None


def _open_assignment(job: _Job, held: Assignment | None) -> None:
    """The next active assignment, in place of ``held``."""
    day, finished = job.assigned, job.target.result in (C.DT_STATUS_DONE, C.DT_STATUS_PROBLEMATIC)
    covered = _covered(job.db, held)
    dt_workflow.hand_over(job.db, job.wi)
    # One that only records finished work is not work of today (Activity).
    source = held.source if held else SOURCE_IMPORT if finished else SOURCE_APP
    opened = Assignment(
        assignment_type="official", contractor_id=job.contractor_id, assigned_by=job.user.id,
        assigned_at=at_noon(day) if day else datetime.now(timezone.utc), remarks=REMARK, is_active=True,
        round_no=held.round_no if held else 1, source=source,
    )
    job.wi.assignments.append(opened)
    job.db.flush()
    job.db.refresh(opened, ["contractor"])
    dt_workflow.record_assignment_villages(job.db, opened, only=covered)


def _write_assignment(job: _Job) -> None:
    held, result = active_assignment(job.wi), job.target.result
    moved = held is not None and job.differs("contractor")
    missing = held is None and (result == C.DT_STATUS_ONGOING or job.differs("assigned"))
    handed_back = held is not None and held.returned_at is not None and job.differs("result")
    if moved or missing or handed_back:
        _open_assignment(job, held)
    elif held is not None and job.differs("assigned"):
        held.assigned_at = at_noon(job.assigned)
    if job.differs("contractor"):
        job.wi.dt_sc_contractor_id = job.contractor_id
        # What another company uploaded and did not send is not the new one's.
        job.db.execute(delete(DriveTestReport).where(DriveTestReport.work_item_id == job.wi.id))
    elif result == C.DT_STATUS_DONE and job.wi.dt_sc_contractor_id is None:
        job.wi.dt_sc_contractor_id = job.contractor_id


def close_tests(wi: WorkItem) -> None:
    for test in wi.drive_tests:
        test.is_active = False
        if test.status == "Submitted":
            test.status = "Superseded"


def add_approved_test(db: Session, user: User, wi: WorkItem, day: date) -> DriveTest:
    """The record of a drive test that was done on ``day``, with the reports
    the site already has."""
    kept = dt_ssv.earlier_reports(wi)
    close_tests(wi)
    db.flush()  # one active test per site
    moment = at_noon(day)
    test = DriveTest(
        work_item_id=wi.id, execution_date=day, submitted_at=moment, status="Approved", is_active=True,
        coordinator_reviewed_by=user.id, coordinator_reviewed_at=moment, coordinator_comment=REMARK,
        source=SOURCE_IMPORT,
    )
    wi.drive_tests.append(test)
    db.flush()
    dt_ssv.attach(db, test, dt_ssv.site_villages(db, wi), {}, kept)
    db.flush()
    db.refresh(test, ["evidence"])
    return test


def _write_done(job: _Job) -> None:
    wi, day, test = job.wi, job.tested, active_drive_test(job.wi)
    if test is not None and test.status == "Submitted":
        test.status, test.execution_date = "Approved", day
        test.coordinator_reviewed_by = job.user.id
        test.coordinator_reviewed_at = datetime.now(timezone.utc)
    elif test is not None and test.status == "Approved":
        test.execution_date = day
    elif job.differs("result"):
        add_approved_test(job.db, job.user, wi, day)
    wi.dt_status, wi.dt_date_gregorian, wi.dt_problem_category = C.DT_STATUS_DONE, day, None


def _write_open(job: _Job) -> None:
    """Ongoing or Problematic."""
    if job.differs("result"):
        close_tests(job.wi)
    job.wi.dt_status, job.wi.dt_date_gregorian = job.target.result, None
    job.wi.dt_problem_category = job.target.category or None


def apply(db: Session, user: User, wi: WorkItem, asked: dict[str, str],
          look: Lookups) -> tuple[DriveTestValues, DriveTestValues]:
    """Write ``asked`` on the site. Returns the values before and after."""
    now = values(wi)
    target = _target(now, asked)
    if target == now:
        return now, now
    _check(db, now, target)
    job = _Job(db, user, wi, now, target, look.contractor(target.contractor))
    if target.result == NOT_STARTED:
        if job.differs("result"):
            dt_workflow.reopen_for_new_villages(db, wi)
        wi.dt_sc_contractor_id = job.contractor_id
    else:
        _write_assignment(job)
        if job.differs("result", "date", "category"):
            (_write_done if target.result == C.DT_STATUS_DONE else _write_open)(job)
    db.flush()
    db.refresh(wi, ["dt_sc_contractor"])
    return now, values(wi)

