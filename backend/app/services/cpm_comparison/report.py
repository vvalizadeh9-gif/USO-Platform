"""Reading the comparisons back: the totals of every file, the changes of one,
the story of one place, and the Excel file.

``provinces`` narrows everything; ``None`` is all of Iran.
"""
from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable, Sequence
from dataclasses import asdict, dataclass
from datetime import datetime, timezone

from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session

from app.models.cpm_comparison import MOVED, SITE, TYPE, VALUE, VILLAGE, CpmChange, CpmComparison, CpmComparisonTotal
from app.models.reference import Province, User
from app.services.cpm_comparison import words
from app.services.cpm_comparison.compare import Difference
from app.services.excel_table import CODE, Column, Sheet, as_code, build
from app.services.visibility import visible_province_ids

_NUMBERS = ("before", "added", "removed", "moved_in", "moved_out", "now")


# --------------------------------------------------------------------------
# Whose provinces
# --------------------------------------------------------------------------
def provinces_of(db: Session, user: User) -> list[str]:
    """The provinces this person may choose from."""
    ids = visible_province_ids(user)
    names = select(Province.name).order_by(Province.name)
    return list(db.scalars(names if ids is None else names.where(Province.id.in_(ids))))


def scope(db: Session, user: User, province: str | None) -> list[str] | None:
    """The provinces to read: the chosen one, if this person may see it."""
    if province:
        return [p for p in provinces_of(db, user) if p == province]
    return None if visible_province_ids(user) is None else provinces_of(db, user)


def _within(query: Select, column, provinces: Sequence[str] | None) -> Select:
    return query if provinces is None else query.where(column.in_(provinces))


# --------------------------------------------------------------------------
# The totals of every file
# --------------------------------------------------------------------------
def _ranked(rows: Iterable[dict]) -> list[dict]:
    """The largest type first; a type that is nowhere is left out."""
    return sorted((r for r in rows if any(r[n] for n in _NUMBERS)), key=lambda r: (-max(r["now"], r["before"]), r["type"]))


def _about(row: CpmComparison) -> dict:
    at = row.imported_at
    return {
        "id": row.id, "import_id": row.import_batch_id, "filename": row.filename,
        "at": at if at.tzinfo else at.replace(tzinfo=timezone.utc), "by": row.imported_by,
        "previous": {"filename": row.previous_filename} if row.previous_filename else None,
    }


def comparisons(db: Session, provinces: Sequence[str] | None) -> list[dict]:
    """Every file, the newest first, with what it changed in total."""
    t, c = CpmComparisonTotal, CpmChange
    totals: dict[tuple[int, str], list[dict]] = defaultdict(list)
    query = select(t.comparison_id, t.entity, t.type, *(func.sum(getattr(t, n)).label(n) for n in _NUMBERS))
    for row in db.execute(_within(query, t.province, provinces).group_by(t.comparison_id, t.entity, t.type)):
        totals[(row.comparison_id, row.entity)].append(
            {"type": row.type, **{n: int(getattr(row, n)) for n in _NUMBERS}})
    other: dict[int, list[dict]] = defaultdict(list)
    query = select(c.comparison_id, c.entity, c.field, func.count().label("n")).where(c.kind == VALUE)
    for row in db.execute(_within(query, c.province, provinces).group_by(c.comparison_id, c.entity, c.field)):
        other[row.comparison_id].append({"entity": row.entity, "field": row.field, "count": row.n})
    files = db.scalars(select(CpmComparison).order_by(CpmComparison.imported_at.desc(), CpmComparison.id.desc()))
    return [{
        **_about(f), "sites": _ranked(totals[(f.id, SITE)]), "villages": _ranked(totals[(f.id, VILLAGE)]),
        "other": other[f.id],
    } for f in files]


def newest(db: Session) -> CpmComparison | None:
    f = CpmComparison
    return db.scalar(select(f).order_by(f.imported_at.desc(), f.id.desc()).limit(1))


def of_preview(filename: str, previous: str | None, difference: Difference) -> dict:
    """The same totals for a file that was only read."""
    sums: dict[tuple[str, str], dict] = {}
    for (entity, type_, _province), total in difference.totals.items():
        row = sums.setdefault((entity, type_), {"type": type_, **dict.fromkeys(_NUMBERS, 0)})
        for name, n in asdict(total).items():
            row[name] += n
    other: dict[tuple[str, str], int] = defaultdict(int)
    for change in difference.changes:
        if change.kind == VALUE:
            other[(change.entity, change.field)] += 1
    return {
        "id": None, "import_id": None, "filename": filename, "at": datetime.now(timezone.utc), "by": None,
        "previous": {"filename": previous} if previous else None,
        "sites": _ranked(r for (entity, _), r in sums.items() if entity == SITE),
        "villages": _ranked(r for (entity, _), r in sums.items() if entity == VILLAGE),
        "other": [{"entity": entity, "field": name, "count": n} for (entity, name), n in other.items()],
    }


# --------------------------------------------------------------------------
# The changes of one file
# --------------------------------------------------------------------------
@dataclass(frozen=True, slots=True)
class Filter:
    """What the page's list is narrowed to."""

    entity: str | None = None
    kind: str | None = None
    type: str | None = None
    field: str | None = None
    find: str | None = None

    def lets(self, c: CpmChange) -> bool:
        return ((not self.entity or c.entity == self.entity) and (not self.kind or c.kind == self.kind)
                and (not self.field or c.field == self.field) and (not self.type or self.type in _types(c))
                and (not self.find or self.find.strip().lower() in _said(c)))


def _types(c: CpmChange) -> tuple[str | None, ...]:
    return (c.old, c.new) if c.kind == TYPE else (c.type,)


def _said(c: CpmChange) -> str:
    return " ".join(filter(None, (c.site_code, c.village_code, c.village_name, words.type_name(c.type)))).lower()


def changes(db: Session, comparison_id: int, provinces: Sequence[str] | None) -> list[CpmChange]:
    query = select(CpmChange).where(CpmChange.comparison_id == comparison_id).order_by(CpmChange.id)
    return list(db.scalars(_within(query, CpmChange.province, provinces)))


def _names(c: CpmChange) -> tuple[str | None, str | None]:
    return (words.type_name(c.old), words.type_name(c.new)) if c.kind == TYPE else (c.old, c.new)


COLUMNS = [
    Column("Site", "site", 18),
    Column("Village ID", "village_code", 14, CODE),
    Column("Village", "village", 24),
    Column("Province", "province", 20),
    Column("Type", "type", 20),
    Column("Change", "change", 18),
    Column("From", "old", 28),
    Column("To", "new", 28),
    Column("Note", "note", 34),
    Column("What UEP did", "state", 28),
]


def _line(c: CpmChange) -> dict:
    old, new = _names(c)
    return {
        "site": c.site_code, "village_code": as_code(c.village_code), "village": c.village_name, "province": c.province,
        "type": words.type_name(c.type), "change": words.KINDS.get(c.kind) or words.FIELDS.get(c.field, c.field),
        "old": old, "new": new, "note": c.note, "state": words.STATES.get(c.state, c.state),
    }


def workbook(rows: Iterable[CpmChange], wanted: Filter) -> bytes:
    """The list of the page as an Excel file, a line for each change."""
    return build([Sheet("What changed", COLUMNS, [_line(c) for c in rows if wanted.lets(c)])])


# --------------------------------------------------------------------------
# One place through every file
# --------------------------------------------------------------------------
def _follow(rows: Iterable[CpmChange], names: set[str]) -> list[CpmChange]:
    """``rows``, the newest first, that are about one place: a site by its type
    and the ones it had before, a village by its site and the ones it was in."""
    out = []
    for c in rows:
        if (c.site_type if c.entity == SITE else c.site_code) not in names:
            continue
        out.append(c)
        if c.kind == (TYPE if c.entity == SITE else MOVED) and c.old:
            names.add(c.old)
    return out


def story(db: Session, provinces: Sequence[str] | None, site_code: str, site_type: str,
          village_code: str | None) -> list[dict]:
    """Every file that changed one site or village, the newest first."""
    c, f = CpmChange, CpmComparison
    query = select(c, f).join(f, f.id == c.comparison_id).order_by(f.imported_at.desc(), f.id.desc(), c.id)
    query = (query.where(c.entity == VILLAGE, c.village_code == village_code) if village_code
             else query.where(c.entity == SITE, c.site_code == site_code))
    found = db.execute(_within(query, c.province, provinces)).all()
    files = {file.id: file for _change, file in found}
    by_file: dict[int, list[CpmChange]] = defaultdict(list)
    for change in _follow((change for change, _file in found), {site_code if village_code else site_type}):
        by_file[change.comparison_id].append(change)
    return [{"file": _about(files[key]), "changes": rows} for key, rows in by_file.items()]
