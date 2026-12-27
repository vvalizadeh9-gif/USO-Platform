"""ICT / CRA results' History tab (UEP-41): every result on record.

A row is one result of one village for one authority: a filing round made in
UEP (one ``AcceptanceSubmission``, whoever filed it) or, since UEP-104, what a
CPM file said (one ``CpmAcceptanceRecord``). ``filed.Filed`` is the common form
and says how the two are told apart. Withdrawn duplicates are left out, and so
is a CPM row that only says "pending": that is no result.

Status is the round's progress, never its result: ``waiting`` (Pending),
``confirmed`` (Validated, and every CPM result) and ``returned`` (Returned).
The result is per technology, on the row.

Who sees what is the filing inbox's scope (``scope.case_select``): staff their
row scope, a contractor the villages whose cases are theirs (any basket, as
Filing's village view), and a basket team nothing -- they do not use Filing.
"""
from __future__ import annotations

from collections.abc import Iterator
from dataclasses import dataclass, replace
from datetime import date, datetime

from sqlalchemy import Select, func, literal, or_, select, union_all
from sqlalchemy.orm import Session

from app.core import jalali
from app.models.acceptance_workflow import (
    REVIEW_PENDING,
    REVIEW_RETURNED,
    REVIEW_VALIDATED,
    REVIEW_WITHDRAWN,
    AcceptanceEvidence,
    AcceptanceSubmission,
)
from app.models.cpm_acceptance import CpmAcceptanceRecord
from app.models.reference import Contractor, Province, User
from app.models.workitem import Site, Village, WorkItem
from app.services.acceptance_validation import evidence_file

from . import correction, history, scope, village_story
from . import filed as F
from .filed import Filed, Notebook

PAGE = 50
STATUS_OF = F.STATUS_OF
FILTERS = {"all": None, "waiting": REVIEW_PENDING, "confirmed": REVIEW_VALIDATED,
           "returned": REVIEW_RETURNED}
#: ``month=all``: results of every month.
ALL_MONTHS = "all"


class FilingsError(ValueError):
    """A bad filter (400)."""


@dataclass(frozen=True)
class Query:
    authority: str
    #: None: every month.
    month: tuple[int, int] | None
    status: str = "all"
    q: str | None = None
    cursor: str | None = None


# --------------------------------------------------------------------------
# Filters
# --------------------------------------------------------------------------
def parse_month(raw: str | None, today: date) -> tuple[int, int] | None:
    """``YYYY-MM`` (Gregorian), the current month by default; None for all."""
    if raw == ALL_MONTHS:
        return None
    if not raw:
        return today.year, today.month
    try:
        year, month = (int(p) for p in raw.split("-"))
        date(year, month, 1)
    except ValueError:
        raise FilingsError("month must be YYYY-MM or all") from None
    return year, month


def _month_bounds(month: tuple[int, int]) -> tuple[datetime, datetime]:
    """The month's first and next month's first instant, Tehran time."""
    year, m = month
    start = datetime(year, m, 1, tzinfo=jalali.TEHRAN)
    end = datetime(year + (m == 12), m % 12 + 1, 1, tzinfo=jalali.TEHRAN)
    return start, end


def _search(stmt: Select, q: str | None, letter_number) -> Select:
    needle = (q or "").strip()
    if not needle:
        return stmt
    like = f"%{needle.lower()}%"
    return stmt.where(or_(
        func.lower(Village.village_name).like(like), func.lower(Village.village_code).like(like),
        func.lower(Site.site_code).like(like), func.lower(letter_number).like(like),
    ))


def _narrowed(stmt: Select, table, at, qy: Query, readable: Select) -> Select:
    """One kind of result under the filters both kinds share."""
    stmt = (
        stmt.join(Village, table.village_id == Village.id)
        .join(WorkItem, Village.work_item_id == WorkItem.id)
        .join(Site, WorkItem.site_id == Site.id)
        .where(table.authority == qy.authority, table.village_id.in_(readable))
    )
    if qy.month:
        start, end = _month_bounds(qy.month)
        stmt = stmt.where(at >= start, at < end)
    return _search(stmt, qy.q, table.letter_number)


def _found(db: Session, user: User, qy: Query):
    """Every result the filters leave, as ``(at, id, status)``; the status
    filter is the caller's, because the counts are over all of them."""
    s, r = AcceptanceSubmission, CpmAcceptanceRecord
    readable = scope.readable_villages(db, user)
    filings = _narrowed(
        select(s.submitted_at.label("at"), s.id.label("id"), s.review_status.label("status")).select_from(s),
        s, s.submitted_at, qy, readable,
    ).where(s.review_status != REVIEW_WITHDRAWN)
    from_cpm = _narrowed(
        select(r.recorded_at.label("at"), (-r.id).label("id"), literal(REVIEW_VALIDATED).label("status"))
        .select_from(r),
        r, r.recorded_at, qy, readable,
    ).where(r.decided.is_(True))
    return union_all(filings, from_cpm).subquery("results")


# --------------------------------------------------------------------------
# Cursor: newest first, (at, id) descending
# --------------------------------------------------------------------------
def _cursor_of(filed: Filed) -> str:
    return f"{filed.at.isoformat()}|{filed.id}"


def _after(stmt: Select, found, cursor: str | None) -> Select:
    if not cursor:
        return stmt
    try:
        at_raw, id_raw = cursor.rsplit("|", 1)
        at, last = datetime.fromisoformat(at_raw), int(id_raw)
    except ValueError:
        raise FilingsError("bad cursor") from None
    return stmt.where(or_(found.c.at < at, (found.c.at == at) & (found.c.id < last)))


def _newest(db: Session, found, qy: Query, limit: int | None = None) -> list[Filed]:
    """The results of the asked status after the cursor, newest first."""
    stmt = _after(select(found.c.id), found, qy.cursor).order_by(found.c.at.desc(), found.c.id.desc())
    wanted = FILTERS[qy.status]
    if wanted:
        stmt = stmt.where(found.c.status == wanted)
    ids = list(db.scalars(stmt.limit(limit) if limit else stmt))
    results = F.load(db, ids)
    return [results[i] for i in ids]


# --------------------------------------------------------------------------
# Rows
# --------------------------------------------------------------------------
@dataclass(frozen=True)
class Place:
    """The village of a result."""

    village_code: str | None
    village_name: str | None
    site_code: str
    province: str | None


def places(db: Session, village_ids: set[int]) -> dict[int, Place]:
    rows = db.execute(
        select(Village.id, Village.village_code, Village.village_name, Site.site_code, Province.name)
        .join(WorkItem, Village.work_item_id == WorkItem.id)
        .join(Site, WorkItem.site_id == Site.id)
        .outerjoin(Province, Site.province_id == Province.id)
        .where(Village.id.in_(village_ids))
    )
    return {village_id: Place(*rest) for village_id, *rest in rows}


def contractors(db: Session, village_ids: set[int]) -> dict[int, str]:
    """Village id -> the drive test contractor its case is with."""
    rows = db.execute(
        select(Village.id, Contractor.name)
        .join(WorkItem, Village.work_item_id == WorkItem.id)
        .join(Contractor, Contractor.id == scope.case_contractor())
        .where(Village.id.in_(village_ids)))
    return dict(rows.all())


def _iso(at: datetime | None) -> str | None:
    return at.isoformat() if at else None


def row_out(filed: Filed, place: Place, names: dict[int, str], book: Notebook) -> dict:
    return {
        "submission_id": filed.id,
        "source": filed.source,
        "corrected": bool(book.corrections(filed.id)),
        "village_id": filed.village_id,
        "village_code": place.village_code,
        "village_name": place.village_name,
        "site_code": place.site_code,
        "province": place.province,
        "authority": filed.authority,
        "round": filed.round_no,
        "techs": [{"tech": tech, "result": result} for tech, result in filed.techs.items()],
        "letter_no": filed.letter_no,
        "letter_date": filed.letter_date.isoformat() if filed.letter_date else None,
        "letter_date_shamsi": jalali.format_shamsi(filed.letter_date),
        "filed_by": F.CPM_FILE if filed.is_cpm else names.get(filed.filed_by),
        "filed_at": _iso(filed.at),
        "by_staff": filed.by_staff,
        "status": filed.status,
        "reviewed_by": names.get(filed.reviewed_by),
        "reviewed_at": _iso(filed.reviewed_at),
        "review_comment": filed.review_comment,
    }


def _rows(db: Session, results: list[Filed], book: Notebook) -> Iterator[tuple[Filed, dict]]:
    where = places(db, {f.village_id for f in results})
    names = history._names(db, [i for f in results for i in (f.filed_by, f.reviewed_by)])
    for filed in results:
        yield filed, row_out(filed, where[filed.village_id], names, book)


def _status_counts(db: Session, found) -> dict[str, int]:
    """The results by status, whatever status is asked for."""
    counts = {key: 0 for key, wanted in FILTERS.items() if wanted}
    for status, n in db.execute(select(found.c.status, func.count()).group_by(found.c.status)):
        counts[STATUS_OF.get(status, "waiting")] += n
    return counts


def _checked(qy: Query) -> Query:
    if qy.status not in FILTERS:
        raise FilingsError("status must be all, waiting, confirmed or returned")
    return qy


def list_filings(db: Session, user: User, qy: Query) -> dict:
    """One page of rows (newest first), the counts and the next cursor."""
    found = _found(db, user, _checked(qy))
    counts = _status_counts(db, found)
    page = _newest(db, found, qy, PAGE + 1)
    more, page = len(page) > PAGE, page[:PAGE]
    return {
        "rows": [row for _filed, row in _rows(db, page, F.read_notes(db, qy.authority, page))],
        "total": sum(counts.values()) if qy.status == "all" else counts[qy.status],
        "counts": counts,
        "next_cursor": _cursor_of(page[-1]) if more else None,
    }


def export_rows(db: Session, user: User, qy: Query) -> Iterator[dict]:
    """Every result the filters leave, with its reason, owner and comment."""
    results = _newest(db, _found(db, user, _checked(qy)), replace(qy, cursor=None))
    book = F.read_notes(db, qy.authority, results)
    for filed, row in _rows(db, results, book):
        yield {**row, "why": book.why(filed), "comment": book.comment(filed)}


# --------------------------------------------------------------------------
# Detail: one result, its files, its comment and the village's story
# --------------------------------------------------------------------------
def _files(db: Session, submission_id: int) -> list[dict]:
    return [evidence_file(f) for f in db.scalars(
        select(AcceptanceEvidence).where(AcceptanceEvidence.submission_id == submission_id)
        .order_by(AcceptanceEvidence.id))]


def filing_detail(db: Session, user: User, filing_id: int) -> dict | None:
    """One result the user may read, with files, comment and story; None if not."""
    filed = F.readable(db, user, filing_id)
    if filed is None:
        return None
    book = F.read_notes(db, filed.authority, [filed])
    ((_filed, row),) = _rows(db, [filed], book)
    why = book.why(filed)
    return {
        **row,
        "comment": book.comment(filed),
        "why": why.out() if why else None,
        "category": why.category.code if why else None,
        "owner_role": why.owner_role if why else None,
        "evidence": [] if filed.is_cpm else _files(db, filed.id),
        "can_correct": correction.may_correct(db, user, filed, book),
        "chain": village_story.build(db, filed.authority, filed.village_id),
    }
