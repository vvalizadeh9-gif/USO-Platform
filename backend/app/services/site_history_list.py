"""UEP-83: Exceptions > History, one row per site.

How many times a site was rejected in a health check, where it is now and when
something last happened to it. The page of rows is chosen from a fixed number
of grouped queries, whatever the number of sites; the timeline of one site is
``health_check.site_history``.
"""
from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, timezone

from sqlalchemy import Select, func, or_, select
from sqlalchemy.orm import Session

from app.core import jalali
from app.models.health_check import HcAssignment, HcFixMove, HcRemediation, HcTask
from app.models.reference import ProblemCategory, Province, User
from app.models.submission import SubmissionItem
from app.models.workitem import Assignment, DriveTest, Site, Village, WorkItem
from app.services import workflow
from app.services.acceptance_universe import dt_done_universe
from app.services.dt_workflow import villages_of
from app.services.submissions.follow_up import went_to_ict
from app.services.tech_parser import parse_technologies
from app.services.visibility import visible_work_item_ids

#: The step a stage reads as. "submitted" is added for a DT-done site whose
#: target villages all went to ICT.
STEPS = {
    workflow.STAGE_NEW: "hc_assign",
    workflow.STAGE_HC_IN_PROGRESS: "hc_check",
    workflow.STAGE_HC_REVIEW: "hc_decide",
    workflow.STAGE_HEALTH_PROBLEM: "fixing",
    workflow.STAGE_READY: "dt_assign",
    workflow.STAGE_RETURNED: "dt_assign",
    workflow.STAGE_ASSIGNED: "dt_test",
    workflow.STAGE_DT_SUBMITTED: "dt_review",
    workflow.STAGE_DT_DONE: "dt_done",
}
SUBMITTED = "submitted"
#: The steps in words, for the Excel file (the page has the same words).
STEP_WORDS = {
    "hc_assign": "Waiting for a health check", "hc_check": "In health check",
    "hc_decide": "Result to decide", "fixing": "Problematic",
    "dt_assign": "Waiting for a drive test", "dt_test": "With contractor, drive test",
    "dt_review": "Drive test in review", "dt_done": "Drive-tested, not submitted", SUBMITTED: "Submitted to ICT",
}
SORTS = ("changed", "site", "province", "rejected")


def _aware(at: datetime | date | None) -> datetime | None:
    if at is None:
        return None
    if not isinstance(at, datetime):
        return jalali.start_of_day(at)
    return at if at.tzinfo else at.replace(tzinfo=timezone.utc)


def _last_events(scoped: Select) -> tuple[Select, ...]:
    """The latest moment of each kind of record, per site."""
    submission = select(Village.work_item_id, func.max(SubmissionItem.sent_at),
                        func.max(SubmissionItem.mojri_confirmed_at), func.max(SubmissionItem.raised_at))
    checks = select(HcTask.work_item_id, func.max(HcAssignment.assigned_at),
                    func.max(HcTask.completed_at), func.max(HcTask.reviewed_at))
    return (
        checks.join(HcAssignment, HcTask.hc_assignment_id == HcAssignment.id)
        .where(HcTask.work_item_id.in_(scoped)).group_by(HcTask.work_item_id),
        select(HcRemediation.work_item_id, func.max(HcRemediation.closed_at), func.max(HcFixMove.moved_at))
        .outerjoin(HcFixMove, HcFixMove.hc_remediation_id == HcRemediation.id)
        .where(HcRemediation.work_item_id.in_(scoped)).group_by(HcRemediation.work_item_id),
        select(Assignment.work_item_id, func.max(Assignment.assigned_at), func.max(Assignment.returned_at))
        .where(Assignment.work_item_id.in_(scoped)).group_by(Assignment.work_item_id),
        select(DriveTest.work_item_id, func.max(DriveTest.submitted_at), func.max(DriveTest.coordinator_reviewed_at))
        .where(DriveTest.work_item_id.in_(scoped)).group_by(DriveTest.work_item_id),
        submission.join(Village, SubmissionItem.village_id == Village.id)
        .where(Village.work_item_id.in_(scoped)).group_by(Village.work_item_id),
    )


def _changed(db: Session, scoped: Select) -> dict[int, datetime]:
    out: dict[int, datetime] = {}
    for stmt in _last_events(scoped):
        for work_item_id, *moments in db.execute(stmt).all():
            known = [m for m in (_aware(x) for x in moments) if m is not None]
            if known:
                out[work_item_id] = max([*known, *filter(None, [out.get(work_item_id)])])
    return out


def _rejected(db: Session, scoped: Select) -> dict[int, int]:
    return dict(db.execute(
        select(HcTask.work_item_id, func.count(HcTask.id))
        .where(HcTask.work_item_id.in_(scoped), HcTask.overall_result == "NotReady")
        .group_by(HcTask.work_item_id)
    ).all())


def _with_step(db: Session, rows: list[dict]) -> list[dict]:
    """Where each row is now, in place of its stage."""
    ids = [r["work_item_id"] for r in rows]
    submitted, teams = _submitted_sites(db, ids), _open_teams(db, ids)
    for row in rows:
        step = STEPS.get(row.pop("stage"), "hc_assign")
        row["step"] = SUBMITTED if step == "dt_done" and row["work_item_id"] in submitted else step
        row["teams"] = teams.get(row["work_item_id"], [])
    return rows


def _matching(scoped: Select, q: str | None) -> Select:
    stmt = (
        select(WorkItem.id, Site.site_code, Province.name.label("province"), WorkItem.current_stage,
               WorkItem.launch_date_gregorian)
        .join(Site, WorkItem.site_id == Site.id)
        .outerjoin(Province, Site.province_id == Province.id)
        .where(WorkItem.id.in_(scoped), WorkItem.deleted_at.is_(None))
    )
    needle = (q or "").strip()
    if not needle:
        return stmt
    villages = select(Village.work_item_id).where(
        Village.deleted_at.is_(None),
        or_(Village.village_code.icontains(needle, autoescape=True),
            Village.village_name.icontains(needle, autoescape=True)),
    )
    return stmt.where(or_(Site.site_code.icontains(needle, autoescape=True), WorkItem.id.in_(villages)))


def _submitted_sites(db: Session, ids: list[int]) -> set[int]:
    """DT-done sites whose every target village was sent, or is in Mojri."""
    left: dict[int, list[bool]] = defaultdict(list)
    for work_item_id, gone in db.execute(
        select(Village.work_item_id, went_to_ict()).join(WorkItem, Village.work_item_id == WorkItem.id)
        .where(Village.work_item_id.in_(ids), dt_done_universe(db))
    ).all():
        left[work_item_id].append(bool(gone))
    return {work_item_id for work_item_id, all_gone in left.items() if all(all_gone)}


def _open_teams(db: Session, ids: list[int]) -> dict[int, list[str]]:
    teams: dict[int, list[str]] = defaultdict(list)
    for work_item_id, name in db.execute(
        select(HcRemediation.work_item_id, ProblemCategory.name)
        .join(ProblemCategory, HcRemediation.problem_category_id == ProblemCategory.id)
        .where(HcRemediation.work_item_id.in_(ids), HcRemediation.closed_at.is_(None))
        .order_by(ProblemCategory.name)
    ).all():
        teams[work_item_id].append(name)
    return teams


def _order(rows: list[dict], sort: str, descending: bool) -> list[dict]:
    first = datetime.min.replace(tzinfo=timezone.utc)
    keys = {
        "changed": lambda r: r["changed_at"] or first,
        "site": lambda r: r["site_code"] or "",
        "province": lambda r: r["province"] or "",
        "rejected": lambda r: r["rejected"],
    }
    by_site = sorted(rows, key=keys["site"])
    return sorted(by_site, key=keys[sort], reverse=descending)


def site_list(
    db: Session, user: User, *, q: str | None = None, rejected: bool = False,
    sort: str = "changed", descending: bool = True, limit: int | None = 100,
    offset: int = 0,
) -> dict:
    """The sites something has happened to, or that are on air, in scope.
    Every one of them with no ``limit``."""
    scoped = visible_work_item_ids(user, db)
    changed, rejections = _changed(db, scoped), _rejected(db, scoped)
    rows = [
        {"work_item_id": r.id, "site_code": r.site_code, "province": r.province, "stage": r.current_stage,
         "rejected": rejections.get(r.id, 0),
         "changed_at": changed.get(r.id) or _aware(r.launch_date_gregorian)}
        for r in db.execute(_matching(scoped, q)).all()
        if r.id in changed or r.launch_date_gregorian is not None
    ]
    with_rejection = [r for r in rows if r["rejected"]]
    chosen = _order(with_rejection if rejected else rows, sort, descending)
    page = chosen[offset:] if limit is None else chosen[offset:offset + limit]
    return {"rows": _with_step(db, page), "total": len(chosen), "rejected_total": len(with_rejection)}


def site_card(db: Session, work_item_id: int) -> dict | None:
    """One site in short: where it is now, and its villages."""
    scoped = select(WorkItem.id).where(WorkItem.id == work_item_id)
    wi = db.get(WorkItem, work_item_id)
    found = db.execute(_matching(scoped, None)).one_or_none()
    if wi is None or found is None:
        return None
    row = {
        "work_item_id": wi.id, "site_code": found.site_code, "province": found.province,
        "stage": found.current_stage, "rejected": _rejected(db, scoped).get(wi.id, 0),
        "changed_at": _changed(db, scoped).get(wi.id) or _aware(found.launch_date_gregorian),
        "site_type": wi.site_type, "technologies": parse_technologies(wi.requested_technology),
        "villages": villages_of(db, [wi.id]).get(wi.id, []),
    }
    return _with_step(db, [row])[0]
