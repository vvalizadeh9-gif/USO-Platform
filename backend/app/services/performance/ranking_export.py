"""Insights > Ranking as Excel (UEP-79): the whole page, or one person's
villages. Written from the board on screen, one row per village, also when
sites are ranked."""
from __future__ import annotations

import re
import tempfile
from collections import defaultdict
from collections.abc import Iterable
from datetime import date

from openpyxl import Workbook
from sqlalchemy.orm import Session

from app.core import jalali
from app.services import kpi
from app.services.gap_export import BuiltWorkbook
from app.services.insights_sheet import Column, add_sheet
from app.services.performance import facts as F
from app.services.performance import ranking_board as B
from app.services.performance import ranking_grade as G
from app.services.performance.ranking import GROUPS
from app.services.performance.status import village_names

SHEET_VILLAGES = "Villages"
_SHEETS = {"contractor": ("Contractors", "Contractor"), "coordinator": ("Coordinators", "Coordinator"),
           "regional_manager": ("Regional managers", "Regional manager")}
WORK_LABELS = {B.WORK_DT: "Drive test", B.WORK_ICT: "ICT approval", B.WORK_CRA: "CRA approval",
               B.WORK_BOTH: "ICT and CRA"}
#: Done, and nobody wrote the day.
NO_DATE = "No date"
_DAY = "yyyy-mm-dd"
_SPOOL_BYTES = 8 * 1024 * 1024


def _read(key: str):
    return lambda row: row[key]


def _place(by: str):
    return lambda row: row["places"][by]


# ----- One sheet per league -------------------------------------------------------


def _base_header(board: B.Board) -> str:
    if board.period.by_plan:
        return "Plan by today" if board.period.is_open else "Plan"
    return "Assigned sites that are due" if board.work == B.WORK_DT else "Drive-tested villages"


def _month_text(month: B.Month) -> str:
    return f"{jalali.month_name_en(month[1])} {month[0]}"


def _person_columns(board: B.Board, group: str) -> list[Column]:
    by_plan, before = board.period.by_plan, board.before
    done = "sites tested" if board.work == B.WORK_DT else "villages approved"
    columns = [
        Column(_SHEETS[group][1], _read("name"), 28),
        Column(_base_header(board), lambda r: G.REASON_LABELS[G.NO_PLAN] if r["base"] is None else r["base"], 16),
        Column(f"Quantity: {done}", _read("qty"), 16),
        Column("Behind plan" if by_plan else "Not done", _behind, 12),
        Column("Percentage", lambda r: None if r["pct"] is None else r["pct"] / 100, 13, "0%"),
        Column("Grade", lambda r: r["grade"] or G.REASON_LABELS[r["reason"]], 24),
        Column("Place by quantity", _place(G.BY_QTY)), Column("Place by percentage", _place(G.BY_PCT)),
        Column("Place by grade", _place(G.BY_GRADE)),
    ]
    if before:
        columns.append(Column(f"Place by grade, {_month_text((before.year, before.month))}",
                              _place("grade_before"), 18))
    return columns


def _behind(row: dict) -> int | None:
    return None if row["base"] is None else max(0, row["base"] - row["qty"])


# ----- Villages -------------------------------------------------------------------


_VILLAGE_COLUMNS = [
    Column("Village ID", _read("village_id")), Column("Village name", _read("village_name"), 26),
    Column("Site ID", _read("site_id")), Column("State", _read("state"), 11),
    Column("Province", _read("province"), 26), Column("Contractor", _read("contractor"), 20),
    Column("Coordinator", _read("coordinator"), 18), Column("Regional manager", _read("regional_manager"), 18),
    Column("Assigned", _read("assigned"), 16, _DAY), Column("Drive test done", _read("tested"), 16, _DAY),
    Column("ICT approved", _read("ict"), 16, _DAY), Column("CRA approved", _read("cra"), 16, _DAY),
]


def _with_villages(board: B.Board, items: list[B.Item]) -> Iterable[tuple[B.Item, F.VillageNow | None]]:
    """Each item with its villages. A site without a village keeps one row."""
    if board.work != B.WORK_DT:
        yield from ((item, item.entity) for item in items)
        return
    of_site: dict[int, list[F.VillageNow]] = defaultdict(list)
    for village in board.facts.villages:
        of_site[village.site.id].append(village)
    for item in items:
        yield from ((item, village) for village in of_site[item.site.id] or [None])


def _day_cell(done: bool, day: date | None, end: date) -> date | str | None:
    """The day, when it is inside the period's end; what came later is empty."""
    if not done:
        return None
    if day is None:
        return NO_DATE
    return day if day <= end else None


def village_rows(db: Session, board: B.Board, items: list[B.Item]) -> list[dict]:
    pairs = sorted(_with_villages(board, items),
                   key=lambda p: (board.codes[p[0].site.id] or "", p[1].id if p[1] else 0))
    names = village_names(db, [v.id for _i, v in pairs if v])
    end = board.period.end

    def row(item: B.Item, village: F.VillageNow | None) -> dict:
        code, name = names.get(village.id, (None, None)) if village else (None, None)
        site, assigned = item.site, board.assigned[item.site.id]
        return {
            "village_id": code, "village_name": name, "site_id": board.codes[site.id],
            "state": "Done" if board.count.is_done(item) else "Not done",
            "province": kpi.province_label(site.province_fa) if site.province_fa else None, **item.who,
            "assigned": assigned if assigned and assigned <= end else None,
            "tested": _day_cell(site.dt_done, site.dt_day, end),
            "ict": _day_cell(village.ict, village.ict_day, end) if village else None,
            "cra": _day_cell(village.cra, village.cra_day, end) if village else None,
        }

    return [row(item, village) for item, village in pairs]


# ----- The files --------------------------------------------------------------------


def _built(book: Workbook, rows: int) -> BuiltWorkbook:
    target = tempfile.SpooledTemporaryFile(max_size=_SPOOL_BYTES)
    book.save(target)
    target.seek(0)
    return BuiltWorkbook(file=target, rows=rows)


def page(db: Session, board: B.Board) -> BuiltWorkbook:
    """One sheet per league, then every village behind them."""
    book = Workbook(write_only=True)
    for group in GROUPS:
        add_sheet(book, _SHEETS[group][0], _person_columns(board, group), B.league_rows(board, group))
    villages = village_rows(db, board, board.counted)
    add_sheet(book, SHEET_VILLAGES, _VILLAGE_COLUMNS, villages)
    return _built(book, len(villages))


def person(db: Session, board: B.Board, group: str, name: str) -> BuiltWorkbook:
    book = Workbook(write_only=True)
    villages = village_rows(db, board, board.items_of(group, B.find_person(board, group, name)))
    add_sheet(book, SHEET_VILLAGES, _VILLAGE_COLUMNS, villages)
    return _built(book, len(villages))


def _period_words(period: B.Period) -> str:
    month = _month_text((period.year, period.month))
    return {G.SPAN_MONTH: month, G.SPAN_YEAR: f"{period.year} to {month.split()[0]}",
            G.SPAN_ALL: f"all to {month}"}[period.span]


def filename(board: B.Board, person: str = "") -> str:
    """``UEP-Ranking-Amir-Drive-test-all-to-Azar-1405.xlsx``: ASCII only."""
    words = " ".join((person, WORK_LABELS[board.work], _period_words(board.period)))
    return f"UEP-Ranking-{re.sub(r'[^A-Za-z0-9]+', '-', words).strip('-')}.xlsx"
