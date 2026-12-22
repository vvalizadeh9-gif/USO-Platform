"""KPI & Performance endpoints.

Every route here re-checks the role and re-derives the scope from the signed-in
account. Nothing trusts ``lens`` or ``key`` from the query string except for
PM and Viewer, the only roles allowed to look at somebody else's numbers
(Viewer read-only: every write route below stays PM-only). A request
for data outside the caller's scope is a 403, not an empty result — an empty
result reads as "there is nothing there", which is a different and misleading
answer.

Admin is refused everywhere in this module. That is deliberate and is the
product owner's rule: Admin administers the platform and has no business in the
delivery numbers.
"""
from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import audit_actions
from app.core.access import Feature as F, require_access
from app.core.database import get_db
from app.core.deps import CONTRACTOR, COORDINATOR, REGIONAL, get_current_user
from app.models.reference import User
from app.schemas import (
    KpiLinkableUser,
    KpiPersonLink,
    ProvinceMappingOut,
    ProvinceMappingReassign,
    ProvinceMappingWrite,
)
from app.schemas.roles_performance import AreaPayload, MonthPayload
from app.services import gap_export, kpi, kpi_export, kpi_mapping, province_assignment, rollout
from app.services.performance import area as perf_area
from app.services.performance import export as perf_export
from app.services.performance import holders as perf_holders
from app.services.performance import month as perf_month
from app.services.performance import national as perf_national
from app.services.performance import panel as perf_panel
from app.services.performance import ranking as perf_ranking
from app.services.performance import ranking_score
from app.services.performance import ranking_rules as perf_rules
from app.services.performance import status as perf_status
from app.services.performance import village_rows as perf_villages
from app.services.audit import record_audit

router = APIRouter(prefix="/kpi", tags=["kpi"])

#: UEP-25: every export also needs the "Export to Excel" feature.
EXPORTER = Depends(require_access(F.EXPORTS))

_XLSX_MEDIA_TYPE = (
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
)


def _lens_key(
    lens: str | None = Query(
        None, description="rm | coordinator | contractor | region (PM only)"
    ),
    key: str | None = Query(None, description="The person, region or contractor"),
) -> tuple[str | None, str | None]:
    return lens, key


# ----- Roles Performance: Month and Area -----------------------------------


@router.get("/month", response_model=MonthPayload)
def roles_month(
    month: str | None = Query(
        None, description="YYYY-MM, Shamsi. Default: the last closed month (see default_month)"
    ),
    by: str = Query("all", description="all | owners | coordinator | contractor | rm"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """One month, section by section. PM and Viewer only. ``by=owners``:
    every row also lists its contractors, regional managers and coordinators,
    highest first; ``by=coordinator|contractor|rm``: one of those lists."""
    return perf_month.payload(db, user, month, by)


@router.get("/area", response_model=AreaPayload)
def roles_area(
    lens_key: tuple[str | None, str | None] = Depends(_lens_key),
    breakdown: str | None = Query(
        None, description="province | region | contractor | coordinator | rm"
    ),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """Where things stand today in one scope, and every member of one
    breakdown with the same measures. ``coordinator`` and ``rm`` are PM and
    Viewer only; ``contractor`` is a 403 for a contractor."""
    lens, key = lens_key
    return perf_area.payload(db, user, lens, key, breakdown)


def _xlsx(built, filename: str) -> Response:
    """Send a built workbook: whole when small, streamed above the threshold
    Lifecycle Gaps uses."""
    headers = {
        "Content-Disposition": f'attachment; filename="{filename}"',
        "X-Row-Count": str(built.rows),
    }
    if built.rows > gap_export.STREAM_THRESHOLD_ROWS:
        return StreamingResponse(built.chunks(), media_type=_XLSX_MEDIA_TYPE, headers=headers)
    try:
        return Response(content=built.read(), media_type=_XLSX_MEDIA_TYPE, headers=headers)
    finally:
        built.file.close()


@router.get("/month.xlsx", dependencies=[EXPORTER])
def roles_month_xlsx(
    month: str | None = Query(None),
    by: str = Query("all"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Response:
    payload = perf_month.payload(db, user, month, by)
    label = f"{payload['month']['year']}-{payload['month']['month']:02d}-{by}"
    return _xlsx(perf_export.month(payload), perf_export.filename("month", label))


@router.get("/area.xlsx", dependencies=[EXPORTER])
def roles_area_xlsx(
    lens_key: tuple[str | None, str | None] = Depends(_lens_key),
    breakdown: str | None = Query(None),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Response:
    lens, key = lens_key
    payload = perf_area.payload(db, user, lens, key, breakdown)
    return _xlsx(perf_export.area(payload), perf_export.filename("area", payload["scope"]["label"]))


_SCOPE = Query(
    None,
    description="lens:key (rm:Name, region:Name, contractor:Name, province:Name) or country. "
    "A coordinator or regional manager may name a contractor working in their scope.",
)


@router.get("/rollout")
def roles_rollout(
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.ROLES_PERFORMANCE)),
) -> dict:
    """Rollout today (UEP-55): this month, the funnel and the provinces, for the
    whole country. PM and Viewer only."""
    return rollout.payload(db, user)


class RolloutSubscriptionIn(BaseModel):
    subscribed: bool


@router.put("/rollout/subscription")
def put_rollout_subscription(
    body: RolloutSubscriptionIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.ROLES_PERFORMANCE)),
) -> dict:
    """Email me Rollout today every Monday: on or off, for the caller only."""
    return {"subscribed": rollout.subscribe(db, user, body.subscribed)}


@router.get("/status")
def roles_status(
    scope: str | None = _SCOPE,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """Where drive test, ICT and CRA stand right now, and why the rest isn't
    done: the progress chain and one table of reasons per column."""
    return perf_status.payload(db, user, scope)


@router.get("/status/drill")
def roles_status_drill(
    column: str = Query(..., description="dt | ict | cra, or a chain step"),
    reason: str | None = Query(None),
    owner: str | None = Query(None),
    unit: str = Query("villages", description="villages | sites"),
    group_by: str | None = Query(None, description="a lens: adds who holds these villages"),
    group_key: str | None = Query(None, description="with group_by: only that holder's villages"),
    scope: str | None = _SCOPE,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """The villages (or sites) behind one number on Status."""
    return perf_status.drill(db, user, scope, column, reason, owner, unit, limit=500,
                             group_by=group_by, group_key=group_key)


@router.get("/status/drill.xlsx", dependencies=[EXPORTER])
def roles_status_drill_xlsx(
    column: str = Query(...),
    reason: str | None = Query(None),
    owner: str | None = Query(None),
    unit: str = Query("villages"),
    group_by: str | None = Query(None),
    group_key: str | None = Query(None),
    scope: str | None = _SCOPE,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Response:
    """The same list as the panel, whole, as one sheet: the row count is the
    number that was clicked."""
    payload = perf_status.drill(db, user, scope, column, reason, owner, unit,
                                group_by=group_by, group_key=group_key)
    return _xlsx(perf_export.status_drill(payload), perf_export.filename("status", column))


@router.get("/status.xlsx", dependencies=[EXPORTER])
def roles_status_xlsx(
    scope: str | None = _SCOPE,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Response:
    """Every village of the scope, one row each, on all three views (UEP-76)."""
    payload = perf_villages.scope_villages(db, user, scope)
    return _xlsx(perf_export.status_villages(payload), perf_export.filename("status", payload["scope"]))


# ----- Status › Who holds it and the side panel (UEP-48) -------------------

_GROUP_BY = Query("province", description="province | region | contractor | coordinator | rm")
_EXPAND = Query(None, description="with group_by=province: that province's contractor rows")
_FILTERS = Query(None, alias="f", description="key:value, repeated. Keys: col (once: dt, ict, cra or a "
                 "chain step), reason, age, province, region, contractor, coordinator, rm. The same "
                 "key twice means either value")


@router.get("/status/holders")
def roles_status_holders(
    group_by: str = _GROUP_BY,
    expand: str | None = _EXPAND,
    scope: str | None = _SCOPE,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """What is left, by holder: drive test, ICT and CRA not done, each split by
    state. The totals equal Status's."""
    return perf_holders.holders(db, user, scope, group_by, expand)


@router.get("/status/national")
def roles_status_national(
    group_by: str = _GROUP_BY,
    scope: str | None = _SCOPE,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """Against national: every member of one grouping with the five shares the
    totals show, and the country's (none for a contractor)."""
    return perf_national.payload(db, user, scope, group_by)


@router.get("/status/panel")
def roles_status_panel(
    f: list[str] | None = _FILTERS,
    scope: str | None = _SCOPE,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """The details panel for any number on Status: how many, why, for how long
    and who holds them, by each key not filtered on."""
    return perf_panel.panel(db, user, scope, f)


@router.get("/status/panel/villages")
def roles_status_panel_villages(
    f: list[str] | None = _FILTERS,
    scope: str | None = _SCOPE,
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """The panel's villages, a page at a time: the rows of its Excel file."""
    return perf_panel.villages(db, user, scope, f, limit, offset)


@router.get("/status/panel/villages.xlsx", dependencies=[EXPORTER])
def roles_status_panel_villages_xlsx(
    f: list[str] | None = _FILTERS,
    scope: str | None = _SCOPE,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Response:
    """The same list, whole: each village of the selection once (UEP-76)."""
    payload = perf_panel.villages(db, user, scope, f)
    return _xlsx(perf_export.status_villages(payload), perf_export.filename("status", "panel"))


# ----- Roles Performance: Ranking (UEP-44) ---------------------------------
#
# Everyone with Roles Performance sees every peer group, with names (the PM's
# decision, which reverses the old "only the PM ranks people"). Basket teams
# and Admin have no Roles Performance access, so they are refused here.


class RankingRuleIn(BaseModel):
    item_key: str
    points: int
    enabled: bool


class RankingRulesIn(BaseModel):
    rules: list[RankingRuleIn]


@router.get("/ranking")
def roles_ranking(
    from_: date | None = Query(None, alias="from", description="Custom period start; empty for Total"),
    to: date | None = Query(None, description="Custom period end; empty for Total"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """Every step of every group, both modes, in one response."""
    kpi.require_kpi_access(user)
    return perf_ranking.payload(db, user, from_, to)


@router.get("/ranking/score")
def roles_ranking_score(
    tech: str = Query("both", description="ict, cra or both"),
    year: int = Query(..., description="Shamsi year"),
    month: int | None = Query(None, description="Shamsi month; empty for the year to date"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """UEP-70: every person's qty approved and 0-100 score for one period."""
    kpi.require_kpi_access(user)
    return ranking_score.board(db, tech, year, month)


@router.get("/ranking/score/drill")
def roles_ranking_score_drill(
    group: str = Query(...), person: str = Query(...), tech: str = Query("both"),
    year: int = Query(...), month: int | None = Query(None),
    db: Session = Depends(get_db), user: User = Depends(get_current_user),
) -> dict:
    """UEP-70: the villages behind one person's Qty approved."""
    kpi.require_kpi_access(user)
    return ranking_score.drill(db, group, person, tech, year, month, limit=500)


@router.get("/ranking/score/drill.xlsx", dependencies=[EXPORTER])
def roles_ranking_score_drill_xlsx(
    group: str = Query(...), person: str = Query(...), tech: str = Query("both"),
    year: int = Query(...), month: int | None = Query(None),
    db: Session = Depends(get_db), user: User = Depends(get_current_user),
) -> Response:
    kpi.require_kpi_access(user)
    payload = ranking_score.drill(db, group, person, tech, year, month)
    return _xlsx(perf_export.ranking_drill(payload), perf_export.filename("ranking", person))


@router.put("/ranking/rules")
def put_ranking_rules(
    body: RankingRulesIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """PM and Admin change what an item is worth; saved for everyone at once."""
    if not perf_rules.can_edit(user):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the PM and Admin can change the points")
    before = {r["item_key"]: r for r in perf_rules.get(db)}
    changes = [c.model_dump() for c in body.rules]
    try:
        perf_rules.update(db, user, changes)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    after = {r["item_key"]: r for r in perf_rules.get(db)}
    moved = [k for k in after if (before[k]["points"], before[k]["enabled"]) != (after[k]["points"], after[k]["enabled"])]
    if moved:
        record_audit(
            db, user_id=user.id, action=audit_actions.UPDATED, module="Insights",
            entity_type="RankingPointRule", entity_id=None,
            old_value={k: {"points": before[k]["points"], "enabled": before[k]["enabled"]} for k in moved},
            new_value={k: {"points": after[k]["points"], "enabled": after[k]["enabled"]} for k in moved},
        )
    db.commit()
    return {"rules": list(after.values())}


def _ranking_drill_args(
    group: str = Query(...), person: str = Query(...), step: int = Query(..., ge=0),
    mode: str = Query("points", description="points | approvals"),
    item: str | None = Query(None), tech: str = Query("both"), show: str = Query("approved"),
    from_: date | None = Query(None, alias="from"), to: date | None = Query(None),
) -> dict:
    return {"group": group, "person": person, "step": step, "mode": mode, "item": item,
            "tech": tech, "show": show, "period": perf_ranking.parse_period(from_, to)}


@router.get("/ranking/drill")
def roles_ranking_drill(
    args: dict = Depends(_ranking_drill_args),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """The sites and villages behind one person's value at one step."""
    kpi.require_kpi_access(user)
    return perf_ranking.drill(db, **args, limit=500)


@router.get("/ranking/drill.xlsx", dependencies=[EXPORTER])
def roles_ranking_drill_xlsx(
    args: dict = Depends(_ranking_drill_args),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Response:
    kpi.require_kpi_access(user)
    payload = perf_ranking.drill(db, **args)
    return _xlsx(perf_export.ranking_drill(payload), perf_export.filename("ranking", args["person"]))


@router.get("/lenses")
def kpi_lenses(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """What the "whose?" picker may offer this user.

    For PM and Viewer, every person behind each lens, every province and CRA
    region, and (``past``) people who owned provinces once and own none now.
    For everyone else only their own: the page shows it as a fixed chip, and
    the server would refuse anything else anyway.
    """
    kpi.require_kpi_access(user)
    if kpi.may_compare(user):
        lenses = (*kpi.LENSES, kpi.LENS_PROVINCE)
        return {
            "selectable": True,
            "options": {lens: kpi.lens_options(db, lens) for lens in lenses},
            "past": {lens: kpi.past_owners(db, lens) for lens in kpi.LENSES},
            "labels": {
                kpi.LENS_PROVINCE: {
                    fa: kpi.province_label(fa)
                    for fa in kpi.lens_options(db, kpi.LENS_PROVINCE)
                }
            },
        }
    scope = kpi.resolve_scope(db, user, None, None)
    out = {"selectable": False, "options": {scope.lens: [scope.key]}, "lens": scope.lens, "key": scope.key}
    if user.role.name != CONTRACTOR:
        # Status: a coordinator or regional manager may narrow to one of the
        # contractors working in their own scope.
        out["contractors"] = perf_status.contractors_in_scope(db, user)
    return out


# ----- The old single-scope page (deprecated) -----------------------------
#
# Served the KPI & Performance page that Roles Performance replaced. Kept for
# one release so a cached frontend keeps working, then removed. Every payload
# carries the country benchmark, so a contractor is refused (UEP-37).

def _not_contractor(user: User = Depends(get_current_user)) -> None:
    if user.role.name == CONTRACTOR:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN, "This page was replaced by Roles performance."
        )


NOT_CONTRACTOR = Depends(_not_contractor)


@router.get("/summary", deprecated=True, dependencies=[NOT_CONTRACTOR])
def kpi_summary(
    lens_key: tuple[str | None, str | None] = Depends(_lens_key),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """Deprecated: use ``/kpi/area``.

    The whole old page for one scope: both funnels, the heatmap, the country
    benchmark, and when CPM was last imported."""
    lens, key = lens_key
    return kpi.summary(db, user, lens, key)


@router.get("/contractors", deprecated=True)
def kpi_contractors(
    key: str | None = Query(None, description="The PSO coordinator"),
    mode: str = Query("ict", description="ict | cra"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """Per-contractor acceptance progress inside one coordinator's regions.

    PM and PSO Coordinator only. A Regional Manager or a Contractor asking for
    this gets a 403 — the brief hides contractor comparison from both.
    """
    return kpi.contractors(db, user, key, mode)


@router.get("/export.xlsx", deprecated=True, dependencies=[EXPORTER, NOT_CONTRACTOR])
def kpi_export_xlsx(
    lens_key: tuple[str | None, str | None] = Depends(_lens_key),
    mode: str = Query("ict", description="Which mode the contractors sheet uses"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Response:
    """The same page as a workbook. Built from the same service call the screen
    makes, so a number in the file cannot differ from the one on screen."""
    lens, key = lens_key
    payload = kpi.summary(db, user, lens, key)
    contractor_block = _contractor_block(db, user, payload, mode)
    content = kpi_export.build_workbook(payload, contractor_block)
    return Response(
        content=content,
        media_type=_XLSX_MEDIA_TYPE,
        headers={
            "Content-Disposition": (
                f'attachment; filename="{kpi_export.filename(payload, "xlsx")}"'
            )
        },
    )


@router.get("/export.pdf", deprecated=True, dependencies=[EXPORTER, NOT_CONTRACTOR])
def kpi_export_pdf(
    lens_key: tuple[str | None, str | None] = Depends(_lens_key),
    mode: str = Query("ict", description="Which mode the contractors table uses"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Response:
    """The same page as an A4 landscape PDF, from the same service call."""
    lens, key = lens_key
    payload = kpi.summary(db, user, lens, key)
    contractor_block = _contractor_block(db, user, payload, mode)
    content = kpi_export.build_pdf(payload, contractor_block)
    return Response(
        content=content,
        media_type="application/pdf",
        headers={
            "Content-Disposition": (
                f'attachment; filename="{kpi_export.filename(payload, "pdf")}"'
            )
        },
    )


def _contractor_block(db: Session, user: User, payload: dict, mode: str) -> dict | None:
    """The contractors table, but only where the screen would show one.

    The export must contain exactly what the screen shows, so this mirrors the
    page's rule rather than inventing its own: the section exists under the
    coordinator lens, for the roles allowed to see it, and nowhere else.
    """
    if payload["lens"] != kpi.LENS_COORDINATOR:
        return None
    if not (kpi.may_compare(user) or user.role.name == COORDINATOR):
        return None
    return kpi.contractors(db, user, payload["key"], mode)


# ----- Mapping (PM only) --------------------------------------------------


@router.get("/mapping")
def get_mapping(
    include_history: bool = Query(False),
    db: Session = Depends(get_db),
    _: User = Depends(require_access(F.KPI_MAPPING, "view")),
) -> dict:
    """The 31 provinces and who currently owns each, plus the side panel.

    PM only. Admin is excluded here as well as from the page: the brief gives
    this data to the PM alone.
    """
    rows = kpi_mapping.current_rows(db)
    payload = {
        "rows": [ProvinceMappingOut.model_validate(r).model_dump() for r in rows],
        "people": kpi_mapping.people_summary(db),
        "unmapped_provinces": kpi_mapping.unmapped_cpm_provinces(db),
        "last_cpm_import": kpi.last_cpm_import(db),
    }
    if include_history:
        payload["history"] = {
            row.province_fa: [
                ProvinceMappingOut.model_validate(h).model_dump()
                for h in kpi_mapping.history(db, row.province_fa)
            ]
            for row in rows
        }
    return payload


def _require_region_coordinator(db: Session, payload: ProvinceMappingWrite) -> None:
    """A province's coordinator is its CRA region's (UEP-17). Set on Province
    assignments; here only the regional manager may change. The payload's
    name is replaced by the region's own spelling."""
    try:
        payload.pso_coordinator = province_assignment.require_region_coordinator(
            db, payload.cra_region, payload.pso_coordinator
        )
    except province_assignment.AssignmentError as exc:
        raise HTTPException(422, str(exc)) from exc


@router.put("/mapping/{mapping_id}", response_model=ProvinceMappingOut)
def correct_mapping(
    mapping_id: int,
    payload: ProvinceMappingWrite,
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.KPI_MAPPING, "edit")),
) -> ProvinceMappingOut:
    """Correct the current row in place, writing no history.

    For a row that was typed wrong. Use POST for a real handover — there was
    never a period during which a typo was true, and recording one as a
    reassignment would invent a handover that never happened.
    """
    row = kpi_mapping.get_open_row(db, mapping_id)
    _require_region_coordinator(db, payload)
    before = _snapshot(row)
    kpi_mapping.correct(
        db,
        row,
        cra_region=payload.cra_region,
        pso_coordinator=payload.pso_coordinator,
        regional_manager=payload.regional_manager,
    )
    record_audit(
        db,
        user_id=user.id,
        action=audit_actions.UPDATED,
        module="KPI",
        entity_type="ProvinceMapping",
        entity_id=row.id,
        old_value=before,
        new_value=_snapshot(row),
        reason="Corrected in place (no handover)",
    )
    db.commit()
    db.refresh(row)
    return ProvinceMappingOut.model_validate(row)


@router.post("/mapping/{mapping_id}/reassign", response_model=ProvinceMappingOut)
def reassign_mapping(
    mapping_id: int,
    payload: ProvinceMappingReassign,
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.KPI_MAPPING, "edit")),
) -> ProvinceMappingOut:
    """Hand a province over: close the current row, open a new one."""
    row = kpi_mapping.get_open_row(db, mapping_id)
    _require_region_coordinator(db, payload)
    before = _snapshot(row)
    fresh = kpi_mapping.reassign(
        db,
        row,
        cra_region=payload.cra_region,
        pso_coordinator=payload.pso_coordinator,
        regional_manager=payload.regional_manager,
        effective_from=payload.effective_from or date.today(),
    )
    record_audit(
        db,
        user_id=user.id,
        action=audit_actions.ASSIGNED,
        module="KPI",
        entity_type="ProvinceMapping",
        entity_id=fresh.id,
        old_value=before,
        new_value=_snapshot(fresh),
        reason=f"Province reassigned from {fresh.effective_from.isoformat()}",
    )
    db.commit()
    db.refresh(fresh)
    return ProvinceMappingOut.model_validate(fresh)


@router.get("/mapping/links", response_model=list[KpiLinkableUser])
def list_links(
    db: Session = Depends(get_db),
    _: User = Depends(require_access(F.KPI_MAPPING, "view")),
) -> list[KpiLinkableUser]:
    """Every Regional Manager and Coordinator account, and who it is linked to.

    An unlinked account is refused the KPI page, so this list is how a PM sees
    which ones still need linking.
    """
    accounts = db.execute(
        select(User).join(User.role).where(
            User.role.has(name=REGIONAL) | User.role.has(name=COORDINATOR)
        ).order_by(User.first_name, User.family_name)
    ).scalars().all()
    return [
        KpiLinkableUser(
            id=a.id,
            username=a.username,
            full_name=a.full_name,
            role_name=a.role.name,
            kpi_person_name=a.kpi_person_name,
        )
        for a in accounts
    ]


@router.put("/mapping/links/{user_id}", response_model=KpiLinkableUser)
def set_link(
    user_id: int,
    payload: KpiPersonLink,
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.KPI_MAPPING, "edit")),
) -> KpiLinkableUser:
    """Point a user account at a name in the mapping, or clear it."""
    account = db.get(User, user_id)
    if account is None:
        raise HTTPException(404, "No such user")
    before = account.kpi_person_name
    kpi_mapping.set_person_name(db, account, payload.kpi_person_name)
    record_audit(
        db,
        user_id=user.id,
        action=audit_actions.USER_UPDATED,
        module="KPI",
        entity_type="User",
        entity_id=account.id,
        old_value={"kpi_person_name": before},
        new_value={"kpi_person_name": account.kpi_person_name},
        reason="KPI person link changed",
    )
    db.commit()
    db.refresh(account)
    return KpiLinkableUser(
        id=account.id,
        username=account.username,
        full_name=account.full_name,
        role_name=account.role.name,
        kpi_person_name=account.kpi_person_name,
    )


@router.get("/mapping/names")
def mapping_names(
    db: Session = Depends(get_db),
    _: User = Depends(require_access(F.KPI_MAPPING, "view")),
) -> dict:
    """The distinct names currently in use, to offer in the link picker."""
    return {
        "regional_managers": kpi_mapping.known_names(db, kpi.LENS_RM),
        "coordinators": kpi_mapping.known_names(db, kpi.LENS_COORDINATOR),
    }


def _snapshot(row) -> dict:
    return {
        "province_fa": row.province_fa,
        "cra_region": row.cra_region,
        "pso_coordinator": row.pso_coordinator,
        "regional_manager": row.regional_manager,
        "effective_from": row.effective_from.isoformat(),
        "effective_to": row.effective_to.isoformat() if row.effective_to else None,
    }
