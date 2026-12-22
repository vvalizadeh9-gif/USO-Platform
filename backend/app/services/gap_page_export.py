"""The Lifecycle gaps page as Excel (``GET /gaps/export.xlsx``, UEP-80): one
sheet per grouping of the side panel with every gap and the page's own totals,
then one row per village that is in at least one gap.

``services/gaps.py`` decides the figures and the villages
(:func:`gaps.page_figures`); this module only writes them.
"""
from __future__ import annotations

from datetime import date

from openpyxl import Workbook
from sqlalchemy.orm import Session

from app.core import jalali
from app.services import gap_export, gaps, kpi
from app.services.insights_sheet import Column, add_sheet

#: Grouping -> the sheet's name, and the title of its first column.
_SHEETS = {
    gaps.LENS_PROVINCE: ("Provinces", "Province"),
    kpi.LENS_COORDINATOR: ("Coordinators", "Coordinator"),
    kpi.LENS_REGION: ("CRA regions", "CRA region"),
    kpi.LENS_RM: ("Regional managers", "Regional manager"),
}


def _columns(first: str, shown: tuple[gaps.Gap, ...]) -> list[Column]:
    return [
        Column(first, lambda row: row["name"], 28),
        *(Column(gaps.EXPORT_TITLES[gap.key], lambda row, key=gap.key: row[key], 17) for gap in shown),
    ]


def _line(name: str, cell: gaps.GapCell, shown: tuple[gaps.Gap, ...]) -> dict:
    return {"name": name, **{gap.key: getattr(cell, gap.count) for gap in shown}}


def build(db: Session, user) -> gap_export.BuiltWorkbook:
    page = gaps.page_figures(db, user)
    book = Workbook(write_only=True)
    total = _line("Total", page.total, page.gaps)
    for lens, holders in page.owners.items():
        sheet, first = _SHEETS[lens]
        rows = [_line(name, cell, page.gaps) for name, cell in holders]
        add_sheet(book, sheet, _columns(first, page.gaps), rows, total)
    count = gap_export.add_villages(book, page.villages, page.omit)
    return gap_export.finish(book, count)


def filename(generated_on: date | None = None) -> str:
    """``UEP-Lifecycle-gaps-1405-10-01.xlsx``."""
    day = jalali.format_shamsi(generated_on or jalali.tehran_today()) or ""
    return f"UEP-Lifecycle-gaps-{day.replace('/', '-')}.xlsx"
