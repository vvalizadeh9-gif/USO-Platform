"""Resolution 283 check of a drive test report (the regulator's Excel form).

A report is the workbook TEMS Discovery fills in for the regulator: one sheet
for each measurement, each with a "With MNC Filter" row (the operator's own
network, the part a USO project must pass). It arrives as the workbook itself or
inside the village's SSV ZIP.

The result is worked out from the sample counts on those sheets, never from the
"approved / not approved" cells of the cover: their formulas are typed by hand
and copies exist with wrong limits (15000 instead of 1500 kbps). A cover that
disagrees is reported as a warning.

Twelve criteria of the resolution can be read from the form, at the limits for
villages and roads from the third year on (forms 4, 7, 8, 9 and 10). A level may
be up to 3 dB (2G) or 8 dB (3G, 4G) lower when the quality passes (articles 3-1
to 3-3). KPIs the form does not carry are listed, not failed.
"""
from __future__ import annotations

import io
import re
import zipfile
from collections.abc import Iterable, Iterator
from dataclasses import dataclass

from openpyxl import load_workbook

GREEN, RED = "green", "red"
#: Kept with every result. Raise the version when a limit or a formula changes.
RULES = "Resolution 283, villages and roads, third year on (check version 1.0)"
TECHNOLOGIES = ("2G", "3G", "4G")
OPERATOR_ROW = "With MNC Filter"
NOT_APPROVED = "عدم تایید"
#: The cover's block of results that a USO project must pass.
REQUIRED_BLOCK = "الزام تایید"
COVER_NAMES = {"GSM": "2G", "WCDMA": "3G", "LTE": "4G", "WCDMA - FTP": "3G FTP", "LTE - FTP": "4G FTP"}

#: What a real form needs, far below what a crafted file could unpack to.
MAX_SHEETS_BYTES = 40 * 1024 * 1024
MAX_WORKBOOKS = 40
MAX_ROW, MAX_COLUMN = 200, 60


#: Whether a report must name the village it is uploaded for. Off for now: only
#: the measurements are checked, and nothing is compared with site or village ID.
MATCH_VILLAGE = False


class ReportProblem(ValueError):
    """The file is not a report that can be checked; the text is for the user."""


@dataclass(frozen=True)
class Signal:
    """A measurement counted in bands: best, tolerated, bad, no coverage."""

    tech: str
    sheet: str
    metric: str
    label: str
    #: The best band's limit and the far end of the tolerated one, in the header.
    limit: float
    floor: float
    need: float
    #: RXQUAL is the one where a lower value is better.
    lower_is_better: bool = False
    #: The tolerated band always counts (2G quality: 5 is good enough outside cities).
    tolerated: bool = False


@dataclass(frozen=True)
class Speed:
    """An FTP sheet: the average, and the share of samples above a minimum."""

    tech: str
    sheet: str
    label: str
    average: float
    minimum: float | None = None
    need: float = 98


#: (level, quality) of each technology: the level's tolerance needs the quality.
SIGNALS = (
    (Signal("2G", "GSM-IDLE", "RXLEV", "2G signal level", -90, -93, 97),
     Signal("2G", "GSM-CALL", "RXQUAL", "2G signal quality", 5, 6, 97, lower_is_better=True, tolerated=True)),
    (Signal("3G", "WCDMA-IDLE", "RSCP", "3G signal level", -105, -113, 97),
     Signal("3G", "WCDMA-IDLE", "ECIO", "3G signal quality", -16, -18, 90)),
    (Signal("4G", "LTE-IDLE", "RSRP", "4G signal level", -108, -116, 97),
     Signal("4G", "LTE-IDLE", "RSRQ", "4G signal quality", -16, -18, 90)),
)
SPEEDS = (
    Speed("3G", "WCDMA-FTP-DL", "3G download", 1500, 512),
    Speed("3G", "WCDMA-FTP-UL", "3G upload", 256),
    Speed("4G", "LTE-FTP-DL", "4G download", 5000, 2000),
    Speed("4G", "LTE-FTP-UL", "4G upload", 1000),
)
SHEETS = {s.sheet for pair in SIGNALS for s in pair} | {s.sheet for s in SPEEDS}

#: Field KPIs of the resolution that the form has no table for.
NOT_IN_FORM = {
    "2G": ["2G call setup success", "2G call drop", "2G voice quality (MOS)", "GPRS and EDGE speed", "SMS delivery"],
    "3G": ["3G call setup success", "3G data setup success", "3G service drop", "3G voice quality (MOS)"],
    "4G": ["4G service setup success", "4G service drop", "4G voice quality (MOS)"],
}

Grid = dict[tuple[int, int], object]


def _numbers(text: object) -> list[float]:
    return [float(n) for n in re.findall(r"-?\d+(?:\.\d+)?", str(text or ""))]


def _count(value: object) -> float:
    return float(value) if isinstance(value, (int, float)) and not isinstance(value, bool) else 0.0


def _text(value: object) -> str:
    return " ".join(str(value).split()) if value is not None else ""


def _grid(book, name: str) -> Grid:
    if name not in book.sheetnames:
        raise ReportProblem(f"The report has no {name} sheet.")
    return {
        (cell.row, cell.column): cell.value
        for row in book[name].iter_rows(max_row=MAX_ROW, max_col=MAX_COLUMN)
        for cell in row if cell.value is not None
    }


def _row(grid: Grid, row: int) -> dict[int, object]:
    return {c: v for (r, c), v in sorted(grid.items()) if r == row}


def _find(grid: Grid, wanted, after: int = 0) -> tuple[int, int] | None:
    return next((at for at in sorted(grid) if at[0] > after and wanted(_text(grid[at]))), None)


def _bands(grid: Grid, sheet: str, row: int, column: int) -> list[tuple[int, list[float]]]:
    """(column, numbers in the heading) of the four bands right of a label."""
    found = [(c, _numbers(v)) for c, v in _row(grid, row).items() if c > column and _text(v)]
    if len(found) != 4 or _text(grid[(row, found[3][0])]).replace(" ", "").lower() != "nocoverage":
        raise ReportProblem(f"The {sheet} table is not laid out like the regulator's form.")
    return found


def _signal(grid: Grid, spec: Signal) -> tuple[float | None, float | None]:
    """(% in the best band, % in the best and tolerated bands), None without samples."""
    head = _find(grid, lambda t: re.fullmatch(rf"{spec.metric} ?\(\w+\)", t, re.IGNORECASE))
    at = head and _find(grid, lambda t: t == OPERATOR_ROW, after=head[0])
    if not at:
        raise ReportProblem(f"The {spec.sheet} sheet has no {spec.metric} table.")
    bands = _bands(grid, spec.sheet, *head)
    limits, between = bands[0][1], bands[1][1]
    far = (max if spec.lower_is_better else min)(between, default=None)
    sign = -1 if spec.lower_is_better else 1
    if not limits or far is None or sign * limits[0] < sign * spec.limit or sign * far < sign * spec.floor:
        raise ReportProblem(
            f"The {spec.metric} table counts samples from {limits[0] if limits else '?'}, "
            f"but the limit for villages and roads is {spec.limit:g}.")
    best, tolerated, bad, none = (_count(grid.get((at[0], c))) for c, _ in bands)
    total = best + tolerated + bad + none
    if not total:
        return None, None
    # Two decimals, like the percentages the form itself compares.
    return round(best / total * 100, 2), round((best + tolerated) / total * 100, 2)


def _speed(grid: Grid, spec: Speed) -> tuple[float | None, float | None]:
    """(average kbps, % of samples at or above the minimum), None without samples."""
    # Only the summary tables have their label left of the bands.
    at = _find(grid, lambda t: t == OPERATOR_ROW)
    sums = [v for (_, c), v in sorted(grid.items()) if c == 4 and isinstance(v, (int, float))]
    if not at or not sums:
        raise ReportProblem(f"The {spec.sheet} sheet has no speed table.")
    bands = _bands(grid, spec.sheet, *at)
    if spec.minimum is not None and (not bands[0][1] or bands[0][1][0] < spec.minimum):
        raise ReportProblem(f"The {spec.sheet} table does not count samples from {spec.minimum:g} kbps.")
    heads = next(((r, cells) for r in range(at[0] + 1, at[0] + 5)
                  if len(cells := [c for c, v in _row(grid, r).items() if _text(v) == "sam"]) == 4), None)
    if heads is None:
        raise ReportProblem(f"The {spec.sheet} table is not laid out like the regulator's form.")
    row, columns = heads
    counts = []
    for (band, _), column in zip(bands[:3], columns[:3], strict=True):
        # The total above the bins is a formula; the bins are what was measured.
        bins = [r for r in range(row + 1, row + 12) if _text(grid.get((r, band))).startswith("[")]
        counts.append(sum(_count(grid.get((r, column))) for r in bins))
    total = sum(counts) + _count(grid.get((row + 2, columns[3])))
    if not total:
        return None, None
    # Column D holds the sum of all samples: without the filter, then with it.
    return round(float(sums[-1]) / total, 2), round(counts[0] / total * 100, 2)


def _criterion(tech: str, label: str, value: float | None, limit: float, unit: str,
               rule: str, note: str | None = None) -> dict:
    return {"tech": tech, "label": label, "rule": rule, "value": value, "limit": limit, "unit": unit,
            "ok": value is not None and value >= limit, "note": note}


def _signal_criteria(book, level: Signal, quality: Signal) -> list[dict]:
    best, near = _signal(_grid(book, level.sheet), level)
    good, usable = _signal(_grid(book, quality.sheet), quality)
    value, note = best, None
    # The form's cover allows the lower level only when the best quality band
    # passes. That is at least as strict as the resolution, so a report that is
    # green here is green on the regulator's form too.
    if best is not None and best < level.need and good is not None and good >= quality.need:
        value = near
        note = f"Samples down to {level.floor:g} count, because the quality passes"
    if quality.tolerated:
        good = usable
    edge = f"below {quality.floor:g}" if quality.lower_is_better else f"at {quality.limit:g} or better"
    return [
        _criterion(level.tech, level.label, value, level.need, "%", f"{level.metric} at {level.limit:g} or better", note),
        _criterion(quality.tech, quality.label, good, quality.need, "%", f"{quality.metric} {edge}"),
    ]


def _speed_criteria(book, spec: Speed) -> list[dict]:
    average, share = _speed(_grid(book, spec.sheet), spec)
    out = [_criterion(spec.tech, f"{spec.label}, average", average, spec.average, "kbps", "Average speed")]
    if spec.minimum is not None:
        out.append(_criterion(spec.tech, f"{spec.label}, minimum", share, spec.need, "%",
                              f"Samples at {spec.minimum:g} kbps or more"))
    return out


def _project(cover: Grid) -> str:
    """``E4818_252416_TelGerdoo`` from the cover's project line."""
    for value in cover.values():
        if found := re.match(r"Project:\s*(.+?)\s*(?:,\s*Dataset:|$)", _text(value)):
            return found.group(1)
    return ""


def _cover_refusals(cover: Grid) -> list[str]:
    """What the cover calls not approved in the block a USO project must pass."""
    head = _find(cover, lambda t: REQUIRED_BLOCK in t)
    if head is None:
        return []
    out = []
    for (row, column), value in sorted(cover.items()):
        name = _text(value).removeprefix("وضعیت").strip()
        if row > head[0] and column > head[1] and name in COVER_NAMES and name != _text(value):
            cells = (v for c, v in _row(cover, row).items() if head[1] <= c < column)
            if any(_text(v) == NOT_APPROVED for v in cells):
                out.append(COVER_NAMES[name])
    return out


def _open_book(content: bytes):
    """The workbook when it is the regulator's form, else None."""
    try:
        with zipfile.ZipFile(io.BytesIO(content)) as archive:
            sheets = [i for i in archive.infolist() if i.filename.startswith("xl/") and i.filename.endswith(".xml")]
            if sum(i.file_size for i in sheets) > MAX_SHEETS_BYTES:
                return None
        # read_only leaves the maps (most of the file) unread.
        book = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    except Exception:  # noqa: BLE001 -- openpyxl raises many types on a damaged file
        return None
    return book if len(SHEETS & set(book.sheetnames)) >= len(SHEETS) // 2 else None


def _workbooks(content: bytes, extension: str, limit: int) -> Iterator[bytes]:
    """The Excel files in an upload: itself, or those of the ZIP (its ICT folder
    first). One at a time: a small ZIP can unpack to more than the server has."""
    if extension == "xlsx":
        yield content
        return
    try:
        with zipfile.ZipFile(io.BytesIO(content)) as archive:
            found = [i for i in archive.infolist()
                     if i.filename.lower().endswith(".xlsx") and "__MACOSX" not in i.filename
                     and not i.filename.replace("\\", "/").rsplit("/", 1)[-1].startswith("~$")]
            found.sort(key=lambda i: "ict" not in i.filename.replace("\\", "/").lower().split("/")[:-1])
            if any(i.file_size > limit for i in found[:MAX_WORKBOOKS]):
                raise ReportProblem("An Excel file in this ZIP is too large to check.")
            for i in found[:MAX_WORKBOOKS]:
                yield archive.read(i)
    except (zipfile.BadZipFile, RuntimeError, NotImplementedError):
        raise ReportProblem("This ZIP cannot be opened. Make it again, without a password.") from None


def _is_for(project: str, village_code: str) -> bool | None:
    """Whether the report names this village; None when it names none."""
    parts = re.split(r"[^0-9A-Za-z]+", project)
    if village_code in parts:
        return True
    return False if any(re.fullmatch(r"\d{5,}", p) for p in parts) else None


def _check(book, technologies: list[str]) -> dict:
    criteria = [c for level, quality in SIGNALS if level.tech in technologies
                for c in _signal_criteria(book, level, quality)]
    criteria += [c for spec in SPEEDS if spec.tech in technologies for c in _speed_criteria(book, spec)]
    criteria.sort(key=lambda c: c["tech"])
    failed = [c for c in criteria if not c["ok"]]
    return {
        "status": RED if failed else GREEN,
        "passed": len(criteria) - len(failed),
        "total": len(criteria),
        "criteria": criteria,
        "missing": [name for tech in technologies for name in NOT_IN_FORM[tech]],
        "warnings": [],
    }


def check(content: bytes, extension: str, *, village_code: str | None,
          technologies: Iterable[str], limit: int) -> dict:
    """The result of one village's report, or :class:`ReportProblem`.

    ``technologies`` are those the site was asked for; with none on record all
    three are checked. Of several forms in one ZIP the worst one decides. With
    ``MATCH_VILLAGE`` on, only the forms of the village count, and the report of
    another village is refused.
    """
    asked = [t for t in TECHNOLOGIES if t in set(technologies)] or list(TECHNOLOGIES)
    results, others = [], []
    for data in _workbooks(content, extension, limit):
        book = _open_book(data)
        if book is None:
            continue
        cover = _grid(book, "Cover") if "Cover" in book.sheetnames else {}
        project = _project(cover)
        match = _is_for(project, village_code) if MATCH_VILLAGE and village_code else True
        if match is False:
            others.append(project)
            continue
        result = _check(book, asked) | {"project": project}
        refused = _cover_refusals(cover)
        if result["status"] == GREEN and refused:
            result["warnings"].append(
                f"The report's own cover says not approved for {', '.join(refused)}, although the numbers pass. "
                "Correct the limits in its cover formulas.")
        if match is None:
            result["warnings"].append("The report does not say which village it is for.")
        results.append(result)
    if results:
        return next((r for r in results if r["status"] == RED), results[0])
    if others:
        raise ReportProblem(f"This report is for {others[0]}, not for village {village_code}.")
    raise ReportProblem("No drive test report found in this file. Upload the regulator's Excel form, or the ZIP that has it.")
