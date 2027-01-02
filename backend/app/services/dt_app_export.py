"""UEP-83: the lists of the Drive test app as Excel, one row per village.

The page sends the sites it shows; the rows come from the same queue the page
read, in the caller's own scope, so a file never holds a site the caller could
not open.
"""
from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, datetime

from openpyxl import Workbook
from sqlalchemy.orm import Session

from app.core import jalali
from app.models.reference import User
from app.services import dt_workflow, gap_export, hc_fixes, hc_queues, health_check, repeat_tests, site_history_list
from app.services.insights_sheet import Column, add_sheet

_COMMON = (
    Column("Site ID", lambda r: r.get("site_code"), 14),
    Column("Village ID", lambda r: r["village"].get("code"), 14),
    Column("Village", lambda r: r["village"].get("name"), 22),
    Column("Province", lambda r: r.get("province"), 22),
)
_TYPE = Column("Site type", lambda r: r.get("site_type"), 14)
_WAITING = Column("Waiting days", lambda r: r.get("days_waiting"), 14)


def _tehran_day(at: datetime | None) -> date | None:
    return at.astimezone(jalali.TEHRAN).date() if at else None


def _technologies(row: dict) -> str:
    return " ".join(row.get("requested_technologies") or row.get("technologies") or [])


_TECHNOLOGY = Column("Technology", _technologies, 16)


@dataclass(frozen=True, slots=True)
class ListExport:
    title: str
    rows: Callable[[Session, User], list[dict]]
    columns: tuple[Column, ...]


def _to_check(db: Session, user: User) -> list[dict]:
    return [r for r in health_check.get_basket(db, user) if r["assignable"]]


def _tests(tab: str) -> Callable[[Session, User], list[dict]]:
    return lambda db, user: dt_workflow.tests_list(db, user, tab=tab)["rows"]


_TESTS = (
    Column("Contractor", lambda r: r.get("contractor"), 20),
    Column("Round", lambda r: r.get("round"), 9),
    Column("Drive test", lambda r: r.get("execution_date"), 14),
    Column("SSV reports", lambda r: len(r.get("reports") or []), 13),
)
_AGING = Column("Waiting days", lambda r: r.get("aging_days"), 14, "0")

LISTS: dict[str, ListExport] = {
    "hc-assign": ListExport("Health check assignment", _to_check, (
        *_COMMON, _TYPE, _TECHNOLOGY,
        Column("Round", lambda r: r.get("round_no"), 9),
        Column("Last checked by", lambda r: r.get("previous_contractor"), 20), _WAITING,
    )),
    "dt-assign": ListExport("Drive test assignment", hc_queues.dt_assignment, (
        *_COMMON, _TYPE, _TECHNOLOGY,
        Column("Checked by", lambda r: r.get("hc_contractor"), 20),
        Column("Returned because", lambda r: r.get("returned_reason"), 32), _WAITING,
    )),
    "dt-review": ListExport("Drive test review", _tests("review"), (*_COMMON, _TECHNOLOGY, *_TESTS, _AGING)),
    "dt-with": ListExport("Drive tests with contractors", _tests("with"), (*_COMMON, _TECHNOLOGY, *_TESTS, _AGING)),
    "dt-reviewed": ListExport("Reviewed drive tests", _tests("reviewed"), (
        *_COMMON, _TECHNOLOGY, *_TESTS, Column("Outcome", lambda r: r.get("outcome"), 14),
    )),
    "problematic": ListExport("Problematic sites", hc_fixes.open_problems, (
        *_COMMON,
        Column("Problem", lambda r: r.get("category"), 20),
        Column("Contractor's comment", lambda r: r.get("comments"), 40),
        Column("Owning team", lambda r: r.get("team"), 30),
        Column("Round", lambda r: r.get("round_no"), 9),
        Column("Open days", lambda r: r.get("days_open"), 12),
        Column("Days late", lambda r: r.get("days_late"), 12),
    )),
}

_HISTORY = (
    Column("Site ID", lambda r: r["site_code"], 14),
    Column("Province", lambda r: r["province"], 22),
    Column("Times rejected", lambda r: r["rejected"], 15),
    Column("Now", lambda r: site_history_list.STEP_WORDS[r["step"]], 28),
    Column("Owning team", lambda r: ", ".join(r["teams"]), 30),
    Column("Changed", lambda r: _tehran_day(r["changed_at"]), 14),
)

#: How the app names the teams that own a problem (as frontend/src/lib/roles.js).
_TEAMS = {
    "CpgPower": "CPG Power", "CpgRolloutPM": "CPG Rollout Project Manager (On-Site)",
    "ManagedService": "Managed Service (MS)", "NwgPlanning": "NWG Planning",
    "HuaweiCleanup": "Huawei Cleanup", "CpgPso": "CPG PSO",
}


def _per_village(db: Session, rows: list[dict]) -> list[dict]:
    """A site without villages keeps one line, with those cells empty."""
    villages = dt_workflow.villages_of(db, {r["work_item_id"] for r in rows})
    return [
        {**row, "village": village}
        for row in rows for village in (villages.get(row["work_item_id"]) or [{}])
    ]


def _book(title: str, columns: tuple[Column, ...], rows: list[dict]) -> gap_export.BuiltWorkbook:
    book = Workbook(write_only=True)
    add_sheet(book, title, list(columns), rows)
    return gap_export.finish(book, len(rows))


def build(db: Session, user: User, key: str, site_ids: set[int]) -> gap_export.BuiltWorkbook:
    """The chosen sites of one list, in the order of its queue."""
    export = LISTS[key]
    rows = [r for r in export.rows(db, user) if r["work_item_id"] in site_ids]
    for row in rows:
        row["team"] = _TEAMS.get(row.get("owner_role"), row.get("owner_role"))
    return _book(export.title, export.columns, _per_village(db, rows))


def build_history(db: Session, user: User, *, q: str | None, rejected: bool) -> gap_export.BuiltWorkbook:
    """Every site of the History page that matches, not only the rows loaded."""
    page = site_history_list.site_list(db, user, q=q, rejected=rejected, limit=None)
    return _book("Site history", _HISTORY, page["rows"])


REPEAT_TITLE = "Repeat drive tests"
_REPEAT = (
    Column("Site ID", lambda r: r["site_code"], 14),
    Column("Province", lambda r: r["province"], 22),
    Column("Villages before", lambda r: r["villages_before"], 15),
    Column("Villages after", lambda r: r["villages_after"], 14),
    Column("Added villages", lambda r: ", ".join(f"{v['code']} {v['name'] or ''}".strip() for v in r["added"]), 44),
    Column("First contractor", lambda r: r["first_contractor"], 20),
    Column("First drive test", lambda r: r["first_test_on"], 16),
    Column("Second contractor", lambda r: r["contractor"], 20),
    Column("Second drive test", lambda r: r["second_test_on"] or "Open", 17),
    Column("PO", lambda r: "New PO" if r["po"] == repeat_tests.NEW_PO else "No new PO", 12),
    Column("New PO for", lambda r: ", ".join(str(v["code"]) for v in r["added"] if v["new_po"]), 30),
    Column("Why", lambda r: r["reason"], 34),
)


def build_repeats(db: Session, user: User) -> gap_export.BuiltWorkbook:
    """UEP-130: the sites drive tested a second time, one row per site."""
    return _book(REPEAT_TITLE, _REPEAT, repeat_tests.report(db, user)["rows"])


def filename(title: str) -> str:
    return f"UEP-{title.replace(' ', '-')}.xlsx"
