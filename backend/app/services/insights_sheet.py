"""The look of an Insights Excel sheet, for the Map (UEP-77) and Activity
(UEP-78): a yellow header that stays in view, a filter, and a total row the
filter leaves out, so sorting never moves it. Written in openpyxl's
write-only mode.
"""
from __future__ import annotations

from collections.abc import Callable, Iterable
from dataclasses import dataclass

from openpyxl import Workbook
from openpyxl.cell import WriteOnlyCell
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from app.core.spreadsheet import formula_safe
from app.services.dt_site_export import cell_value

DEFAULT_WIDTH = 14
_HEADER_FONT = Font(bold=True, color="1A1A1A")
_HEADER_FILL = PatternFill("solid", fgColor="FFCC00")
_HEADER_ALIGN = Alignment(vertical="center", wrap_text=True)
_TOTAL_FONT = Font(bold=True)
_TOTAL_BORDER = Border(top=Side(style="thin"))
_HEADER_HEIGHT = 32


@dataclass(frozen=True, slots=True)
class Column:
    header: str
    read: Callable[[dict], object]
    width: int = DEFAULT_WIDTH
    number_format: str | None = None


def _header_cell(ws, text: str) -> WriteOnlyCell:
    cell = WriteOnlyCell(ws, value=text)
    cell.font, cell.fill, cell.alignment = _HEADER_FONT, _HEADER_FILL, _HEADER_ALIGN
    return cell


def open_sheet(book: Workbook, title: str, headers: list[str], widths: Iterable[int]):
    """A sheet with the yellow header; header and first column stay in view."""
    ws = book.create_sheet(title)
    ws.freeze_panes = "B2"
    ws.row_dimensions[1].height = _HEADER_HEIGHT
    for index, width in enumerate(widths, start=1):
        ws.column_dimensions[get_column_letter(index)].width = width
    ws.append([_header_cell(ws, text) for text in headers])
    return ws


def filter_on(ws, columns: int, rows: int) -> None:
    ws.auto_filter.ref = f"A1:{get_column_letter(columns)}{rows + 1}"


def _cell(ws, column: Column, row: dict, *, is_total: bool) -> WriteOnlyCell:
    value = column.read(row)
    cell = WriteOnlyCell(ws, value=None if value is None else formula_safe(cell_value(value)))
    if column.number_format:
        cell.number_format = column.number_format
    if is_total:
        cell.font, cell.border = _TOTAL_FONT, _TOTAL_BORDER
    return cell


def add_sheet(book: Workbook, title: str, columns: list[Column], rows: list[dict],
              total: dict | None = None) -> None:
    """One line per row, then the total below the filter."""
    ws = open_sheet(book, title, [c.header for c in columns], (c.width for c in columns))
    for row in rows:
        ws.append([_cell(ws, c, row, is_total=False) for c in columns])
    if total is not None:
        ws.append([_cell(ws, c, total, is_total=True) for c in columns])
    filter_on(ws, len(columns), len(rows))
