"""The empty CPM file: the sheet, the header row and the columns the import
reads, from the same constants (UEP-92), so the two cannot differ."""
from __future__ import annotations

import io

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

from app.services import cpm_columns as C

FILENAME = "UEP_CPM_template.xlsx"


def build() -> bytes:
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = C.SHEET_NAME
    sheet.sheet_view.rightToLeft = True
    sheet["A1"] = "CPM: fill in from the row under the headers. Do not move or delete a column."
    sheet["A1"].font = Font(bold=True)
    header_row = C.HEADER_ROW + 1
    for key, index in {**C.COL, **C.COL_HISTORY}.items():
        cell = sheet.cell(row=header_row, column=index + 1, value=C.HEADERS[key])
        cell.font, cell.fill = Font(bold=True, color="FFFFFF"), PatternFill("solid", fgColor="1D4ED8")
        cell.alignment = Alignment(vertical="center", wrap_text=True)
        sheet.column_dimensions[get_column_letter(index + 1)].width = 18
    sheet.freeze_panes = f"A{header_row + 1}"
    buffer = io.BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()
