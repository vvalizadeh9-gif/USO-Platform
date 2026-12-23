"""The Resolution 283 result of a drive test as Excel, for the file of an audit
(``GET /drive-tests/{id}/result.xlsx``, UEP-85): one row per village with who
uploaded its report, when it was checked and by which rules, then one row per
item with its value and limit.
"""
from __future__ import annotations

from datetime import datetime

from openpyxl import Workbook

from app.core.jalali import TEHRAN
from app.models.workitem import DriveTest, DriveTestEvidence, Village
from app.services import gap_export
from app.services.insights_sheet import Column, add_sheet

_RESULTS = {"green": "Passed", "red": "Failed"}
_REPORTS = [
    Column("Village", lambda r: r["village"], 26), Column("Village code", lambda r: r["code"]),
    Column("Result", lambda r: r["result"]), Column("Items passed", lambda r: r["passed"]), Column("Items checked", lambda r: r["total"]),
    Column("Report file", lambda r: r["file"], 38), Column("Size (bytes)", lambda r: r["size"]),
    Column("Uploaded by", lambda r: r["sent_by"], 24), Column("Checked (Tehran time)", lambda r: r["checked_at"], 22),
    Column("Rules", lambda r: r["rules"], 60), Column("SHA-256 of the file", lambda r: r["sha256"], 70),
    Column("Not in the report", lambda r: r["missing"], 60), Column("Notes", lambda r: r["warnings"], 60),
]
_ITEMS = [
    Column("Village", lambda r: r["village"], 26), Column("Village code", lambda r: r["code"]),
    Column("Technology", lambda r: r["tech"]), Column("Item", lambda r: r["label"], 28), Column("Measured as", lambda r: r["rule"], 34),
    Column("Value", lambda r: r["value"]), Column("Needs at least", lambda r: r["limit"]), Column("Unit", lambda r: r["unit"]),
    Column("Result", lambda r: r["result"]), Column("Note", lambda r: r["note"], 50),
]


def _tehran(iso: str | None) -> str | None:
    return datetime.fromisoformat(iso).astimezone(TEHRAN).strftime("%Y-%m-%d %H:%M") if iso else None


def _report_row(place: dict, ev: DriveTestEvidence) -> dict:
    check = ev.report_check or {}
    audit = check.get("audit") or {}
    return {
        **place, "result": _RESULTS.get(check.get("status"), "Not checked"),
        "passed": check.get("passed"), "total": check.get("total"), "file": ev.original_filename, "size": ev.size_bytes,
        "sent_by": audit.get("sent_by"), "checked_at": _tehran(audit.get("checked_at")), "rules": audit.get("rules"),
        "sha256": ev.sha256, "missing": ", ".join(check.get("missing", [])), "warnings": " ".join(check.get("warnings", [])),
    }


def build(dt: DriveTest, villages: dict[int, Village]) -> gap_export.BuiltWorkbook:
    reports, items = [], []
    for ev in sorted(dt.evidence, key=lambda e: e.id):
        village = villages.get(ev.village_id)
        place = {"village": village.village_name if village else None, "code": village.village_code if village else None}
        reports.append(_report_row(place, ev))
        items.extend({**place, **c, "result": "Passed" if c["ok"] else "Failed"} for c in (ev.report_check or {}).get("criteria", []))
    book = Workbook(write_only=True)
    add_sheet(book, "Reports", _REPORTS, reports)
    add_sheet(book, "Items", _ITEMS, items)
    return gap_export.finish(book, len(reports))
