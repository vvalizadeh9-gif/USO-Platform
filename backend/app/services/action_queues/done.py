"""What this user finished: each act that takes an item off one of their queues.

"Done" is read from the actor and timestamp columns the domain tables already
keep, so nothing new is written anywhere and nothing can be forgotten on a
write path. A rule is defined once per *completing act*, not per queue:
filing, re-filing and correcting a village are three queues but one act (a
submission), and a per-queue rule would count that act three times.

A rule applies to a user when their board has any queue it drains. Two
queues have no rule, deliberately:

* **Decide re-routes** -- ``reroute_by`` is who *proposed* the re-route; the
  PM's decision records no actor.
* **Follow up with ICT/CRA** -- the item leaves when the authority answers,
  which is not the PM's act.

Counts are acts, not distinct items: a plan returned and later approved by the
same PM is two things that person did.
"""
from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone

from sqlalchemy import Select, literal, select, union_all
from sqlalchemy.orm import Session

from app.models.acceptance import CpmChangeRequest
from app.models.acceptance_case import EVENT_FIXED, EVENT_RECOVERY_RETURNED, AcceptanceCaseEvent
from app.models.acceptance_workflow import AUTHORITIES, AcceptanceSubmission
from app.models.health_check import HcAssignment, HcFixMove, HcRemediation, HcTask
from app.models.coordinator_pip import PIP_APPROVED, CoordinatorPip
from app.models.monthly_plan import ContractorMonthlyPlan
from app.models.reference import User
from app.models.workitem import Assignment, DriveTest
from app.services.action_queues import sla
from app.services.action_queues.registry import queues_for

#: Builds the selects of one rule. Each yields ``(row id, when)`` rows from
#: ``since`` on; ids de-duplicate a row that two selects both reach.
SelectsFor = Callable[[User, datetime], list[Select]]


@dataclass(frozen=True)
class DoneRule:
    key: str
    #: The queues this act takes items off.
    drains: frozenset[str]
    selects: SelectsFor
    #: What Home's "Done this week" list calls the act (UEP-27).
    action: str = ""
    #: What the selects' row ids are (``details.ANCHORS``).
    entity: str = "none"


def _acceptance_keys(*suffixes: str) -> frozenset[str]:
    return frozenset(f"{a.lower()}_{s}" for a in AUTHORITIES for s in suffixes)


RULES: tuple[DoneRule, ...] = (
    DoneRule("hc_assigned", frozenset({"hc_assign"}), lambda u, since: [
        # One assignment carries many sites; each site left the pool.
        select(HcTask.id, HcAssignment.assigned_at)
        .join(HcAssignment, HcTask.hc_assignment_id == HcAssignment.id)
        .where(HcAssignment.assigned_by == u.id, HcAssignment.assigned_at >= since),
    ], action="Health check assigned", entity="hc_task"),
    DoneRule("hc_reviewed", frozenset({"hc_review"}), lambda u, since: [
        select(HcTask.id, HcTask.reviewed_at)
        .where(HcTask.reviewed_by == u.id, HcTask.reviewed_at >= since),
    ], action="Health check reviewed", entity="hc_task"),
    DoneRule("hc_submitted", frozenset({"hc_submit"}), lambda u, since: [
        select(HcTask.id, HcTask.completed_at)
        .join(HcAssignment, HcTask.hc_assignment_id == HcAssignment.id)
        .where(HcAssignment.contractor_id == u.contractor_id, HcTask.completed_at >= since),
    ], action="Health check submitted", entity="hc_task"),
    DoneRule("fixes_closed", frozenset({"hc_fixes"}), lambda u, since: [
        select(HcRemediation.id, HcRemediation.closed_at)
        .where(HcRemediation.closed_by == u.id, HcRemediation.closed_at >= since),
        # A team's own "Resolved", which the PM confirms (UEP-130).
        select(HcRemediation.id, HcFixMove.moved_at)
        .join(HcFixMove, HcFixMove.hc_remediation_id == HcRemediation.id)
        .where(HcFixMove.moved_by == u.id, HcFixMove.kind == HcFixMove.FIXED, HcFixMove.moved_at >= since),
    ], action="Fix closed", entity="remediation"),
    DoneRule("dt_assigned", frozenset({"dt_assign"}), lambda u, since: [
        select(Assignment.id, Assignment.assigned_at)
        .where(Assignment.assigned_by == u.id, Assignment.assigned_at >= since),
    ], action="Drive test assigned", entity="assignment"),
    DoneRule("dt_reviewed", frozenset({"dt_review"}), lambda u, since: [
        select(DriveTest.id, DriveTest.coordinator_reviewed_at)
        .where(DriveTest.coordinator_reviewed_by == u.id,
               DriveTest.coordinator_reviewed_at >= since),
        select(DriveTest.id, DriveTest.pm_reviewed_at)
        .where(DriveTest.pm_reviewed_by == u.id, DriveTest.pm_reviewed_at >= since),
    ], action="Drive test reviewed", entity="drive_test"),
    DoneRule("dt_submitted", frozenset({"dt_todo", "dt_redo"}), lambda u, since: [
        select(DriveTest.id, DriveTest.submitted_at)
        .join(Assignment, Assignment.work_item_id == DriveTest.work_item_id)
        .where(Assignment.contractor_id == u.contractor_id, Assignment.is_active.is_(True),
               DriveTest.submitted_at >= since),
    ], action="Drive test submitted", entity="drive_test"),
    DoneRule("acceptance_filed", _acceptance_keys("to_file", "refile", "returned"), lambda u, since: [
        select(AcceptanceSubmission.id, AcceptanceSubmission.submitted_at)
        .where(AcceptanceSubmission.submitted_by == u.id,
               AcceptanceSubmission.submitted_at >= since),
    ], action="Acceptance filed", entity="acceptance_submission"),
    DoneRule("acceptance_validated", _acceptance_keys("to_validate"), lambda u, since: [
        select(AcceptanceSubmission.id, AcceptanceSubmission.reviewed_at)
        .where(AcceptanceSubmission.reviewed_by == u.id,
               AcceptanceSubmission.reviewed_at >= since),
    ], action="Acceptance filing validated", entity="acceptance_submission"),
    DoneRule("recovery_checked", _acceptance_keys("to_validate"), lambda u, since: [
        select(AcceptanceCaseEvent.case_id, AcceptanceCaseEvent.created_at)
        .where(AcceptanceCaseEvent.actor_user_id == u.id, AcceptanceCaseEvent.created_at >= since,
               (AcceptanceCaseEvent.kind == EVENT_RECOVERY_RETURNED)
               | ((AcceptanceCaseEvent.kind == EVENT_FIXED)
                  & AcceptanceCaseEvent.meta["approved"].as_boolean().is_(True))),
    ], action="Recovery checked", entity="case"),
    DoneRule("plans_decided", frozenset({"plans_approve"}), lambda u, since: [
        select(CoordinatorPip.id, CoordinatorPip.set_at)
        .where(CoordinatorPip.set_by == u.id, CoordinatorPip.status == PIP_APPROVED,
               CoordinatorPip.set_at >= since),
    ], action="PIP decided", entity="pip"),
    DoneRule("pip_answered", frozenset({"pip_answer"}), lambda u, since: [
        select(CoordinatorPip.id, CoordinatorPip.set_at)
        .where(CoordinatorPip.set_by == u.id, CoordinatorPip.coordinator_id == u.id,
               CoordinatorPip.set_at >= since),
    ], action="PIP answered", entity="pip"),
    DoneRule("cpm_decided", frozenset({"cpm_changes"}), lambda u, since: [
        select(CpmChangeRequest.id, CpmChangeRequest.decided_at)
        .where(CpmChangeRequest.decided_by == u.id, CpmChangeRequest.decided_at >= since),
    ], action="CPM change decided", entity="cpm_change"),
    DoneRule("plan_submitted", frozenset({"plan_submit"}), lambda u, since: [
        select(ContractorMonthlyPlan.id, ContractorMonthlyPlan.submitted_at)
        .where(ContractorMonthlyPlan.submitted_by == u.id,
               ContractorMonthlyPlan.submitted_at >= since),
    ], action="Monthly target shared", entity="plan"),
)


def rules_for(board_role: str) -> list[DoneRule]:
    keys = {q.key for q in queues_for(board_role)}
    return [r for r in RULES if r.drains & keys]


def start_of_day(day: date) -> datetime:
    """Midnight in Tehran, the day "today" means everywhere on the board,
    given in UTC: SQLite compares the stored UTC text and drops an offset."""
    return datetime.combine(day, time.min, tzinfo=sla.TEHRAN).astimezone(timezone.utc)


#: Python's weekday for Saturday: the Iranian working week starts on it.
SATURDAY = 5


def week_start(day: date) -> date:
    """The Saturday that starts ``day``'s week (Home's "Done this week")."""
    return day - timedelta(days=(day.weekday() - SATURDAY) % 7)


def done_per_day(
    db: Session, user: User, board_role: str, first: date, last: date
) -> dict[date, int]:
    """Acts this user finished on each Tehran day from ``first`` to ``last``.

    Every day in the range is a key, zero included.
    """
    counts = {first + timedelta(days=n): 0 for n in range((last - first).days + 1)}
    for act in _acts(db, user, board_role, start_of_day(first)):
        day = act.when.astimezone(sla.TEHRAN).date()
        if day in counts:
            counts[day] += 1
    return counts


@dataclass(frozen=True)
class DoneAct:
    """One act Home's "Done this week" list shows."""

    rule: DoneRule
    row_id: int
    when: datetime


def done_acts(db: Session, user: User, board_role: str, first: date) -> list[DoneAct]:
    """Every act this user finished from ``first`` on, newest first -- the
    same rules and rows :func:`done_per_day` counts, so the list and the
    number cannot disagree."""
    return sorted(_acts(db, user, board_role, start_of_day(first)), key=lambda a: a.when, reverse=True)


def _acts(db: Session, user: User, board_role: str, since: datetime) -> list[DoneAct]:
    """The rows of every rule that applies, in one question to the database;
    a row that two selects of a rule both reach counts once."""
    rules = rules_for(board_role)
    parts = [
        stmt.add_columns(literal(at).label("rule"), literal(n).label("part"))
        for at, rule in enumerate(rules) for n, stmt in enumerate(rule.selects(user, since))
    ]
    if not parts:
        return []
    found: dict[tuple, DoneAct] = {}
    for row_id, when, at, _part in sorted(db.execute(union_all(*parts)).all(), key=lambda row: row[2:]):
        if when is not None:
            found.setdefault((at, row_id), DoneAct(rules[at], row_id, sla.as_datetime(when)))
    return list(found.values())
