"""UEP-71: the Insights Map's figures as an Excel workbook.

Built from the same payload ``gaps.coverage_map`` returns, so the file holds
exactly what the map shows and follows the same scope rules. Three sheets:
Summary (the country), Provinces and CRA regions.
"""
from __future__ import annotations

from io import BytesIO

from openpyxl import Workbook
from openpyxl.styles import Font

STEPS = (
    ("assigned", "Assignment"),
    ("on_air", "On air"),
    ("dt", "DT done"),
)
APPROVALS = (("ict", "ICT approved"), ("cra", "CRA approved"))
UNITS = (("sites", "sites"), ("villages", "villages"))


def _percent(part: int, whole: int) -> float | None:
    return round(part * 100 / whole, 1) if whole else None


def _header() -> list[str]:
    cols = ["Name"]
    for _key, label in (*STEPS, *APPROVALS, ("both", "Approved by both")):
        for _unit, unit_label in UNITS:
            cols += [f"{label} {unit_label}", f"{label} {unit_label} %"]
    return [*cols, "ICT pending villages", "CRA pending villages"]


def _line(name: str, detail: dict) -> list:
    delivery = detail["delivery"]
    steps = {
        **delivery,
        "ict": detail["ict"]["approved"],
        "cra": detail["cra"]["approved"],
        "both": detail["both"]["approved"],
    }
    out: list = [name]
    for key in ("assigned", "on_air", "dt", "ict", "cra", "both"):
        for unit, _ in UNITS:
            value = steps[key][unit]
            out += [value, None if key == "assigned" else _percent(value, delivery["assigned"][unit])]
    return [*out, detail["ict"]["pending"]["villages"], detail["cra"]["pending"]["villages"]]


def build(payload: dict) -> bytes:
    book = Workbook()
    sheets = {
        "Summary": [("National", payload["total"]["detail"])],
        "Provinces": [(r["name"], r["detail"]) for r in payload["provinces"] if r["key"]],
        "CRA regions": [(r["name"], r["detail"]) for r in payload["regions"]],
    }
    book.remove(book.active)
    for title, rows in sheets.items():
        ws = book.create_sheet(title)
        ws.append(_header())
        for cell in ws[1]:
            cell.font = Font(bold=True)
        for name, detail in rows:
            ws.append(_line(name, detail))
        ws.freeze_panes = "B2"
        ws.column_dimensions["A"].width = 28
    buffer = BytesIO()
    book.save(buffer)
    return buffer.getvalue()
