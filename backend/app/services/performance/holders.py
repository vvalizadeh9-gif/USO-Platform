"""Status › Who holds it, and the "Who holds it, and for how long" side panel
(UEP-48).

Both are folds of the same list Status already counts (:class:`status.Entry`:
one village in one row of one column). Each entry is tagged with the five
keys a manager asks about -- province, CRA region, contractor, coordinator and
regional manager, by today's ownership as Status and Area use -- and then:

* :func:`holders` groups the entries by one key: one row per holder with the
  villages left in each column, their total and the oldest wait;
* :func:`panel` keeps the entries that match every filter and groups what is
  left by each of the other keys.

Counting rules (docs/design/insights.md):

* within a column a village counts once, however many reason rows it is in;
* Total = DT + ICT + CRA, so a village waiting for both ICT and CRA is counted
  in both columns;
* a village's wait in a column runs from the earliest start among its rows.
"""
from __future__ import annotations

from collections import defaultdict
from collections.abc import Callable, Iterable
from dataclasses import dataclass

from fastapi import HTTPException, status as http
from sqlalchemy.orm import Session

from app.core.deps import CONTRACTOR
from app.core.province_directory import UNKNOWN_PROVINCE_LABEL
from app.services import kpi
from app.services.performance import status as S
from app.services.performance import waiting
from app.services.performance.ownership import UNATTRIBUTED, Ownership

G_PROVINCE, G_REGION, G_CONTRACTOR = "province", "region", "contractor"
G_COORDINATOR, G_RM = "coordinator", "rm"
GROUPINGS = (G_PROVINCE, G_REGION, G_CONTRACTOR, G_COORDINATOR, G_RM)
GROUP_LABELS = {
    G_PROVINCE: "Province", G_REGION: "CRA region", G_CONTRACTOR: "Contractor",
    G_COORDINATOR: "Coordinator", G_RM: "Regional manager",
}
_LENS = {G_REGION: kpi.LENS_REGION, G_COORDINATOR: kpi.LENS_COORDINATOR, G_RM: kpi.LENS_RM}

#: Panel filter keys besides the groupings.
F_COLUMN, F_REASON = "col", "reason"
FILTER_KEYS = (F_COLUMN, F_REASON, *GROUPINGS)
#: The panel's sections, in the order it shows them.
SECTIONS = (
    ("stage", "Stage"), ("reason", "Reason"), (G_CONTRACTOR, "By contractor"),
    (G_COORDINATOR, "By coordinator"), (G_RM, "By regional manager"), (G_PROVINCE, "By province"),
)
COLUMN_LABELS = {S.COLUMN_DT: "Drive test not done", S.COLUMN_ICT: "ICT not approved",
                 S.COLUMN_CRA: "CRA not approved"}
MAX_FILTERS = 8


@dataclass(frozen=True, slots=True)
class Item:
    """One village waiting in one column, tagged with who holds it."""

    column: str
    village_id: int
    site_id: int
    reasons: tuple[str, ...]
    days: int | None
    keys: dict[str, str]


# ----- Who may group by what -------------------------------------------------


def allowed_groupings(user) -> tuple[str, ...]:
    """PM and Viewer: all five. A coordinator or RM: province or contractor,
    inside their own scope. A contractor: province only."""
    if kpi.may_compare(user):
        return GROUPINGS
    if user.role.name == CONTRACTOR:
        return (G_PROVINCE,)
    return (G_PROVINCE, G_CONTRACTOR)


def _require_grouping(user, group_by: str) -> None:
    if group_by not in GROUPINGS:
        raise HTTPException(422, f"group_by must be one of {', '.join(GROUPINGS)}")
    if group_by not in allowed_groupings(user):
        raise HTTPException(http.HTTP_403_FORBIDDEN, "You may not group by that")


# ----- Items -----------------------------------------------------------------


def _tagger(db: Session) -> Callable:
    who = Ownership.load(db)
    cache: dict[tuple, dict[str, str]] = {}

    def keys(province_fa: str | None, contractor: str | None) -> dict[str, str]:
        key = (province_fa, contractor)
        if key not in cache:
            tags = {
                G_PROVINCE: province_fa or UNATTRIBUTED,
                G_CONTRACTOR: contractor or UNATTRIBUTED,
            }
            for name, lens in _LENS.items():
                tags[name] = who.owner(lens, province_fa, contractor, None)
            cache[key] = tags
        return cache[key]

    return keys


def items(db: Session, s: S.Status) -> list[Item]:
    """Every (column, village) left to do in the scope, once each."""
    tag = _tagger(db)
    out: list[Item] = []
    for key in S.COLUMNS:
        entries = s.columns[key].entries
        ages = S.village_ages(entries, s.today)
        reasons: dict[int, list[str]] = defaultdict(list)
        villages = {}
        for e in entries:
            villages[e.village.id] = e.village
            if e.place.reason not in reasons[e.village.id]:
                reasons[e.village.id].append(e.place.reason)
        for vid, v in villages.items():
            out.append(Item(key, vid, v.site.id, tuple(reasons[vid]), ages[vid],
                            tag(v.site.province_fa, v.site.contractor)))
    return out


def _label(group: str, key: str) -> str:
    if group == G_PROVINCE:
        return UNKNOWN_PROVINCE_LABEL if key == UNATTRIBUTED else kpi.province_label(key)
    return key


# ----- Who holds it ----------------------------------------------------------


def _row(key: str, label: str, members: list[Item], meta: dict | None = None) -> dict:
    counts = {c: sum(1 for i in members if i.column == c) for c in S.COLUMNS}
    return {
        "key": key, "label": label, "meta": meta,
        **counts, "total": sum(counts.values()),
        "oldest_days": waiting.oldest(i.days for i in members),
    }


def _province_meta(members: list[Item]) -> dict:
    first = members[0].keys
    return {"coordinator": _named(first[G_COORDINATOR]), "rm": _named(first[G_RM])}


def _named(name: str) -> str | None:
    return None if name == UNATTRIBUTED else name


def _grouped(found: Iterable[Item], group: str) -> dict[str, list[Item]]:
    out: dict[str, list[Item]] = defaultdict(list)
    for i in found:
        out[i.keys[group]].append(i)
    return out


def _sorted_rows(rows: list[dict]) -> list[dict]:
    return sorted(rows, key=lambda r: (-r["total"], r["label"].casefold()))


def holders(db: Session, user, scope_text: str | None, group_by: str,
            expand: str | None = None) -> dict:
    """The Who holds it table. With ``expand`` (a province key, and
    ``group_by=province``): that province's contractor sub-rows instead."""
    _require_grouping(user, group_by)
    s = S.build(db, user, scope_text)
    found = items(db, s)
    if expand is not None:
        if group_by != G_PROVINCE:
            raise HTTPException(422, "expand needs group_by=province")
        found = [i for i in found if i.keys[G_PROVINCE] == expand]
        group = G_CONTRACTOR
    else:
        group = group_by
    rows = [
        _row(key, _label(group, key), members,
             _province_meta(members) if group == G_PROVINCE else None)
        for key, members in _grouped(found, group).items()
    ]
    return {
        "as_of": s.today.isoformat(),
        "group_by": group_by,
        "expand": expand,
        "groupings": [{"key": g, "label": GROUP_LABELS[g]} for g in allowed_groupings(user)],
        "rows": _sorted_rows(rows),
        "totals": _row("total", "Total", found),
    }


# ----- The side panel --------------------------------------------------------


def parse_filters(raw: list[str] | None) -> list[tuple[str, str]]:
    """``["col:dt", "reason:Not started"]`` -> pairs. Unknown keys are a 422."""
    out = []
    for text in raw or ():
        key, sep, value = text.partition(":")
        if not sep or key not in FILTER_KEYS or not value:
            raise HTTPException(422, f"Each f must be key:value, key one of {', '.join(FILTER_KEYS)}")
        if key == F_COLUMN and value not in S.COLUMNS:
            raise HTTPException(422, f"col must be one of {', '.join(S.COLUMNS)}")
        out.append((key, value))
    if len(out) > MAX_FILTERS:
        raise HTTPException(422, f"At most {MAX_FILTERS} filters")
    return out


def _matches(item: Item, filters: list[tuple[str, str]]) -> bool:
    for key, value in filters:
        if key == F_COLUMN:
            if item.column != value:
                return False
        elif key == F_REASON:
            if value not in item.reasons:
                return False
        elif item.keys[key] != value:
            return False
    return True


def _section_rows(found: list[Item], key: str) -> list[dict]:
    groups: dict[str, list[Item]] = defaultdict(list)
    for i in found:
        if key == "stage":
            groups[i.column].append(i)
        elif key == "reason":
            for r in i.reasons:
                groups[r].append(i)
        else:
            groups[i.keys[key]].append(i)
    rows = [
        {"key": k, "label": COLUMN_LABELS[k] if key == "stage" else _label(key, k),
         "count": len(members), "oldest_days": waiting.oldest(i.days for i in members)}
        for k, members in groups.items()
    ]
    return sorted(rows, key=lambda r: (-r["count"], r["label"].casefold()))


def _wanted_sections(user, fixed: set[str]) -> list[tuple[str, str]]:
    hide_people = not kpi.may_compare(user)
    out = []
    for key, title in SECTIONS:
        if key == "stage" and F_COLUMN in fixed:
            continue
        if key == "reason" and (F_COLUMN not in fixed or F_REASON in fixed):
            continue
        if key in fixed:
            continue
        if hide_people and key in (G_COORDINATOR, G_RM):
            continue
        out.append((key, title))
    return out


def panel(db: Session, user, scope_text: str | None, raw_filters: list[str] | None) -> dict:
    """Everything matching the filters: the total, how long they have waited,
    and who holds them under each key not already filtered on. A section with
    one row is left out (it says nothing), except By contractor."""
    filters = parse_filters(raw_filters)
    for key, _ in filters:
        if key in (G_COORDINATOR, G_RM, G_REGION) and not kpi.may_compare(user):
            raise HTTPException(http.HTTP_403_FORBIDDEN, "You may not filter by that")
    s = S.build(db, user, scope_text)
    found = [i for i in items(db, s) if _matches(i, filters)]
    fixed = {k for k, _ in filters}
    sections = []
    for key, title in _wanted_sections(user, fixed):
        rows = _section_rows(found, key)
        if len(rows) < 2 and key != G_CONTRACTOR:
            continue
        sections.append({"key": key, "title": title, "rows": rows})
    return {
        "as_of": s.today.isoformat(),
        "filters": [{"key": k, "value": v, "label": _filter_label(k, v)} for k, v in filters],
        "total": len(found),
        "sites": len({i.site_id for i in found}),
        "oldest_days": waiting.oldest(i.days for i in found),
        "ages": waiting.bands(i.days for i in found),
        "sections": sections,
    }


def _filter_label(key: str, value: str) -> str:
    if key == F_COLUMN:
        return COLUMN_LABELS[value]
    if key == F_REASON:
        return value
    return _label(key, value) + (" (CRA)" if key == G_REGION else "")


def panel_villages(db: Session, user, scope_text: str | None, raw_filters: list[str] | None,
                   limit: int | None = None) -> dict:
    """The villages behind the panel's total, for its "Open the n villages ·
    Excel" button: the Status drill list's rows, one per (column, village)."""
    filters = parse_filters(raw_filters)
    s = S.build(db, user, scope_text)
    found = [i for i in items(db, s) if _matches(i, filters)]
    villages = {v.id: v for v in s.villages}
    picked = [(villages[i.village_id], f"{COLUMN_LABELS[i.column]} · {' · '.join(i.reasons)}",
               i.days) for i in found]
    picked.sort(key=lambda p: (-(p[2] if p[2] is not None else -1), p[0].id))
    shown = picked if limit is None else picked[:limit]
    names = S._names(db, [v.id for v, _, _ in shown])
    rows = [
        {**S._where(s, v), "village_id": names.get(v.id, (None, None))[0],
         "village_name": names.get(v.id, (None, None))[1], "state": state, "days": days}
        for v, state, days in shown
    ]
    return {"unit": "villages", "total": len(picked), "villages": len(picked),
            "sites": len({v.site.id for v, _, _ in picked}), "items": rows}
