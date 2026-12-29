"""Which sites of a pasted list can be assigned now, and why the others cannot
(UEP-114).

A line is ready when its site is on the Assign list itself: the same rows, from
the same functions, that the page shows and the assign routes accept. Only for
the rest is a reason looked up, in the words of the screen.
"""
from __future__ import annotations

from collections import defaultdict
from collections.abc import Callable, Iterable

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.models.health_check import HcTask
from app.models.reference import User
from app.models.workitem import DriveTest, Site, WorkItem
from app.services import cpm_columns as C
from app.services import hc_queues
from app.services import health_check as hc
from app.services.site_lines import SiteLine, read_line, type_key
from app.services.visibility import apply_work_item_scope

READY, BLOCKED, REPEATED = "ready", "blocked", "repeated"

NOT_FOUND = "Not found, check the site ID"
TWO_TYPES = "Two types: add {types}"
OTHER_TYPE = "This site is {types}"
TO_REVIEW = "Drive test waits for review"
IN_TEST = "In drive test with {contractor}"
DONE = "Drive test is done"
NOT_ON_AIR = "Not on air yet"
IN_CHECK = "In health check with {contractor}"
NO_CHECK = "No health check yet"
TO_CONFIRM = "Its result waits for a check"
PROBLEM_OPEN = "A problem is still open"
CHECK_AGAIN = "Needs another health check"
PASSED = "Health check is passed"

Ready = Callable[[Session, User, list[WorkItem]], list[dict]]


def _ready_for_check(db: Session, user: User, sites: list[WorkItem]) -> list[dict]:
    return [row for row in hc.get_basket(db, user, sites) if row["assignable"]]


#: The Assign list of each process, over the sites given.
ASSIGN_LIST: dict[str, Ready] = {"hc": _ready_for_check, "dt": hc_queues.dt_assignment}


# --------------------------------------------------------------------------
# From a line to a site
# --------------------------------------------------------------------------
def _type_words(sites: Iterable[WorkItem], join: str) -> str:
    return join.join(sorted({(wi.site_type or "").capitalize() for wi in sites}))


def _sites_by_code(db: Session, user: User, lines: list[SiteLine]) -> dict[str, list[WorkItem]]:
    """The sites this person may assign, by ID. One elsewhere is not found."""
    codes = {code for line in lines for code, _ in line.cuts}
    stmt = (
        select(WorkItem)
        .where(WorkItem.deleted_at.is_(None),
               WorkItem.site_id.in_(select(Site.id).where(func.upper(Site.site_code).in_(codes))))
        .options(*hc.QUEUE_GRAPH, selectinload(WorkItem.hc_tasks).selectinload(HcTask.remediations))
    )
    found: dict[str, list[WorkItem]] = defaultdict(list)
    for wi in db.execute(apply_work_item_scope(stmt, user, db)).scalars():
        found[wi.site.site_code.upper()].append(wi)
    return found


def _find(line: SiteLine, by_code: dict[str, list[WorkItem]]) -> WorkItem | str:
    """The site a line names, or why it names none."""
    known = next(((by_code[code], kind) for code, kind in line.cuts if code in by_code), None)
    if known is None:
        return NOT_FOUND
    sites, kind = known
    if not kind:
        return sites[0] if len(sites) == 1 else TWO_TYPES.format(types=_type_words(sites, " or "))
    match = next((wi for wi in sites if type_key(wi.site_type) == kind), None)
    return match or OTHER_TYPE.format(types=_type_words(sites, " and "))


# --------------------------------------------------------------------------
# Why a site is not on the Assign list
# --------------------------------------------------------------------------
def _last_check_reason(tasks: list[HcTask]) -> str:
    done = [t for t in tasks if t.completed_at is not None]
    if not done:
        return NO_CHECK
    latest = max(done, key=lambda t: (t.completed_at, t.id))
    if latest.reviewed_at is None:
        return TO_CONFIRM
    if latest.overall_result == "Ready":
        return PASSED
    return PROBLEM_OPEN if any(r.is_open for r in latest.remediations) else CHECK_AGAIN


class _Reasons:
    """Why each of these sites cannot be assigned: the furthest step it is in."""

    def __init__(self, db: Session, user: User, sites: list[WorkItem]) -> None:
        ids = [wi.id for wi in sites]
        self.to_review = set(db.execute(
            select(DriveTest.work_item_id).where(
                DriveTest.work_item_id.in_(ids), DriveTest.is_active.is_(True), DriveTest.status == "Submitted")
        ).scalars())
        self.in_test = {r["work_item_id"]: r["contractor_name"] for r in hc_queues.dt_in_progress(db, user, sites)}

    def of(self, wi: WorkItem) -> str:
        if wi.id in self.to_review:
            return TO_REVIEW
        if wi.id in self.in_test:
            return IN_TEST.format(contractor=self.in_test[wi.id])
        if C.normalize_dt_status(wi.dt_status) == C.DT_STATUS_DONE:
            return DONE
        if not C.is_onair_stage(wi.last_stage):
            return NOT_ON_AIR
        checking = next((t for t in wi.hc_tasks if t.completed_at is None), None)
        if checking is not None:
            return IN_CHECK.format(contractor=checking.assignment.contractor.name)
        return _last_check_reason(wi.hc_tasks)


# --------------------------------------------------------------------------
# The answer
# --------------------------------------------------------------------------
def _site_cells(wi: WorkItem) -> dict:
    return {
        "work_item_id": wi.id, "site_code": wi.site.site_code, "site_type": wi.site_type,
        "province": wi.site.province.name if wi.site.province else None,
    }


def check(db: Session, user: User, process: str, texts: list[str]) -> list[dict]:
    """One row for each line, in the order of the list. The same site twice is
    ``repeated`` the second time, so it is never counted or sent twice."""
    lines = [read_line(text) for text in texts]
    by_code = _sites_by_code(db, user, lines)
    found = [_find(line, by_code) for line in lines]
    sites = list({wi.id: wi for wi in found if isinstance(wi, WorkItem)}.values())
    in_play = hc.in_play_ids(db, [wi.id for wi in sites])
    listed = ASSIGN_LIST[process](db, user, [wi for wi in sites if wi.id in in_play])
    ready = {row["work_item_id"]: row for row in hc_queues.with_villages(db, listed)}
    reasons = _Reasons(db, user, [wi for wi in sites if wi.id not in ready])

    seen: set[int] = set()
    rows = []
    for line, site in zip(lines, found, strict=True):
        row = {"text": line.text, "state": BLOCKED, "reason": None}
        if isinstance(site, str):
            row["reason"] = site
        elif site.id in seen:
            row |= {"state": REPEATED, "work_item_id": site.id}
        elif site.id in ready:
            row |= {**ready[site.id], "state": READY}
        else:
            row |= {**_site_cells(site), "reason": reasons.of(site)}
        if isinstance(site, WorkItem):
            seen.add(site.id)
        rows.append(row)
    return rows
