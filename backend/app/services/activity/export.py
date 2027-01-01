"""Activity as Excel (UEP-78): the whole page, or the list as it is filtered.
Both end in "Activity by village", one row per village and activity."""
from __future__ import annotations

import re
import tempfile
from datetime import timedelta

from openpyxl import Workbook
from sqlalchemy.orm import Session

from app.services.activity import counting as C
from app.services.activity import feed as F
from app.services.activity import listing
from app.services.activity import periods as P
from app.services.activity import query as Q
from app.services.activity import summary as S
from app.services.gap_export import BuiltWorkbook
from app.services.insights_sheet import Column, add_sheet

SHEET_VILLAGES = "Activity by village"
_SHEETS = {Q.LENS_CONTRACTOR: "Contractors", Q.LENS_COORDINATOR: "Coordinators",
           Q.LENS_RM: "Regional managers", Q.LENS_PROVINCE: "Provinces"}
#: What a member is called in a title.
_TITLES = {Q.LENS_RM: "Regional manager"}
_METRICS = {"dt": "Drive-tested (sites)", "filed": "Filed (villages)", "ict": "ICT approved (villages)",
            "cra": "CRA approved (villages)"}
_DT = {"dt_villages": "Drive-tested (villages)", "dt": _METRICS["dt"]}
_ICT = {"filed_ict": "Filed at ICT (villages)", "ict": _METRICS["ict"], "ict_rejected": "ICT rejected (villages)"}
_CRA = {"filed_cra": "Filed at CRA (villages)", "cra": _METRICS["cra"], "cra_rejected": "CRA rejected (villages)"}
#: The columns of a tab of the page.
_OF_WORK = {"all": {**_DT, **_ICT, **_CRA}, "dt": _DT, "ict": _ICT, "cra": _CRA}
_WORK_NAMES = {"dt": "Drive test", "ict": "ICT", "cra": "CRA"}
_STEP_NAMES = {"dt": "Drive-tested", "filed": "Filed", "ict": "ICT approved", "cra": "CRA approved",
               "rejected": "Rejected"}
_SPOOL_BYTES = 8 * 1024 * 1024


def _read(key: str):
    return lambda row: row[key]


def _activity(row: dict) -> str:
    return "Drive-tested" if row["type"] == F.T_DT else f"{row['authority']} {row['type']}"


_VILLAGE_COLUMNS = (
    Column("Date", _read("date"), 13, "yyyy-mm-dd"), Column("Time", _read("time"), 8),
    Column("Activity", _activity, 15), Column("Village ID", _read("village_id")),
    Column("Village name", _read("village_name"), 26), Column("Site ID", _read("site_id")),
    Column("Letter", _read("letter"), 16), Column("Contractor", _read(Q.LENS_CONTRACTOR), 20),
    Column("Coordinator", _read(Q.LENS_COORDINATOR), 18), Column("Regional manager", _read(Q.LENS_RM), 20),
    Column("Province", _read(Q.LENS_PROVINCE), 26),
)


def _member_columns(lens: str, work: str) -> list[Column]:
    return [Column(_TITLES.get(lens, lens.capitalize()), _read("label"), 28),
            *(Column(name, _read(key), 16) for key, name in _OF_WORK[work].items())]


def _add_villages(book: Workbook, rows: list[dict], *, own: bool) -> None:
    """A contractor's file leaves out MTN's people, as on Status."""
    columns = [c for c in _VILLAGE_COLUMNS if not (own and c.header in ("Coordinator", "Regional manager"))]
    add_sheet(book, SHEET_VILLAGES, columns, rows)


def _built(book: Workbook, rows: int) -> BuiltWorkbook:
    target = tempfile.SpooledTemporaryFile(max_size=_SPOOL_BYTES)
    book.save(target)
    target.seek(0)
    return BuiltWorkbook(file=target, rows=rows)


def page(db: Session, user, query: Q.Query) -> BuiltWorkbook:
    """One sheet per grouping the caller may see, then every village."""
    access, query = Q.allowed(db, user, query)
    people = F.Directory(db)
    events = [e for e in Q.period_events(db, people, access, query.period) if C.of_work(e, query.work)]
    counted = C.owners(events)
    total = {"label": "Total", **C.figures(counted)}
    book = Workbook(write_only=True)
    for lens in access.lenses:
        add_sheet(book, _SHEETS[lens], _member_columns(lens, query.work), S.rows(db, lens, access, people, counted), total)
    villages = listing.village_rows(db, events, people)
    _add_villages(book, villages, own=access.own)
    return _built(book, len(villages))


def filtered(db: Session, user, query: Q.Query) -> BuiltWorkbook:
    """Every activity the list shows, not only the loaded ones."""
    access, query = Q.allowed(db, user, query)
    people = F.Directory(db)
    events = C.chosen(Q.period_events(db, people, access, query.period), query, people)
    villages = listing.village_rows(db, events, people)
    book = Workbook(write_only=True)
    _add_villages(book, villages, own=access.own)
    return _built(book, len(villages))


def filename(query: Q.Query, *, with_filter: bool = False) -> str:
    """``UEP-Activity-PCOM-ICT-approved-week-2026-12-19.xlsx``: ASCII only."""
    words = [S.label_of(lens, name) for lens, name in query.filters.items()]
    if query.type:
        words.append(_METRICS[query.type].split(" (")[0])
    if query.step:
        words.append(_STEP_NAMES[query.step])
    parts = [*(words if with_filter else ()), *([_WORK_NAMES[query.work]] if query.work in _WORK_NAMES else ()),
             query.period.key, query.period.start.isoformat()]
    if query.period.key == P.CUSTOM:
        parts += ["to", (query.period.end - timedelta(days=1)).isoformat()]
    slug = re.sub(r"[^A-Za-z0-9]+", "-", " ".join(parts).replace("&", "and")).strip("-")
    return f"UEP-Activity-{slug}.xlsx"
