"""Who holds a village, and who may group by what (Status, UEP-48 / UEP-76).

One list of the five keys a manager asks about, one permission rule and one
tagger, read by Who holds it, Against national, the details panel and the
village file, so no two of them can name a different holder.
"""
from __future__ import annotations

from collections.abc import Callable

from fastapi import HTTPException, status as http
from sqlalchemy.orm import Session

from app.core.deps import CONTRACTOR
from app.core.province_directory import UNKNOWN_PROVINCE_LABEL
from app.services import kpi
from app.services.performance.ownership import UNATTRIBUTED, Ownership

G_PROVINCE, G_REGION, G_CONTRACTOR = "province", "region", "contractor"
G_COORDINATOR, G_RM = "coordinator", "rm"
GROUPINGS = (G_PROVINCE, G_REGION, G_CONTRACTOR, G_COORDINATOR, G_RM)
GROUP_LABELS = {
    G_PROVINCE: "Province", G_REGION: "CRA region", G_CONTRACTOR: "Contractor",
    G_COORDINATOR: "Coordinator", G_RM: "Regional manager",
}
_LENS = {G_REGION: kpi.LENS_REGION, G_COORDINATOR: kpi.LENS_COORDINATOR, G_RM: kpi.LENS_RM}

#: ``(province_fa, contractor) -> {grouping: holder}``.
Tagger = Callable[[str | None, str | None], dict[str, str]]


def allowed(user) -> tuple[str, ...]:
    """PM and Viewer: all five. A coordinator or RM: province or contractor,
    inside their own scope. A contractor: province only."""
    if kpi.may_compare(user):
        return GROUPINGS
    if user.role.name == CONTRACTOR:
        return (G_PROVINCE,)
    return (G_PROVINCE, G_CONTRACTOR)


def offered(user) -> list[dict]:
    return [{"key": g, "label": GROUP_LABELS[g]} for g in allowed(user)]


def require(user, group_by: str) -> None:
    if group_by not in GROUPINGS:
        raise HTTPException(422, f"group_by must be one of {', '.join(GROUPINGS)}")
    if group_by not in allowed(user):
        raise HTTPException(http.HTTP_403_FORBIDDEN, "You may not group by that")


def tagger(db: Session) -> Tagger:
    """Every holder of a (province, contractor) cell, by today's ownership."""
    who = Ownership.load(db)
    cache: dict[tuple, dict[str, str]] = {}

    def holders_of(province_fa: str | None, contractor: str | None) -> dict[str, str]:
        key = (province_fa, contractor)
        if key not in cache:
            cache[key] = {
                G_PROVINCE: province_fa or UNATTRIBUTED,
                G_CONTRACTOR: contractor or UNATTRIBUTED,
                **{name: who.owner(lens, province_fa, contractor, None) for name, lens in _LENS.items()},
            }
        return cache[key]

    return holders_of


def label(group: str, key: str) -> str:
    if group == G_PROVINCE:
        return UNKNOWN_PROVINCE_LABEL if key == UNATTRIBUTED else kpi.province_label(key)
    return key


def named(name: str) -> str | None:
    """A holder's name, or None when nobody holds it."""
    return None if name == UNATTRIBUTED else name
