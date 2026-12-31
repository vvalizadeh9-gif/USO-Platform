"""Explorer's Excel file: the listed sites on two sheets, one row per village.

* **Drive test** -- every listed site: its health check, its drive test
  assignment, and how long each took or has been open. A site without a هدف
  village still has its row.
* **Acceptance** -- the villages whose drive test is done: where each stands
  with ICT and with CRA, on which letter, and since when.

The rows, their order and the words for ICT and CRA are the list's own
(``explorer_list``), so the file holds what the page shows.
"""
from __future__ import annotations

from collections.abc import Iterable, Iterator
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core import jalali
from app.models.acceptance_case import STATE_REJECTED, AcceptanceCase, AcceptanceRejectionCategory
from app.models.health_check import HcTask
from app.models.workitem import WorkItem
from app.services import explorer_journey as J
from app.services import explorer_list as L
from app.services.acceptance_cases import filed
from app.services.data_import.columns import NO_LETTER
from app.services.data_import.current import tehran_day
from app.services.drive_test_analytics import effective_problem_category, is_dt_done, is_problematic
from app.services.excel_table import BAD, CODE, DARK, DATE, GOOD, GREY, NUMBER, WAIT, Column, Sheet, as_code, build
from app.services.work_item_rows import relevant_assignment

CHUNK = 1000
AUTHORITIES = ("ICT", "CRA")

STAGE_DONE, STAGE_PENDING, STAGE_CHECK, STAGE_OFF_AIR = "Done", "Pending", "Health check", "Not on air"
#: The list's stage -> the drive test's, for a site not drive-tested yet.
_STAGES = {J.STEP_ON_AIR: STAGE_OFF_AIR, J.STEP_HEALTH_CHECK: STAGE_CHECK}
SIDE_WORDS = {J.SIDE_APPROVED: "Approved", J.SIDE_REJECTED: "Rejected", J.SIDE_PENDING: "Pending"}

#: The list's words for ``explorer_list.SSV_PLACES``.
SSV_WORDS = {"none": "Not sent", "ict_hq": "With ICT HQ", "ict": "With ICT provinces", "cra": "With CRA regions"}

_RESULT_MARKS = (("Approved", GOOD), ("Rejected", BAD), ("Pending", WAIT))

DRIVE_TEST_COLUMNS = [
    Column("Site ID", "site_code", 12),
    Column("Type", "type", 14),
    Column("Requested Technology", "technology", 14),
    Column("QTY of Hadaf Villages", "hadaf_villages", 13, NUMBER),
    Column("Village ID", "village_code", 13, CODE),
    Column("Province", "province", 20),
    Column("Village Name", "village_name", 24),
    Column("Site Contractor", "site_contractor", 24),
    Column("DT Contractor", "dt_contractor", 24),
    Column("Stage", "dt_stage", 15, marks=((STAGE_DONE, GOOD), (STAGE_PENDING, WAIT), (STAGE_CHECK, WAIT))),
    Column("Health Check Assignment", "hc_assigned", 15, DATE),
    Column("Health Check Feedback", "hc_feedback", 30, marks=(("Ready", GOOD), ("Not ready", BAD), ("Problematic", BAD))),
    Column("DT Assignment", "dt_assigned", 15, DATE),
    Column("DT Done Date", "dt_done", 15, DATE),
    Column("SSV Letter", "ssv_letter", 18),
    Column("Aging of Health Check (days)", "hc_days", 16, NUMBER),
    Column("Aging of DT Done (days)", "dt_days", 16, NUMBER),
]


def _side_columns(authority: str, tone) -> list[Column]:
    key = authority.lower()
    return [
        Column(f"{authority} Status", f"{key}_status", 13, tone=tone, marks=_RESULT_MARKS),
        Column(f"{authority} Letter Number", f"{key}_letter", 18, tone=tone),
        Column(f"{authority} Letter Date", f"{key}_letter_date", 14, tone=tone),
        Column(f"{authority} Days Waiting", f"{key}_days", 12, NUMBER, tone=tone),
        Column(f"{authority} Reject Reason", f"{key}_reason", 24, tone=tone),
    ]


ACCEPTANCE_COLUMNS = [
    Column("Site ID", "site_code", 12),
    Column("Type", "type", 14),
    Column("Village ID", "village_code", 13, CODE),
    Column("Village Name", "village_name", 24),
    Column("Province", "province", 20),
    Column("DT Contractor", "dt_contractor", 24),
    Column("Requested Technology", "technology", 14),
    Column("DT Done Date", "dt_done", 15, DATE),
    Column("Acceptance", "acceptance", 26, marks=(("Accepted", GOOD), ("Rejected", BAD), ("Waiting", WAIT))),
    *_side_columns("ICT", DARK),
    *_side_columns("CRA", GREY),
]


def _chunks(ids: Iterable[int]) -> Iterator[list[int]]:
    wanted = list(ids)
    for start in range(0, len(wanted), CHUNK):
        yield wanted[start:start + CHUNK]


# --------------------------------------------------------------------------
# The drive test
# --------------------------------------------------------------------------
def _drive_test_facts(db: Session, ids: list[int], today: date) -> dict[int, dict]:
    stmt = select(WorkItem).options(
        selectinload(WorkItem.assignments), selectinload(WorkItem.health_checks),
        selectinload(WorkItem.hc_tasks).selectinload(HcTask.assignment),
    )
    return {
        wi.id: drive_test_facts(wi, today)
        for chunk in _chunks(ids) for wi in db.execute(stmt.where(WorkItem.id.in_(chunk))).scalars()
    }


def drive_test_facts(wi: WorkItem, today: date) -> dict:
    """A site's drive test columns. An open step counts its days up to today."""
    task = max(wi.hc_tasks, key=lambda t: t.id, default=None)
    checked_from = tehran_day(task.assignment.assigned_at) if task else None
    checked_on = tehran_day(task.completed_at) if task else None
    assignment = relevant_assignment(wi)
    assigned_on = tehran_day(assignment.assigned_at) if assignment else None
    tested = is_dt_done(wi)
    tested_on = wi.dt_date_gregorian if tested else None
    return {
        "hc_assigned": checked_from, "hc_feedback": _feedback(wi, task),
        "hc_days": J.days_between(checked_from, checked_on or (None if tested else today)),
        "dt_assigned": assigned_on, "dt_done": tested_on,
        "dt_days": J.days_between(assigned_on, tested_on if tested else today),
    }


def _feedback(wi: WorkItem, task: HcTask | None) -> str | None:
    """What the last health check said, in UEP or, before it, in the CPM file."""
    if task is not None:
        if task.overall_result is None:
            return "Waiting for the result"
        return "Ready" if task.overall_result == "Ready" else _with_reason("Not ready", wi, task.problem_category)
    if is_problematic(wi):
        return _with_reason("Problematic", wi)
    return "Ready" if any(h.status == "Ready" for h in wi.health_checks) else None


def _with_reason(word: str, wi: WorkItem, reason: str | None = None) -> str:
    reason = reason or effective_problem_category(wi)
    return f"{word}: {reason}" if reason else word


# --------------------------------------------------------------------------
# Acceptance
# --------------------------------------------------------------------------
def _letters(db: Session, authority: str, ids: list[int]) -> dict[int, filed.Filed]:
    """Village id -> the result that counts today, for its letter."""
    current = filed.current_results(db, authority, ids)
    found = filed.load(db, list(current.values()))
    return {village: found[result] for village, result in current.items() if result in found}


def _cases(db: Session, authority: str, ids: list[int]) -> dict[int, tuple]:
    """Village id -> (state, since, reason) of its case."""
    c = AcceptanceCase
    return {row[0]: tuple(row[1:]) for row in db.execute(
        select(c.village_id, c.state, c.state_since, AcceptanceRejectionCategory.label)
        .outerjoin(AcceptanceRejectionCategory, c.category_id == AcceptanceRejectionCategory.id)
        .where(c.village_id.in_(ids), c.authority == authority)
    )}


def _add_sides(db: Session, rows: list[dict], today: date) -> None:
    """The ICT and CRA columns, written into ``rows``."""
    by_id = {row["village_id"]: row for row in rows}
    for ids in _chunks(by_id):
        for authority in AUTHORITIES:
            letters, cases = _letters(db, authority, ids), _cases(db, authority, ids)
            for village_id in ids:
                _add_side(by_id[village_id], authority.lower(), letters.get(village_id), cases.get(village_id), today)


def _add_side(row: dict, key: str, letter: filed.Filed | None, case: tuple | None, today: date) -> None:
    status = row[key]
    state, since, reason = case or (None, row["dt_done"], None)
    number = letter.letter_no if letter and letter.letter_no != NO_LETTER else None
    row |= {
        f"{key}_status": SIDE_WORDS[status], f"{key}_letter": number,
        f"{key}_letter_date": jalali.format_shamsi(letter.letter_date) if letter else None,
        f"{key}_days": None if status == J.SIDE_APPROVED else J.days_between(since, today),
        f"{key}_reason": reason if status == J.SIDE_REJECTED and state == STATE_REJECTED else None,
    }


def acceptance_word(ict: str, cra: str) -> str:
    """Both answers in one: what a reader filters on first."""
    sides = dict(zip(AUTHORITIES, (ict, cra), strict=True))
    for status, word in ((J.SIDE_REJECTED, "Rejected by"), (J.SIDE_PENDING, "Waiting for")):
        names = [name for name, said in sides.items() if said == status]
        if names:
            return f"{word} {' and '.join(names)}"
    return "Accepted"


# --------------------------------------------------------------------------
# The file
# --------------------------------------------------------------------------
def _site_columns(row: dict, facts: dict) -> dict:
    return {
        **row, **facts, "technology": " ".join(row["requested_technology"]),
        "dt_contractor": row["dt_contractor"]["name"] if row["dt_contractor"] else None,
        "ssv_letter": SSV_WORDS.get(row["ssv"]),
        "dt_stage": STAGE_DONE if row["is_tested"] else _STAGES.get(row["stage"], STAGE_PENDING),
    }


def workbook(db: Session, user, query: L.ListQuery, *, limit: int, today: date | None = None) -> bytes:
    today = today or jalali.tehran_today()
    listed = L.export_rows(db, user, query, limit=limit)
    facts = _drive_test_facts(db, [r["id"] for r in listed], today)
    rows = [_site_columns(r, facts[r["id"]]) for r in L.export_villages(db, user, query, listed)]
    for row in rows:
        row["village_code"] = as_code(row["village_code"])
    tested = [r for r in rows if r["is_tested"] and r["village_id"] is not None]
    _add_sides(db, tested, today)
    for row in tested:
        row["acceptance"] = acceptance_word(row["ict"], row["cra"])
    return build([Sheet("Drive test", DRIVE_TEST_COLUMNS, rows), Sheet("Acceptance", ACCEPTANCE_COLUMNS, tested)])
