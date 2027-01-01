"""One row per village: every Excel file of Status, and "Open village list"
(UEP-76).

A row says where the village stands in all three columns at once, whatever
number was clicked, so two files of the same day can be laid side by side.
"""
from __future__ import annotations

from collections.abc import Iterable

from sqlalchemy.orm import Session

from app.services import kpi
from app.services.performance import facts as F
from app.services.performance import groupings as G
from app.services.performance import status as S

NOT_ON_AIR, NOT_TESTED = "Not on air", "Drive test not done"
DONE, APPROVED = "Done", "Approved"
_DT_STATES = {S.STATE_MOVING: "Ongoing", S.STATE_PROBLEM: "Problematic", S.STATE_NOT_STARTED: "Not started"}
_CASE_STATES = {S.STATE_MOVING: "Waiting", S.STATE_PROBLEM: "Rejected", S.STATE_NOT_STARTED: "Not sent"}
#: A contractor's drive tests have two states, and its own words for them.
_OWN_DT_STATES = {S.STATE_MOVING: "Waiting for your drive test", S.STATE_NOT_STARTED: "Handed in"}

Places = dict[str, dict[int, S.Place]]


def _places(s: S.Status) -> Places:
    return {key: {e.village.id: e.place for e in column.entries} for key, column in s.columns.items()}


def _drive_test(v: F.VillageNow, place: S.Place | None, own: bool) -> tuple[str, str | None]:
    if place is None:
        return (DONE if v.site.dt_done else NOT_ON_AIR), None
    if own:
        return _OWN_DT_STATES[place.state], None
    return _DT_STATES[place.state], place.labels


def _approval(v: F.VillageNow, approved: bool, place: S.Place | None) -> tuple[str | None, str | None]:
    if place is not None:
        return _CASE_STATES[place.state], place.labels
    return (APPROVED if approved else NOT_TESTED), None


def _days(place: S.Place | None, s: S.Status) -> int | None:
    return None if place is None else S.age_days(place.since, s.today)


def _contractor(s: S.Status, v: F.VillageNow) -> str | None:
    """A contractor reads no other company's name, not even on a site that
    moved to one (UEP-37)."""
    return s.scope.key if s.own else v.site.contractor


def rows(db: Session, s: S.Status, villages: Iterable[F.VillageNow],
         limit: int | None = None, offset: int = 0) -> list[dict]:
    """The villages in site order. A village without an ID or a name keeps its
    row, with the cell empty."""
    tag = G.tagger(db)
    places = _places(s)

    def site_code(v: F.VillageNow) -> str:
        site = s.rows[v.site.id].site
        return (site.site_code if site else None) or ""

    ordered = sorted(villages, key=lambda v: (site_code(v), v.id))
    ordered = ordered[offset:] if limit is None else ordered[offset:offset + limit]
    names = S.village_names(db, [v.id for v in ordered])
    out = []
    for v in ordered:
        code, name = names.get(v.id, (None, None))
        held = tag(v.site.province_fa, v.site.contractor)
        dt, ict, cra = (places[c].get(v.id) for c in S.COLUMNS)
        dt_status, dt_reason = _drive_test(v, dt, s.own)
        ict_status, ict_reason = _approval(v, v.ict, ict)
        cra_status, cra_reason = _approval(v, v.cra, cra)
        out.append({
            "id": v.id, "work_item_id": v.site.id, "village_id": code, "village_name": name, "site_id": site_code(v) or None,
            "province": kpi.province_label(v.site.province_fa) if v.site.province_fa else None,
            "region": G.named(held[G.G_REGION]),
            "contractor": _contractor(s, v),
            "coordinator": None if s.own else G.named(held[G.G_COORDINATOR]),
            "rm": None if s.own else G.named(held[G.G_RM]),
            "on_air": "Yes" if v.site.on_air else "No",
            "dt_status": dt_status, "dt_reason": dt_reason,
            "ict_status": ict_status, "ict_reason": ict_reason,
            "cra_status": cra_status, "cra_reason": cra_reason,
            "dt_days": _days(dt, s), "ict_days": _days(ict, s), "cra_days": _days(cra, s),
        })
    return out


def place_villages(db: Session, user, group: str | None = None, key: str | None = None) -> dict:
    """The reader's own villages, or those of one province or CRA region
    inside them (UEP-77, the Map's file)."""
    s = S.build(db, user, None)
    tag = G.tagger(db)
    chosen = s.villages if group is None else [
        v for v in s.villages if tag(v.site.province_fa, v.site.contractor)[group] == key]
    return {"own": s.own, "rows": rows(db, s, chosen)}


def scope_villages(db: Session, user, scope_text: str | None) -> dict:
    """Every village of the scope: the top bar's Export, on all three views."""
    s = S.build(db, user, scope_text)
    return {"own": s.own, "scope": s.scope.label, "selection": "All villages",
            "rows": rows(db, s, s.villages)}
