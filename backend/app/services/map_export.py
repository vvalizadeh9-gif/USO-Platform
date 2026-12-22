"""The Insights Map as an Excel workbook (UEP-71, UEP-77).

Three sheets. **Provinces** and **CRA regions** are written from the payload
``gaps.coverage_map`` returns, so the file holds exactly what the map shows.
**Villages** has one row per village, the rows of the Status files, of the
whole scope or of the place chosen on the map.

Shares are real percentages with the bases of the page: on air of all sites,
drive test of on-air sites, approvals of drive-tested villages.
"""
from __future__ import annotations

import re
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from io import BytesIO

from fastapi import HTTPException
from openpyxl import Workbook
from openpyxl.cell import WriteOnlyCell
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from sqlalchemy.orm import Session

from app.core import jalali
from app.core.spreadsheet import formula_safe
from app.services import gaps, kpi
from app.services.performance import groupings
from app.services.performance.export import village_table
from app.services.performance.village_rows import place_villages

SHEET_PROVINCES, SHEET_REGIONS, SHEET_VILLAGES = "Provinces", "CRA regions", "Villages"
NATIONAL, OWN_AREA, NO_PROVINCE = "National", "Your area", "No province"
_PERCENT = "0%"
_HEADER_FONT = Font(bold=True, color="1A1A1A")
_HEADER_FILL = PatternFill("solid", fgColor="FFCC00")
_HEADER_ALIGN = Alignment(vertical="center", wrap_text=True)
_TOTAL_FONT = Font(bold=True)
_TOTAL_BORDER = Border(top=Side(style="thin"))
_HEADER_HEIGHT = 32
_NAME_WIDTH, _WIDTH = 26, 14


@dataclass(frozen=True, slots=True)
class Step:
    """One layer of the map: its words, and the unit its share is counted in."""

    key: str
    name: str
    pending: str
    unit: str


STEPS = (
    Step(gaps.STRETCH_ONAIR, "On air", "On air pending", "sites"),
    Step(gaps.STRETCH_DT, "Drive test done", "Drive test pending", "sites"),
    Step(gaps.STRETCH_ICT, "ICT approved", "ICT pending", "villages"),
    Step(gaps.STRETCH_CRA, "CRA approved", "CRA pending", "villages"),
    Step(gaps.STRETCH_BOTH, "Both approved", "Both pending", "villages"),
)


@dataclass(frozen=True, slots=True)
class Column:
    header: str
    read: Callable[[dict], object]
    width: int = _WIDTH
    number_format: str | None = None


@dataclass(frozen=True, slots=True)
class MapExport:
    content: bytes
    filename: str


# ----- What a line says -------------------------------------------------------


def _share(step: Step, row: dict) -> float | None:
    part = row[step.key][step.unit]
    return part["approved"] / part["reached"] if part["reached"] else None


def _pending(step: Step, row: dict) -> int:
    part = row[step.key][step.unit]
    return part["reached"] - part["approved"]


def _step_columns(step: Step) -> list[Column]:
    return [
        Column(f"{step.name} sites", lambda r: r[step.key]["sites"]["approved"]),
        Column(f"{step.name} villages", lambda r: r[step.key]["villages"]["approved"]),
        Column(f"{step.name} %", lambda r: _share(step, r), number_format=_PERCENT),
        Column(f"{step.pending} {step.unit}", lambda r: _pending(step, r)),
    ]


def _place_columns(label: str, *, with_region: bool) -> list[Column]:
    region = [Column("CRA region", lambda r: r.get("region"))] if with_region else []
    return [
        Column(label, lambda r: r["name"], _NAME_WIDTH),
        *region,
        Column("Total sites", lambda r: r["detail"]["delivery"]["assigned"]["sites"]),
        Column("Total villages", lambda r: r["detail"]["delivery"]["assigned"]["villages"]),
        *(column for step in STEPS for column in _step_columns(step)),
    ]


def _place_rows(rows: Iterable[dict], total: dict) -> list[dict]:
    """The places by name, then what has no place, then the total."""
    placed, unplaced = [], []
    for row in rows:
        if row["attribution"] == gaps.OWNED:
            placed.append(row)
        elif row["attribution"] == gaps.UNKNOWN_PROVINCE:
            unplaced.append({**row, "name": NO_PROVINCE})
        else:
            unplaced.append(row)
    return [*sorted(placed, key=lambda r: r["name"].casefold()), *unplaced, total]


# ----- Sheets -----------------------------------------------------------------


def _header_cell(ws, text: str) -> WriteOnlyCell:
    cell = WriteOnlyCell(ws, value=text)
    cell.font, cell.fill, cell.alignment = _HEADER_FONT, _HEADER_FILL, _HEADER_ALIGN
    return cell


def _open_sheet(book: Workbook, title: str, headers: list[str], widths: Iterable[int]):
    """A sheet with the yellow header; header and first column stay in view."""
    ws = book.create_sheet(title)
    ws.freeze_panes = "B2"
    ws.row_dimensions[1].height = _HEADER_HEIGHT
    for index, width in enumerate(widths, start=1):
        ws.column_dimensions[get_column_letter(index)].width = width
    ws.append([_header_cell(ws, text) for text in headers])
    return ws


def _filter_on(ws, columns: int, rows: int) -> None:
    ws.auto_filter.ref = f"A1:{get_column_letter(columns)}{rows + 1}"


def _place_cell(ws, column: Column, row: dict, *, is_total: bool) -> WriteOnlyCell:
    cell = WriteOnlyCell(ws, value=formula_safe(column.read(row)))
    if column.number_format:
        cell.number_format = column.number_format
    if is_total:
        cell.font, cell.border = _TOTAL_FONT, _TOTAL_BORDER
    return cell


def _add_places(book: Workbook, title: str, columns: list[Column], rows: list[dict]) -> None:
    ws = _open_sheet(book, title, [c.header for c in columns], (c.width for c in columns))
    last = len(rows) - 1
    for index, row in enumerate(rows):
        ws.append([_place_cell(ws, c, row, is_total=index == last) for c in columns])
    # The total stays out of the filter, so sorting never moves it.
    _filter_on(ws, len(columns), last)


def _add_villages(book: Workbook, villages: dict) -> None:
    header, lines = village_table(villages["rows"], villages["own"])
    ws = _open_sheet(book, SHEET_VILLAGES, header, (_WIDTH + 4 for _ in header))
    for line in lines:
        ws.append(line)
    _filter_on(ws, len(header), len(villages["rows"]))


# ----- The file ---------------------------------------------------------------


def _chosen(payload: dict, province: str | None, region: str | None) -> tuple[str, str] | None:
    """The place asked for, as ``(grouping, key)``. A limited account may only
    name a place on its own map."""
    if province and region:
        raise HTTPException(422, "Choose a province or a CRA region, not both")
    if not (province or region):
        return None
    group, key, known = (
        (groupings.G_PROVINCE, province, {r["key"] for r in payload["provinces"]})
        if province
        else (groupings.G_REGION, region, {r["name"] for r in payload["regions"]
                                           if r["attribution"] == gaps.OWNED})
    )
    if key not in known:
        if payload["scoped"]:
            raise HTTPException(403, "You may only export your own area")
        raise HTTPException(422, f"Unknown {group}")
    return group, key


def _filename(place: tuple[str, str] | None) -> str:
    """``UEP-Map-Fars-2026-12-22.xlsx``: ASCII only."""
    group, key = place or (None, "")
    name = kpi.province_label(key) if group == groupings.G_PROVINCE else key
    slug = re.sub(r"[^A-Za-z0-9]+", "-", name.replace("&", "and")).strip("-")
    return "-".join(filter(None, ("UEP-Map", slug, jalali.tehran_today().isoformat()))) + ".xlsx"


def build(db: Session, user, *, province: str | None = None, region: str | None = None) -> MapExport:
    payload = gaps.coverage_map(db, user)
    place = _chosen(payload, province, region)
    total = {**payload["total"], "name": OWN_AREA if payload["scoped"] else NATIONAL}

    book = Workbook(write_only=True)
    _add_places(book, SHEET_PROVINCES, _place_columns("Province", with_region=True),
                _place_rows(payload["provinces"], total))
    _add_places(book, SHEET_REGIONS, _place_columns("CRA region", with_region=False),
                _place_rows(payload["regions"], total))
    _add_villages(book, place_villages(db, user, *(place or ())))
    buffer = BytesIO()
    book.save(buffer)
    return MapExport(content=buffer.getvalue(), filename=_filename(place))
