"""Excel files made of real tables: a header that stays in view and filters,
striped rows, true dates and numbers, and pages that print on one width.

A column says how it is read, its width, its number format and its header's
colour; :func:`build` lays any number of sheets out the same way.
"""
from __future__ import annotations

import io
from collections.abc import Sequence
from dataclasses import dataclass

from openpyxl import Workbook
from openpyxl.formatting.rule import FormulaRule
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.table import Table, TableStyleInfo

from app.core.spreadsheet import formula_safe
from app.services.dt_site_export import cell_value

DATE = "dd mmm yyyy"
NUMBER = "#,##0"
#: An ID made of digits: a number, without separators.
CODE = "0"

FONT = "Calibri"
_INK, _WHITE = "1A1A1A", "FFFFFF"
_HEADER_HEIGHT, _ROW_HEIGHT = 36, 18
_STRIPES = TableStyleInfo(name="TableStyleLight1", showRowStripes=True)


@dataclass(frozen=True, slots=True)
class Tone:
    """A header's colours."""

    fill: str
    text: str = _INK


YELLOW, DARK, GREY = Tone("FFCC00"), Tone(_INK, _WHITE), Tone("55554F", _WHITE)

#: The mark of a value's cell: (text colour, fill colour).
GOOD, BAD, WAIT = ("0B7A5B", "E3F3ED"), ("C02A30", "FBE9E9"), ("7A5A00", "FFF6D1")


@dataclass(frozen=True, slots=True)
class Column:
    header: str
    key: str
    width: int = 14
    number_format: str | None = None
    tone: Tone = YELLOW
    #: First letters of a value -> its mark.
    marks: tuple[tuple[str, tuple[str, str]], ...] = ()

    @property
    def is_centred(self) -> bool:
        return self.number_format in (DATE, NUMBER)


@dataclass(frozen=True, slots=True)
class Sheet:
    title: str
    columns: Sequence[Column]
    rows: Sequence[dict]


def as_code(text: str | None) -> int | str | None:
    """A code of digits as a number, unless that would change it ("007")."""
    return int(text) if text and text.isascii() and text.isdigit() and str(int(text)) == text else text


def build(sheets: Sequence[Sheet]) -> bytes:
    book = Workbook()
    book.remove(book.active)
    for sheet in sheets:
        _write(book.create_sheet(sheet.title), sheet)
    out = io.BytesIO()
    book.save(out)
    return out.getvalue()


def _write(ws, sheet: Sheet) -> None:
    _write_header(ws, sheet.columns)
    body = [_body_style(c) for c in sheet.columns]
    for at, row in enumerate(sheet.rows, start=2):
        ws.row_dimensions[at].height = _ROW_HEIGHT
        for index, (column, style) in enumerate(zip(sheet.columns, body, strict=True), start=1):
            _write_cell(ws, at, index, column, style, row.get(column.key))
    last = len(sheet.rows) + 1
    if sheet.rows:
        _add_table(ws, sheet, last)
        for index, column in enumerate(sheet.columns, start=1):
            _add_marks(ws, column, get_column_letter(index), last)
    ws.freeze_panes = "B2"
    ws.sheet_view.showGridLines = False
    _set_page(ws)


def _write_header(ws, columns: Sequence[Column]) -> None:
    ws.row_dimensions[1].height = _HEADER_HEIGHT
    for index, column in enumerate(columns, start=1):
        cell = ws.cell(row=1, column=index, value=column.header)
        cell.font = Font(name=FONT, size=11, bold=True, color=column.tone.text)
        cell.fill = PatternFill("solid", fgColor=column.tone.fill)
        cell.alignment = Alignment(horizontal="center" if column.is_centred else "left", vertical="center", wrap_text=True)
        ws.column_dimensions[get_column_letter(index)].width = column.width


def _body_style(column: Column) -> tuple[Font, Alignment]:
    return (Font(name=FONT, size=11, color=_INK),
            Alignment(horizontal="center" if column.is_centred else "left", vertical="center"))


def _write_cell(ws, at: int, index: int, column: Column, style: tuple[Font, Alignment], value: object) -> None:
    cell = ws.cell(row=at, column=index, value=None if value is None else formula_safe(cell_value(value)))
    cell.font, cell.alignment = style
    if column.number_format:
        cell.number_format = column.number_format


def _add_table(ws, sheet: Sheet, last: int) -> None:
    ref = f"A1:{get_column_letter(len(sheet.columns))}{last}"
    table = Table(displayName=sheet.title.title().replace(" ", ""), ref=ref)
    table.tableStyleInfo = _STRIPES
    ws.add_table(table)


def _add_marks(ws, column: Column, letter: str, last: int) -> None:
    for start, (text, fill) in column.marks:
        ws.conditional_formatting.add(f"{letter}2:{letter}{last}", FormulaRule(
            formula=[f'LEFT(${letter}2,{len(start)})="{start}"'], stopIfTrue=True,
            font=Font(color=text, bold=True), fill=PatternFill("solid", bgColor=fill),
        ))


def _set_page(ws) -> None:
    ws.page_setup.orientation, ws.page_setup.paperSize = "landscape", ws.PAPERSIZE_A3
    ws.page_setup.fitToWidth, ws.page_setup.fitToHeight = 1, 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.print_title_rows = "1:1"
    ws.oddFooter.left.text, ws.oddFooter.right.text = "UEP  &A", "Page &P of &N"
