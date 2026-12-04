"""The first sheet of an Excel letter attachment, as rows (UEP-32 §4.4).

Read-only and capped: the validation page's Excel tab shows at most
``MAX_ROWS`` rows by ``MAX_COLS`` columns and says when there was more.
Formulas show their cached value; nothing is evaluated or executed.
"""
from __future__ import annotations

import io
from dataclasses import dataclass
from datetime import date, datetime

from openpyxl import load_workbook

MAX_ROWS = 1000
MAX_COLS = 26


class SheetError(ValueError):
    """The file is not a workbook UEP can read."""


@dataclass(frozen=True)
class Sheet:
    name: str
    columns: list[str]
    rows: list[list[str | None]]
    truncated: bool


def _cell(value) -> str | None:
    if value is None:
        return None
    if isinstance(value, datetime | date):
        return value.isoformat()
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value)


def _letter(index: int) -> str:
    return chr(ord("A") + index)


def first_sheet(content: bytes) -> Sheet:
    try:
        book = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    except Exception as exc:  # openpyxl raises many types for a bad file
        raise SheetError("The workbook could not be read") from exc
    try:
        ws = book.worksheets[0]
        rows: list[list[str | None]] = []
        truncated = False
        width = 0
        for i, raw in enumerate(ws.iter_rows(values_only=True)):
            if i >= MAX_ROWS:
                truncated = True
                break
            if len(raw) > MAX_COLS:
                truncated = True
            cells = [_cell(v) for v in raw[:MAX_COLS]]
            while cells and cells[-1] is None:
                cells.pop()
            width = max(width, len(cells))
            rows.append(cells)
        while rows and not rows[-1]:
            rows.pop()
        rows = [r + [None] * (width - len(r)) for r in rows]
        return Sheet(ws.title, [_letter(i) for i in range(width)], rows, truncated)
    finally:
        book.close()
