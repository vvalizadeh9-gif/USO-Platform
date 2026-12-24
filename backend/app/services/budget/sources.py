"""The four source files: their columns, their template, and reading them.

A file is told apart by its header row, so the user never says which one it is.
Money is a whole number of rial everywhere.
"""
from __future__ import annotations

import io
from collections import Counter
from dataclasses import dataclass
from datetime import date
from decimal import Decimal, InvalidOperation

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter, quote_sheetname
from openpyxl.worksheet.datavalidation import DataValidation

from app.core import jalali
from app.core.digits import to_latin
from app.core.spreadsheet import formula_safe
from app.services.data_import.columns import normalize_header
from app.services.data_import.reader import BadDate, as_text, parse_date
from app.services.tech_parser import parse_technologies

ALLOCATED, PRICES, EXTRA, DEPRECIATED = "allocated", "prices", "extra", "depreciated"

SITE_TYPES = ("New Site", "Repeater", "Add Tech", "Optimization")
COST_TYPES = ("Access road", "Power", "Other")
TECHNOLOGIES = ("2G", "3G", "4G", "2G/3G", "2G/4G", "3G/4G", "2G/3G/4G")

YEAR, NUMBER, MONEY, DAY, TEXT, CHOICE, TECH = "year", "number", "money", "day", "text", "choice", "tech"
MAX_TEXT = 300
#: Above every real amount and well inside a 64-bit integer.
MAX_RIAL = 10**17
_ROWS_BELOW = 500


@dataclass(frozen=True)
class Column:
    key: str
    header: str
    kind: str
    needed: bool = True
    width: int = 16
    choices: tuple[str, ...] = ()


@dataclass(frozen=True)
class Source:
    key: str
    name: str
    template: str
    guide: tuple[str, ...]
    columns: tuple[Column, ...]
    #: What makes two rows the same row, and the money that may differ.
    identity: tuple[str, ...]
    amounts: tuple[str, ...]
    #: Two rows with one identity: refused, or added up (extra costs).
    unique: bool = True


def _choice(key, header, choices, needed=True, width=14):
    return Column(key, header, CHOICE, needed, width, choices)


_SITE = (Column("site_code", "Site ID", TEXT, width=14),)
SOURCES: dict[str, Source] = {s.key: s for s in (
    Source(
        ALLOCATED, "Allocated budget", "UEP_allocated_budget.xlsx",
        ("One row for each Shamsi year: the budget that ICT allocated for that year.",),
        (Column("year", "Year", YEAR, width=10), Column("amount", "Allocated budget (rial)", MONEY, width=28)),
        ("year",), ("amount",),
    ),
    Source(
        PRICES, "Price book", "UEP_price_book.xlsx",
        ("One row for each resolution, site type and technology.",
         '"Valid from" is the first day of the resolution. It ends the day before the next one starts.'),
        (Column("resolution", "Resolution", NUMBER, width=12), Column("valid_from", "Valid from", DAY, width=14),
         _choice("site_type", "Site type", SITE_TYPES), Column("technology", "Technology", TECH, width=14, choices=TECHNOLOGIES),
         Column("price_1", "Price 1 village (rial)", MONEY, width=22), Column("price_2", "Price 2 villages (rial)", MONEY, width=22),
         Column("price_3", "Price 3 villages or more (rial)", MONEY, width=28)),
        ("resolution", "site_type", "technology"), ("price_1", "price_2", "price_3"),
    ),
    Source(
        EXTRA, "Extra costs", "UEP_extra_costs.xlsx",
        ("One row for each PO line. A site can have many rows; UEP adds them up.",
         "Empty site type: UEP puts the cost on the job of the site that went on air first."),
        (*_SITE, _choice("site_type", "Site type", SITE_TYPES, needed=False), Column("po_number", "PO number", TEXT, False),
         Column("po_line", "PO line", TEXT, False, 10), _choice("cost_type", "Cost type", COST_TYPES, needed=False, width=16),
         Column("amount", "Extra cost (rial)", MONEY, width=22), Column("po_date", "PO date", DAY, False, 14),
         Column("comment", "Comment", TEXT, False, 34)),
        ("site_code", "site_type", "po_number", "po_line", "cost_type"), ("amount",), unique=False,
    ),
    Source(
        DEPRECIATED, "ICT depreciated list", "UEP_ict_depreciated.xlsx",
        ("One row for each site and site type that ICT has depreciated.",
         "Empty amount: UEP uses its own calculated amount."),
        (*_SITE, _choice("site_type", "Site type", SITE_TYPES), Column("amount", "Depreciated amount (rial)", MONEY, False, 26),
         Column("letter_number", "ICT letter number", TEXT, False, 20), Column("letter_date", "ICT letter date", DAY, False, 16)),
        ("site_code", "site_type"), ("amount",),
    ),
)}

_COMMON = (
    "Dark blue columns are needed. Pale blue columns are optional: leave them empty when you do not know.",
    "Every file is the full list. A new file takes the place of the one before it, and it can be taken out again.",
    "All amounts are in rial. Dates can be Shamsi (1405/07/23) or Gregorian (2026-10-15).",
)
_NEEDED = ("1D4ED8", "FFFFFF")
_OPTIONAL = ("DBEAFE", "111827")


class FileRefused(ValueError):
    """The file cannot be one of the four; the message says what to fix."""


def fold(text: object) -> str:
    """A name as it is compared: ``new-site`` is ``New Site``."""
    return " ".join(str(text or "").replace("-", " ").replace("_", " ").split()).casefold()


def tech_key(text: object) -> str:
    """``4G2G`` and ``2G/4G`` are one price row."""
    return "/".join(sorted(parse_technologies(str(text or ""))))


# --------------------------------------------------------------------------
# Template
# --------------------------------------------------------------------------
def _cell_value(column: Column, value: object) -> object:
    if value in (None, ""):
        return None
    if column.kind == DAY:
        return jalali.format_shamsi(date.fromisoformat(value))
    return formula_safe(value)


def build_template(source: Source, rows: list[dict]) -> bytes:
    """The form of one source, with ``rows`` filled in."""
    workbook = Workbook()
    guide = workbook.active
    guide.title = "How to fill"
    for text in (source.name, "", *source.guide, *_COMMON):
        guide.append([text])
    guide["A1"].font = Font(bold=True, size=14)
    guide.column_dimensions["A"].width = 110

    sheet, lists = workbook.create_sheet("Data"), workbook.create_sheet("Lists")
    lists.sheet_state = "hidden"
    last = len(rows) + 1 + _ROWS_BELOW
    for index, column in enumerate(source.columns, start=1):
        letter = get_column_letter(index)
        cell = sheet.cell(row=1, column=index, value=column.header)
        fill, ink = _NEEDED if column.needed else _OPTIONAL
        cell.fill, cell.font = PatternFill("solid", fgColor=fill), Font(bold=True, color=ink)
        cell.alignment = Alignment(vertical="center", wrap_text=True)
        sheet.column_dimensions[letter].width = column.width
        style = "#,##0" if column.kind == MONEY else "0" if column.kind in (YEAR, NUMBER) else "@"
        for number, row in enumerate(rows, start=2):
            sheet.cell(row=number, column=index, value=_cell_value(column, row.get(column.key))).number_format = style
        if column.choices:
            for number, choice in enumerate((column.header, *column.choices), start=1):
                lists.cell(row=number, column=index, value=choice)
            rule = DataValidation(type="list", allow_blank=True, showErrorMessage=True, error="Pick a value from the list",
                                  formula1=f"{quote_sheetname('Lists')}!${letter}$2:${letter}${len(column.choices) + 1}")
            sheet.add_data_validation(rule)
            rule.add(f"{letter}2:{letter}{last}")
    sheet.freeze_panes = "A2"
    workbook.active = 1
    buffer = io.BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


# --------------------------------------------------------------------------
# Reading
# --------------------------------------------------------------------------
@dataclass
class Problem:
    row: int
    column: str
    message: str


@dataclass
class Read:
    source: Source
    rows: list[dict]
    problems: list[Problem]


def recognise(headers) -> Source | None:
    """The source whose needed columns are all there. The most columns win:
    the price book also has a site type, for one."""
    found = {normalize_header(h) for h in headers if h is not None}
    hits = [s for s in SOURCES.values() if found >= {normalize_header(c.header) for c in s.columns if c.needed}]
    return max(hits, key=lambda s: len(found & {normalize_header(c.header) for c in s.columns}), default=None)


def _closest(headers) -> tuple[Source, list[str]] | None:
    """The source this file looks like, and the needed columns it lacks."""
    found = {normalize_header(h) for h in headers if h is not None}
    own = {
        ALLOCATED: "allocated budget (rial)", PRICES: "resolution", EXTRA: "extra cost (rial)",
        DEPRECIATED: "depreciated amount (rial)",
    }
    for key, header in own.items():
        if header in found:
            source = SOURCES[key]
            return source, [c.header for c in source.columns if c.needed and normalize_header(c.header) not in found]
    return None


def _whole(value: object) -> int:
    if isinstance(value, bool):
        raise ValueError
    text = to_latin(str(value)).replace(",", "").replace("٬", "").replace("،", "").strip()
    try:
        number = Decimal(text)
    except InvalidOperation:
        raise ValueError from None
    if not number.is_finite():
        raise ValueError
    return int(number.to_integral_value())


def _read_cell(column: Column, value: object, today: date) -> object:
    """The value as it is kept. ``ValueError`` carries the words."""
    text = as_text(value)
    if not text:
        if column.needed:
            raise ValueError("This cell is empty")
        return None
    if column.kind in (YEAR, NUMBER, MONEY):
        try:
            number = _whole(value)
        except ValueError:
            raise ValueError(f"{text[:40]} is not a number") from None
        if column.kind == YEAR and not 1380 <= number <= 1500:
            raise ValueError(f"{text[:40]} is not a Shamsi year")
        if column.kind != YEAR and number < 0:
            raise ValueError("The number is below zero")
        if column.kind == MONEY and number > MAX_RIAL:
            raise ValueError("The amount is too large")
        return number
    if column.kind == DAY:
        try:
            return parse_date(value, today).isoformat()
        except BadDate as exc:
            raise ValueError(str(exc)) from None
    if column.kind == TECH:
        tech = tech_key(text)
        if tech not in TECHNOLOGIES:
            raise ValueError(f"{text[:40]} is not a technology UEP knows")
        return tech
    if column.kind == CHOICE:
        for choice in column.choices:
            if fold(choice) == fold(text):
                return choice
        raise ValueError(f"{text[:40]} is not one of: {', '.join(column.choices)}")
    return text[:MAX_TEXT]


def _repeated(source: Source, rows: list[tuple[int, dict]]) -> list[Problem]:
    """Rows that say the same thing twice, and resolutions with two first days."""
    out: list[Problem] = []
    seen: dict[tuple, int] = {}
    for number, row in rows:
        if source.unique:
            key = tuple(row[k] for k in source.identity)
        elif row.get("po_number") and row.get("po_line"):
            key = (row["po_number"], row["po_line"])
        else:
            continue
        if key in seen:
            out.append(Problem(number, "", f"The same as row {seen[key]}"))
        else:
            seen[key] = number
    if source.key == PRICES:
        starts: dict[int, tuple[str, int]] = {}
        for number, row in rows:
            first = starts.setdefault(row["resolution"], (row["valid_from"], number))
            if first[0] != row["valid_from"]:
                out.append(Problem(number, "Valid from", f"Resolution {row['resolution']} starts on another day in row {first[1]}"))
        days = Counter(day for day, _ in starts.values())
        for day, number in starts.values():
            if days[day] > 1:
                out.append(Problem(number, "Valid from", "Two resolutions start on this day"))
    return out


def _sheet_of(workbook):
    if "Data" in workbook.sheetnames:
        return workbook["Data"]
    return next((ws for ws in workbook.worksheets if ws.sheet_state == "visible"), workbook.worksheets[0])


def read(content: bytes, today: date) -> Read:
    try:
        workbook = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    except Exception:  # noqa: BLE001 -- any parse failure is "not a workbook"
        raise FileRefused("That file could not be read as an Excel workbook.") from None
    try:
        lines = _sheet_of(workbook).iter_rows(values_only=True)
        headers = next(lines, None) or ()
        source = recognise(headers)
        if source is None:
            near = _closest(headers)
            if near and near[1]:
                raise FileRefused(f"{near[0].name}: the column {', '.join(near[1])} is missing. Download the template.")
            raise FileRefused("This is not one of the budget files. Download a template and fill it in.")
        at = {}
        for index, title in enumerate(headers):
            at.setdefault(normalize_header(title), index)
        rows: list[tuple[int, dict]] = []
        problems: list[Problem] = []
        for number, values in enumerate(lines, start=2):
            if all(v is None or not str(v).strip() for v in values):
                continue
            row, fine = {}, True
            for column in source.columns:
                index = at.get(normalize_header(column.header))
                value = values[index] if index is not None and index < len(values) else None
                try:
                    row[column.key] = _read_cell(column, value, today)
                except ValueError as exc:
                    problems.append(Problem(number, column.header, str(exc)))
                    fine = False
            if fine:
                rows.append((number, row))
        if not rows and not problems:
            raise FileRefused("The file has no rows.")
        problems += _repeated(source, rows)
        return Read(source, [row for _, row in rows], sorted(problems, key=lambda p: p.row))
    finally:
        workbook.close()


def errors_workbook(result: Read) -> bytes:
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "Errors"
    sheet.append(["Row", "Column", "What is wrong"])
    for p in result.problems:
        sheet.append([p.row, p.column, formula_safe(p.message)])
    for cell in sheet[1]:
        cell.font = Font(bold=True)
    for letter, width in (("A", 8), ("B", 30), ("C", 80)):
        sheet.column_dimensions[letter].width = width
    buffer = io.BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()
