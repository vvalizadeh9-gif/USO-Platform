"""What is still unfinished, for Home's Drive test and Acceptance cards.

The queues (``action_queues``) count what somebody has to act on now. These
counts answer another question: what has not reached the end yet. A site stays
in the drive-test figure from on air until its drive test is Done, and a
village stays in the acceptance figure until ICT and CRA have both approved,
whoever holds it in between.

Each site, and each village, is in exactly one part, so the parts always add
up to the total. Nothing here is added to To do or to With others.
"""
from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass

from sqlalchemy import select

from app.models.health_check import HcRemediation
from app.models.workitem import WorkItem
from app.services import hc_queues
from app.services.acceptance_cases import counts as case_counts
from app.services.acceptance_cases import scope as case_scope
from app.services.action_queues.context import QueueContext
from app.services.action_queues.sources import cases
from app.services.action_queues.types import CONTRACTOR, COORDINATOR, PM
from app.services.drive_test_analytics import is_dt_done, is_onair

#: The drive-test steps staff see, in the order a site passes through them.
STAFF_DT_STEPS = ("hc_assign", "hc_check", "hc_review", "fix", "dt_assign", "dt_test", "dt_review")
CONTRACTOR_DT_STEPS = ("hc_submit", "dt_todo", "dt_redo", "dt_review")
ACCEPTANCE_PARTS = ("both", "ict_only", "cra_only")


@dataclass(frozen=True)
class SiteFacts:
    """What decides which drive-test step an unfinished site is in."""

    #: The active drive test's status, if one was sent.
    test_status: str | None
    assigned: bool
    fix_open: bool
    hc_open: bool
    #: A health check result waits for the PM or coordinator.
    hc_to_review: bool
    hc_passed: bool


def staff_dt_step(facts: SiteFacts) -> str:
    """The one step a site is in; the furthest along wins."""
    if facts.test_status == "Submitted":
        return "dt_review"
    if facts.assigned:
        return "dt_test"
    if facts.fix_open:
        return "fix"
    if facts.hc_to_review:
        return "hc_review"
    if facts.hc_open:
        return "hc_check"
    return "dt_assign" if facts.hc_passed else "hc_assign"


def _breakdown(order: tuple[str, ...], found: Iterable[str]) -> dict:
    counted = {key: 0 for key in order}
    for key in found:
        counted[key] += 1
    return {"total": sum(counted.values()), "parts": [{"key": k, "count": v} for k, v in counted.items()]}


def _site_facts(wi: WorkItem, test_status: str | None, fixing: set[int]) -> SiteFacts:
    active = max((a for a in wi.assignments if a.is_active), key=lambda a: a.id, default=None)
    checked = [t for t in wi.hc_tasks if t.completed_at is not None]
    latest = max(checked, key=lambda t: (t.completed_at, t.id), default=None)
    waiting_review = latest is not None and latest.reviewed_at is None
    return SiteFacts(
        test_status=test_status,
        assigned=active is not None and active.returned_at is None,
        fix_open=wi.id in fixing,
        hc_open=any(t.completed_at is None for t in wi.hc_tasks),
        hc_to_review=waiting_review,
        hc_passed=latest is not None and latest.overall_result == "Ready" and not waiting_review,
    )


def _staff_drive_test(ctx: QueueContext) -> dict:
    """Every on-air site in scope whose drive test is not Done: the Drive test
    dashboard's Remaining figure, split by where each site is."""
    sites = [wi for wi in ctx.work_items if is_onair(wi) and not is_dt_done(wi)]
    latest = hc_queues._active_drive_test_by_work_item(ctx.db, ctx.user)
    fixing = set(ctx.db.execute(
        select(HcRemediation.work_item_id).where(HcRemediation.closed_at.is_(None))
    ).scalars())
    return _breakdown(STAFF_DT_STEPS, (
        staff_dt_step(_site_facts(wi, getattr(latest.get(wi.id), "status", None), fixing))
        for wi in sites
    ))


def _contractor_drive_test(ctx: QueueContext) -> dict:
    """The company's own unfinished sites, from the lists its pages show. A
    site on two lists counts once, under the later entry here."""
    step: dict[int, str] = {}
    for row in hc_queues.contractor_dt_submitted(ctx.db, ctx.user):
        if row["answer"] == "waiting":
            step[row["work_item_id"]] = "dt_review"
    for task, _assignment in hc_queues.open_hc_tasks(ctx.db, ctx.user):
        step[task.work_item_id] = "hc_submit"
    for row in ctx.own_drive_tests:
        step[row["work_item_id"]] = "dt_redo" if row["status"] == "sent_back" else "dt_todo"
    return _breakdown(CONTRACTOR_DT_STEPS, step.values())


def _acceptance(rows: Iterable[case_scope.CaseRow]) -> dict:
    """Villages with ICT, CRA or both not approved: waiting, rejected and filed
    ones alike."""
    sides: dict[int, set[str]] = {}
    for row in rows:
        sides.setdefault(row.village_id, set()).add(row.authority)
    names = {frozenset({"ICT", "CRA"}): "both", frozenset({"ICT"}): "ict_only", frozenset({"CRA"}): "cra_only"}
    return _breakdown(ACCEPTANCE_PARTS, (names[frozenset(s)] for s in sides.values()))


def _contractor_cases(ctx: QueueContext) -> list[case_scope.CaseRow]:
    """Every open case on the company's sites, whichever basket it is in, so a
    rejection with the PM or a team still counts as not approved."""
    return case_scope.load_cases(
        ctx.db, ctx.user, case_counts.clock(ctx.db), open_only=True,
        kind=case_scope.KIND_CONTRACTOR_READ,
    )


def build(ctx: QueueContext, role: str) -> dict | None:
    """The unfinished work for this Home, or None for a role whose Home has no
    such cards (Regional manager, problem owners)."""
    if role in (PM, COORDINATOR):
        return {"drive_test": _staff_drive_test(ctx), "acceptance": _acceptance(cases._rows(ctx))}
    if role == CONTRACTOR:
        return {"drive_test": _contractor_drive_test(ctx), "acceptance": _acceptance(_contractor_cases(ctx))}
    return None
