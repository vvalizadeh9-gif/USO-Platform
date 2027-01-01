"""The four totals and "Who did what" (UEP-43b, UEP-78): both are folds of
the same counted units (:mod:`counting`), so every table adds up to the cards.
"""
from __future__ import annotations

from collections import defaultdict

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.reference import Contractor, Province
from app.models.workitem import Site, WorkItem
from app.services import kpi
from app.services.activity import counting as C
from app.services.activity import feed as F
from app.services.activity import periods as P
from app.services.activity import query as Q


def _members(db: Session, lens: str, access: Q.Access, people: F.Directory) -> set[str]:
    """Everyone the caller's table lists, also with no work in the period."""
    if access.own:
        return _worked_together(db, Province.name, WorkItem.dt_sc_contractor_id == access.contractor_id)
    if access.provinces is None:
        return set(kpi.lens_options(db, lens))
    if lens == Q.LENS_PROVINCE:
        return set(access.provinces)
    if lens == Q.LENS_CONTRACTOR:
        return _worked_together(db, Contractor.name, Province.name.in_(access.provinces))
    held = (people.ownership.at(province, None) for province in access.provinces)
    return {owner.rm if lens == Q.LENS_RM else owner.coordinator for owner in held if owner}


def _worked_together(db: Session, column, *where) -> set[str]:
    """The provinces of a contractor, or the contractors of some provinces."""
    return set(db.execute(
        select(column).select_from(WorkItem)
        .join(Site, WorkItem.site_id == Site.id)
        .join(Province, Province.id == Site.province_id)
        .join(Contractor, Contractor.id == WorkItem.dt_sc_contractor_id)
        .where(WorkItem.deleted_at.is_(None), *where).distinct()
    ).scalars())


def label_of(lens: str, name: str) -> str:
    return kpi.province_label(name) if lens == Q.LENS_PROVINCE else name


def rows(db: Session, lens: str, access: Q.Access, people: F.Directory,
         counted: dict[C.Unit, F.Event]) -> list[dict]:
    """One row per member by name; work without an owner comes last."""
    groups: dict[str, dict[C.Unit, F.Event]] = defaultdict(dict)
    for unit, event in counted.items():
        groups[Q.owner_of(event, lens, people)][unit] = event
    nobody = Q.NOBODY[lens]
    names = (set(groups) | _members(db, lens, access, people)) - {nobody}
    ordered = sorted(names, key=lambda name: label_of(lens, name).casefold())
    return [_row(name, label_of(lens, name), groups.get(name, {})) for name in ordered] + (
        [{**_row(nobody, nobody, groups[nobody]), "nobody": True}] if nobody in groups else [])


def _row(key: str, label: str, counted: dict[C.Unit, F.Event]) -> dict:
    found = C.figures(counted)
    return {"key": key, "label": label, **found}


def summary(db: Session, user, query: Q.Query) -> dict:
    """The page's cards and table. Its filter narrows only the list."""
    access, query = Q.allowed(db, user, query)
    people = F.Directory(db)
    counted = C.owners(Q.period_events(db, people, access, query.period))
    return {
        "period": query.period.as_dict(P.tehran_now().date()), "lens": query.lens,
        "lenses": list(access.lenses), "totals": C.figures(counted),
        "rows": rows(db, query.lens, access, people, counted),
    }
