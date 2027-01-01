"""Status › Who holds it: what is left, by holder (UEP-48, UEP-76).

A fold of the entries Status already counts (:class:`status.Entry`: one
village in one row of one column), tagged with who holds them.

Counting rules (docs/design/insights.md):

* Drive test counts sites, ICT and CRA villages (UEP-56), so a village
  waiting for both ICT and CRA is counted in both columns;
* every count is also split by state (moving, problem, not started). A site
  or village has one state per column, so the three parts add up to it.
"""
from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.services.performance import groupings as G
from app.services.performance import status as S
from app.services.performance import waiting

#: One entry with its column and its holders.
Tagged = tuple[str, S.Entry, dict[str, str]]


def _tagged(db: Session, s: S.Status, age: str | None) -> list[Tagged]:
    """Every entry, or (``age``) those that have waited so long in their
    column: the panel's own bands, so its count is the number clicked."""
    tag = G.tagger(db)
    return [
        (column, e, tag(e.village.site.province_fa, e.village.site.contractor))
        for column in S.COLUMNS
        for e in s.columns[column].entries
        if age is None or waiting.band_of(S.age_days(e.place.since, s.today)) == age
    ]


def _row(key: str, label: str, members: Iterable[Tagged], meta: dict | None = None) -> dict:
    counted = {c: {state: set() for state in S.STATES} for c in S.COLUMNS}
    for column, entry, _ in members:
        counted[column][entry.place.state].add(S.counted_id(column, entry.village))
    states = {c: {state: len(ids) for state, ids in by_state.items()} for c, by_state in counted.items()}
    return {
        "key": key, "label": label, "meta": meta,
        **{c: sum(by_state.values()) for c, by_state in states.items()},
        "states": states,
    }


def _province_meta(members: list[Tagged]) -> dict:
    holders_ = members[0][2]
    return {"coordinator": G.named(holders_[G.G_COORDINATOR]), "rm": G.named(holders_[G.G_RM])}


def _grouped(found: Iterable[Tagged], group: str) -> dict[str, list[Tagged]]:
    out: dict[str, list[Tagged]] = defaultdict(list)
    for item in found:
        out[item[2][group]].append(item)
    return out


def _sorted_rows(rows: list[dict]) -> list[dict]:
    return sorted(rows, key=lambda r: (-r[S.COLUMN_DT], r["label"].casefold()))


def holders(db: Session, user, scope_text: str | None, group_by: str,
            expand: str | None = None, age: str | None = None) -> dict:
    """The Who holds it table. With ``expand`` (a province key, and
    ``group_by=province``): that province's contractor sub-rows instead."""
    G.require(user, group_by)
    if expand is not None:
        if group_by != G.G_PROVINCE:
            raise HTTPException(422, "expand needs group_by=province")
        G.require(user, G.G_CONTRACTOR)
    if age is not None and age not in {key for _, key, _ in waiting.AGE_BANDS}:
        raise HTTPException(422, "age must be one of the waiting bands")
    s = S.build(db, user, scope_text)
    found = _tagged(db, s, age)
    group = group_by
    if expand is not None:
        found = [item for item in found if item[2][G.G_PROVINCE] == expand]
        group = G.G_CONTRACTOR
    show_people = group == G.G_PROVINCE and not s.own
    rows = [
        _row(key, G.label(group, key), members, _province_meta(members) if show_people else None)
        for key, members in _grouped(found, group).items()
    ]
    return {
        "as_of": s.today.isoformat(),
        "group_by": group_by,
        "expand": expand,
        "rows": _sorted_rows(rows),
        "totals": _row("total", "Total", found),
    }
