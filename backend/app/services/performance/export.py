"""Roles Performance workbooks, built from the payload the screen receives.

Never from a second query: a number in the file cannot differ from the one on
screen, and the main sheet has one row per row the screen shows (the tests
compare the counts). Written in openpyxl's write-only mode into a spooled
file, so a large one is streamed exactly as the Lifecycle Gaps exports are.
"""
from __future__ import annotations

import re
import tempfile
from collections.abc import Iterable
from datetime import date

from openpyxl import Workbook
from openpyxl.cell import WriteOnlyCell
from openpyxl.styles import Font

from app.core import jalali
from app.core.spreadsheet import formula_safe
from app.services.dt_site_export import cell_value
from app.services.gap_export import BuiltWorkbook

_BOLD = Font(bold=True)
_SPOOL_BYTES = 8 * 1024 * 1024

Sheet = tuple[str, list[str], Iterable[list]]


def _write(sheets: list[Sheet]) -> BuiltWorkbook:
    """Write the sheets; ``rows`` is the first (main) sheet's row count."""
    wb = Workbook(write_only=True)
    main_rows = None
    for title, header, rows in sheets:
        ws = wb.create_sheet(title)
        ws.freeze_panes = "A2"
        ws.append([_bold(ws, h) for h in header])
        count = 0
        for row in rows:
            ws.append(row)
            count += 1
        if main_rows is None:
            main_rows = count
    target = tempfile.SpooledTemporaryFile(max_size=_SPOOL_BYTES)
    wb.save(target)
    target.seek(0)
    return BuiltWorkbook(file=target, rows=main_rows or 0)


def _bold(ws, value) -> WriteOnlyCell:
    cell = WriteOnlyCell(ws, value=value)
    cell.font = _BOLD
    return cell


def _about(lines: list[tuple[str, object]]) -> Sheet:
    exported = jalali.format_shamsi(jalali.tehran_today())
    return ("About", ["Field", "Value"], [[k, v] for k, v in [*lines, ("Exported", exported)]])


def filename(tab: str, label: str, *, on: date | None = None) -> str:
    """``uep-roles-month-whole-country-1405-07-10.xlsx``: ASCII only."""
    slug = re.sub(r"[^a-z0-9]+", "-", label.lower()).strip("-") or "scope"
    day = jalali.format_shamsi(on or jalali.tehran_today()).replace("/", "-")
    return f"uep-roles-{tab}-{slug}-{day}.xlsx"


# ----- One builder per tab --------------------------------------------------


_OWNER_KINDS = {"contractor": "Contractor", "rm": "Regional manager",
                "coordinator": "Coordinator"}


def month(payload: dict) -> BuiltWorkbook:
    by_owner = payload["by"] not in ("all", "owners")
    figures = ["This month", "Last month (same day)", "Change"]
    if payload["by"] == "owners":
        header = ["Section", "Measure", "Owner kind", "Owner", *figures]
    elif by_owner:
        header = ["Section", "Measure", "Owner", *figures]
    else:
        header = ["Section", "Measure", "Unit", *figures,
                  "Villages this month", "Villages last month", "Villages change"]

    def rows():
        for section in payload["sections"]:
            for row in section["rows"]:
                if row.get("owners_by"):
                    for kind, owners in row["owners_by"].items():
                        for owner in owners:
                            yield [section["title"], row["label"], _OWNER_KINDS[kind],
                                   owner["name"], owner["now"], owner["ref"], owner["delta"]]
                    continue
                if by_owner:
                    for owner in row["owners"] or []:
                        yield [section["title"], row["label"], owner["name"],
                               owner["now"], owner["ref"], owner["delta"]]
                    continue
                v = row["villages"] or {}
                yield [section["title"], row["label"], row["unit"],
                       row["now"], row["ref"], row["delta"],
                       v.get("now"), v.get("ref"), v.get("delta")]

    m = payload["month"]
    return _write([
        ("Month", header, rows()),
        _about([
            ("Month", f"{m['year']}-{m['month']:02d}"),
            ("Compared with", f"{payload['ref_month']['year']}-{payload['ref_month']['month']:02d}"),
            ("Cut at day", payload["day"] or "whole month"),
            ("View", payload["by"]),
            ("Empty cells", "Not recorded (before Mehr 1405)"),
        ]),
    ])


_AREA_MEASURES = (("onair", "On air"), ("dt", "DT done"), ("full", "Fully approved"),
                  ("ict", "ICT approved"), ("cra", "CRA approved"))
#: UEP-40: DT-done villages still waiting for each approval.
_AREA_PENDING = (("full_pending", "Fully pending"), ("ict_pending", "ICT pending"),
                 ("cra_pending", "CRA pending"))


def _pending(measures: dict, villages: int, key: str) -> int:
    """What a measure still waits for: On air and DT done out of villages,
    the approvals out of DT-done villages (the screen's rule, UEP-38)."""
    base = villages if key in ("onair", "dt") else measures["dt"]["count"]
    return base - measures[key]["count"]


def area(payload: dict) -> BuiltWorkbook:
    """One row per breakdown member, then the scope and national on their
    own sheet. On air, DT done and Fully approved are % of villages; ICT and
    CRA are % of DT-done villages."""
    measure_header = [
        h for _k, label in _AREA_MEASURES for h in (label, f"{label} pending", f"{label} %")
    ]
    header = ["Name", "Villages", *measure_header, *(label for _k, label in _AREA_PENDING), "Compared"]

    def figures(measures: dict, villages: int) -> list:
        return [
            v
            for k, _l in _AREA_MEASURES
            for v in (measures[k]["count"], _pending(measures, villages, k), measures[k]["rate"])
        ]

    rows = (
        [r["name"], r["villages"], *figures(r["measures"], r["villages"]),
         *(r.get("pending", {}).get(k) for k, _l in _AREA_PENDING),
         "Not compared" if r["low_sample"] else "Yes"]
        for r in payload["rows"]
    )
    totals, national = payload["totals"], payload["national"]
    headline = (
        [label, totals[k]["count"], _pending(totals, totals["villages"], k),
         totals[k]["rate"], national[k]]
        for k, label in _AREA_MEASURES
    )
    return _write([
        ("Breakdown", header, rows),
        ("Scope", ["Measure", "Count", "Pending", "Rate %", "National %"],
         [["Villages", totals["villages"], None, None, None], *headline,
          *([label, totals.get(k), None, None, None] for k, label in _AREA_PENDING)]),
        _about([("Scope", payload["scope"]["label"]), ("Breakdown", payload["breakdown"]),
                ("As of", "today")]),
    ])


# ----- Status -----------------------------------------------------------------

#: Column header -> the row key it reads (:mod:`village_rows`).
_VILLAGE_COLUMNS = (
    ("Village ID", "village_id"), ("Village name", "village_name"), ("Site ID", "site_id"),
    ("Province", "province"), ("CRA region", "region"), ("Contractor", "contractor"),
    ("Coordinator", "coordinator"), ("Regional manager", "rm"), ("On air", "on_air"),
    ("Drive test status", "dt_status"), ("Drive test reason", "dt_reason"),
    ("ICT status", "ict_status"), ("ICT reason", "ict_reason"),
    ("CRA status", "cra_status"), ("CRA reason", "cra_reason"),
    ("Drive test days waiting", "dt_days"), ("ICT days waiting", "ict_days"),
    ("CRA days waiting", "cra_days"),
)
#: Left out of a contractor's file (UEP-76).
_STAFF_ONLY = {"coordinator", "rm"}


def village_table(rows: Iterable[dict], own: bool) -> tuple[list[str], Iterable[list]]:
    """Header and lines of the one-row-per-village sheet, the same on Status
    and on the Map (UEP-77)."""
    columns = [(h, k) for h, k in _VILLAGE_COLUMNS if not (own and k in _STAFF_ONLY)]
    lines = ([formula_safe(cell_value(item[key])) for _h, key in columns] for item in rows)
    return [h for h, _k in columns], lines


def status_villages(payload: dict) -> BuiltWorkbook:
    """Every Status file (UEP-76): one row per village, whichever number or
    button it came from."""
    header, rows = village_table(payload["rows"], payload["own"])
    about = _about([("Scope", payload["scope"]), ("Selection", payload["selection"]),
                    ("Rows", "One per village")])
    return _write([("Villages", header, rows), about])


def status_drill(payload: dict) -> BuiltWorkbook:
    """The list behind one Status number: one sheet, only the columns the
    panel shows, one row per village (or site)."""
    items = payload["items"]
    if payload["unit"] == "sites":
        header = ["Site ID", "Villages", "Province", "Contractor", "State", "Days"]
        rows = ([i["site_id"], i["villages"], i["province"], i["contractor"], i["state"], i["days"]]
                for i in items)
    else:
        header = ["Site ID", "Village ID", "Village name", "Province", "Contractor", "State", "Days"]
        rows = ([i["site_id"], i["village_id"], i["village_name"], i["province"],
                 i["contractor"], i["state"], i["days"]] for i in items)
    return _write([("Status", header, rows)])


def ranking_drill(payload: dict) -> BuiltWorkbook:
    """The list behind one Ranking number: one sheet, only the columns the
    panel shows. One row per credit, so the row count is the number clicked."""
    header = ["Site ID", "Village ID", "Village name", "Province", "Contractor", "State"]
    rows = ([i["site_id"], i["village_id"], i["village_name"], i["province"], i["contractor"], i["state"]]
            for i in payload["items"])
    return _write([("Ranking", header, rows)])


# ----- Daybook (UEP-43b) --------------------------------------------------------


def daybook_drill(payload: dict) -> BuiltWorkbook:
    """The list behind one Daybook number: one sheet, only the columns the
    panel shows, one row per site (DT done) or village."""
    items = payload["items"]
    if payload["unit"] == "sites":
        header = ["Site ID", "Villages", "Province", "Contractor", "State", "Detail"]
        rows = ([i["site_id"], i["villages"], i["province"], i["contractor"], i["state"], i["detail"]]
                for i in items)
    else:
        header = ["Site ID", "Village ID", "Village name", "Province", "Contractor", "State", "Detail"]
        rows = ([i["site_id"], i["village_id"], i["village_name"], i["province"], i["contractor"],
                 i["state"], i["detail"]] for i in items)
    return _write([("Daybook", header, rows)])


def daybook(payload: dict, activity: list[dict]) -> BuiltWorkbook:
    """The screen's "Who is moving" rows (quiet ones after) and the period's
    whole activity list."""
    header = ["Name", "DT done (sites)", "Filed (villages)", "Approved (villages)",
              "Rejected (villages)", "vs usual", "Waiting", "Last action (days ago)"]
    rows = [[r["name"], r["dt"], r["filed"], r["approved"], r["rejected"], r["delta"]["text"], None, None]
            for r in payload["rows"]]
    rows += [[q["name"], None, None, None, None, None, q["waiting"], q["last_days"]]
             for q in payload["quiet"]]
    act = ["Time (Tehran)", "Type", "Authority", "Site ID", "Villages", "Letter", "Contractor",
           "Province", "By"]
    act_rows = ([i["at"], i["type"], i["authority"], i["site_code"], i["village_count"], i["letter"],
                 i["contractor"], i["province"], i["by"]] for i in activity)
    return _write([("Who is moving", header, rows), ("Activity", act, act_rows)])
