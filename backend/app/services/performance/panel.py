"""The details panel behind every number on Status, and its village list and
file (UEP-48, UEP-76).

A selection is one stage -- a column (what is not done) or a chain step (what
is) -- narrowed by any of the other filters. The panel, "Open village list"
and the Excel file all read :func:`_select`, so their counts are equal.

* The same key given twice means either value ("Others" is several reasons).
* On air and Drive-tested have a section by Persian year (UEP-124).
* A drive-test selection counts sites in every section, everything else
  villages, as the card that was clicked does (UEP-56).
* A section with one row says nothing and is left out.
"""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field

from fastapi import HTTPException, status as http
from sqlalchemy.orm import Session

from app.core import jalali
from app.services.performance import facts as F
from app.services.performance import groupings as G
from app.services.performance import status as S
from app.services.performance import village_rows, waiting

F_COLUMN, F_REASON, F_AGE, F_ON_AIR = "col", "reason", "age", "onair"
F_YEAR, F_ONLY = "year", "only"
FILTER_KEYS = (F_COLUMN, F_REASON, F_AGE, F_ON_AIR, F_YEAR, F_ONLY, *G.GROUPINGS)
#: UEP-124: ``only`` keeps the villages that miss just this one approval.
ONLY_LABELS = {"1": "Only this is missing"}
#: The steps that have a day of their own: the Persian year they happened in.
YEAR_STAGES = {"on_air": lambda site: site.on_air_day, "dt_done": lambda site: site.dt_day}
NO_YEAR = "none"
#: UEP-77: the Map's drive test counts on-air sites only. A staff "dt" column
#: is on air already; a contractor's is every site not drive-tested.
ON_AIR_LABELS = {"yes": "On air", "no": "Not on air"}
#: Most filters of one request. A column has a few dozen reasons at most.
MAX_FILTERS = 80
#: The panel's sections, in the order it shows them.
SECTIONS = (
    (F_YEAR, "By year"),
    (F_REASON, "By reason"), (F_AGE, "Waiting time"), (G.G_CONTRACTOR, "By contractor"),
    (G.G_COORDINATOR, "By coordinator"), (G.G_RM, "By regional manager"),
    (G.G_REGION, "By CRA region"), (G.G_PROVINCE, "By province"),
)
STAGE_LABELS = {
    S.COLUMN_DT: "Drive test not done", S.COLUMN_ICT: "ICT not approved", S.COLUMN_CRA: "CRA not approved",
    "assigned": "Total villages", "on_air": "On air", "dt_done": "Drive-tested",
    "ict_approved": "ICT approved", "cra_approved": "CRA approved", "both_approved": "Accepted",
    S.STAGE_NOT_ON_AIR: "Not on air", S.STAGE_NOT_BOTH: "Not accepted yet",
}
OWN_STAGE_LABELS = {**STAGE_LABELS, "assigned": "Assigned to you"}
AGE_LABELS = {**{key: label for _, key, label in waiting.AGE_BANDS}, waiting.NO_DATE: waiting.NO_DATE_LABEL}
_AGE_ORDER = list(AGE_LABELS)

Filters = dict[str, list[str]]


@dataclass(frozen=True, slots=True)
class Item:
    """One village of the selection. ``keys`` holds what it can be filtered
    and grouped by; a village at a chain step has no reason and no wait."""

    village: F.VillageNow
    keys: dict[str, str]


@dataclass
class Selection:
    status: S.Status
    stage: str
    filters: Filters
    found: list[Item] = field(default_factory=list)

    @property
    def counts_sites(self) -> bool:
        return self.stage in S.SITE_STAGES


def parse_filters(raw: list[str] | None) -> Filters:
    """``["col:dt", "reason:A", "reason:B"]`` -> ``{"col": ["dt"], "reason":
    ["A", "B"]}``. Exactly one ``col``; anything unknown is a 422."""
    if len(raw or ()) > MAX_FILTERS:
        raise HTTPException(422, f"At most {MAX_FILTERS} filters")
    out: Filters = {}
    for text in raw or ():
        key, sep, value = text.partition(":")
        if not sep or key not in FILTER_KEYS or not value:
            raise HTTPException(422, f"Each f must be key:value, key one of {', '.join(FILTER_KEYS)}")
        out.setdefault(key, []).append(value)
    stages = (*S.COLUMNS, *S.STAGES)
    if len(out.get(F_COLUMN, ())) != 1 or out[F_COLUMN][0] not in stages:
        raise HTTPException(422, f"One col is needed, one of {', '.join(stages)}")
    if any(age not in AGE_LABELS for age in out.get(F_AGE, ())):
        raise HTTPException(422, f"age must be one of {', '.join(AGE_LABELS)}")
    if any(value not in ONLY_LABELS for value in out.get(F_ONLY, ())) or (
            F_ONLY in out and out[F_COLUMN][0] not in (S.COLUMN_ICT, S.COLUMN_CRA)):
        raise HTTPException(422, "only must be 1, with col ict or cra")
    if F_YEAR in out and (out[F_COLUMN][0] not in YEAR_STAGES
                          or any(y != NO_YEAR and not y.isdecimal() for y in out[F_YEAR])):
        raise HTTPException(422, f"year must be a Persian year or {NO_YEAR}, with col {' or '.join(YEAR_STAGES)}")
    if any(value not in ON_AIR_LABELS for value in out.get(F_ON_AIR, ())):
        raise HTTPException(422, f"onair must be one of {', '.join(ON_AIR_LABELS)}")
    return out


def _require_allowed(user, filters: Filters) -> None:
    allowed = G.allowed(user)
    if any(key in G.GROUPINGS and key not in allowed for key in filters):
        raise HTTPException(http.HTTP_403_FORBIDDEN, "You may not filter by that")


def _items(db: Session, s: S.Status, stage: str) -> list[Item]:
    tag = G.tagger(db)

    def holders_of(v: F.VillageNow) -> dict[str, str]:
        return {**tag(v.site.province_fa, v.site.contractor), F_ON_AIR: "yes" if v.site.on_air else "no"}

    def year_of(v: F.VillageNow) -> dict[str, str]:
        if stage not in YEAR_STAGES:
            return {}
        day = YEAR_STAGES[stage](v.site)
        return {F_YEAR: str(jalali.to_shamsi(day)[0]) if day else NO_YEAR}

    if stage in S.STAGES:
        return [Item(v, {**holders_of(v), **year_of(v)}) for v in s.stages[stage]]
    entries = s.columns[stage].entries
    ages = S.village_ages(entries, s.today)
    return [
        Item(e.village, {**holders_of(e.village), F_REASON: e.place.label,
                         F_AGE: waiting.band_of(ages[e.village.id]),
                         F_ONLY: "1" if S.only_missing(stage, e.village) else ""})
        for e in entries
    ]


def _select(db: Session, user, scope_text: str | None, raw: list[str] | None) -> Selection:
    filters = parse_filters(raw)
    _require_allowed(user, filters)
    s = S.build(db, user, scope_text)
    stage = filters[F_COLUMN][0]
    if s.own and stage == "on_air":
        # A contractor's chain has no on-air step (UEP-43a).
        raise HTTPException(http.HTTP_403_FORBIDDEN, "You may not open that")
    narrowing = {k: set(v) for k, v in filters.items() if k != F_COLUMN}
    found = [
        i for i in _items(db, s, stage)
        if all(i.keys.get(key) in values for key, values in narrowing.items())
    ]
    return Selection(s, stage, filters, found)


# ----- The panel -------------------------------------------------------------


def _wanted_sections(user, sel: Selection) -> list[tuple[str, str]]:
    allowed = {F_YEAR, F_REASON, F_AGE, *G.allowed(user)}
    if sel.status.own and sel.stage == S.COLUMN_DT:
        # Their reasons are their provinces, which have a section already.
        allowed.discard(F_REASON)
    narrowed = {key for key, values in sel.filters.items() if len(values) == 1}
    return [(key, title) for key, title in SECTIONS if key in allowed and key not in narrowed]


def _value_label(key: str, value: str) -> str:
    if key == F_AGE:
        return AGE_LABELS[value]
    if key == F_ON_AIR:
        return ON_AIR_LABELS[value]
    if key == F_ONLY:
        return ONLY_LABELS[value]
    if key == F_YEAR:
        return "No date" if value == NO_YEAR else value
    return G.label(key, value) if key in G.GROUPINGS else value


def _section_rows(sel: Selection, key: str) -> list[dict]:
    groups: dict[str, set[int]] = defaultdict(set)
    for i in sel.found:
        if key in i.keys:
            groups[i.keys[key]].add(S.counted_id(sel.stage, i.village))
    rows = [{"key": k, "label": _value_label(key, k), "count": len(ids)} for k, ids in groups.items()]
    if key == F_AGE:
        return sorted(rows, key=lambda r: _AGE_ORDER.index(r["key"]))
    if key == F_YEAR:  # newest first, what has no date last
        return sorted(rows, key=lambda r: 0 if r["key"] == NO_YEAR else int(r["key"]), reverse=True)
    return sorted(rows, key=lambda r: (-r["count"], r["label"].casefold()))


def _filter_label(sel: Selection, key: str, value: str) -> str:
    if key == F_COLUMN:
        return (OWN_STAGE_LABELS if sel.status.own else STAGE_LABELS)[value]
    return _value_label(key, value)


def panel(db: Session, user, scope_text: str | None, raw: list[str] | None) -> dict:
    """The selection's size, and what it is made of under each key it is not
    already narrowed to."""
    sel = _select(db, user, scope_text, raw)
    sections = [
        {"key": key, "title": title, "rows": rows}
        for key, title in _wanted_sections(user, sel)
        if len(rows := _section_rows(sel, key)) > 1
    ]
    return {
        "as_of": sel.status.today.isoformat(),
        "unit": "sites" if sel.counts_sites else "villages",
        "filters": [
            {"key": key, "value": value, "label": _filter_label(sel, key, value)}
            for key, values in sel.filters.items() for value in values
        ],
        **S.count([i.village for i in sel.found]),
        "sections": sections,
    }


def villages(db: Session, user, scope_text: str | None, raw: list[str] | None,
             limit: int | None = None, offset: int = 0) -> dict:
    """The selection's villages, once each: the list on screen (a page of it)
    and the file are these same rows."""
    sel = _select(db, user, scope_text, raw)
    return {
        "total": len(sel.found),
        "selection": " · ".join(
            _filter_label(sel, key, value) for key, values in sel.filters.items() for value in values),
        "scope": sel.status.scope.label,
        "own": sel.status.own,
        "rows": village_rows.rows(db, sel.status, [i.village for i in sel.found], limit, offset),
    }
