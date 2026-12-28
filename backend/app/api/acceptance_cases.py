"""Acceptance cases (UEP-22): the Filing inbox (Insights > Acceptance baskets retired in UEP-48).

Resolves the caller, maps errors, holds no rules: those are in
``services/acceptance_cases``. Every endpoint is scoped by role (§4.4) inside
the services; the area check here only keeps out roles with no Filing.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.exports import recorded
from app.core.access import (
    RESULTS_TAB,
    VALIDATION_TAB,
    Area,
    Feature,
    allows_any,
    check,
    check_any,
    require_access,
    require_any,
    results_tabs,
)
from app.core.database import get_db
from app.core.deps import PM
from app.models.acceptance_case import AcceptanceCase, STATE_APPROVED, STATE_REJECTED
from app.models.reference import User
from app.services import evidence_store
from app.services.acceptance_cases import (
    correction,
    counts,
    filed,
    filings,
    history,
    inbox,
    journey,
    owners,
    pairs,
    reasons,
    recovery,
    rules,
    scope,
    update,
)
from app.services import village_export
from app.services import acceptance_validation as validation
from app.services.acceptance_cases.scope import CaseRow
from app.services.evidence_files import file_headers
from app.services.home_export import XLSX_MEDIA_TYPE


router = APIRouter(tags=["acceptance-cases"])

_RESULTS = (*RESULTS_TAB.values(), Feature.MY_BASKET)
require_filing = require_any(_RESULTS)
#: A village's own story is read while validating it too.
require_story = require_any((*_RESULTS, *VALIDATION_TAB.values()))
require_filing_edit = require_any(_RESULTS, "edit")
require_recovery_check = require_any(tuple(VALIDATION_TAB.values()), "edit")
require_baskets = require_access(Area.ACCEPTANCE_BASKETS)


def _error(status: int, code: str, message: str, errors: list | None = None) -> HTTPException:
    return HTTPException(status, {"code": code, "message": message, "errors": errors or []})


def _authority(user: User, raw: str, level: str = "view") -> str:
    """The authority asked for, whose own tab the caller must have."""
    value = (raw or "").upper().strip()
    if value not in ("ICT", "CRA"):
        raise _error(400, "invalid_authority", "authority must be ICT or CRA")
    check_any(user, results_tabs(user, value), level)
    return value


def _story_authority(user: User, raw: str) -> str:
    """``_authority`` for what the validation page reads as well."""
    value = (raw or "").upper().strip()
    return value if allows_any(user, [VALIDATION_TAB.get(value, Feature.MY_BASKET)]) else _authority(user, raw)


def _check_cases(db: Session, user: User, case_ids: list[int], tabs_of, level: str = "edit") -> None:
    """403 unless the caller has the tab of every authority behind the cases."""
    found = db.scalars(select(AcceptanceCase.authority).where(AcceptanceCase.id.in_(case_ids)).distinct())
    for authority in found:
        check_any(user, tabs_of(authority), level)


def _refused(db: Session, exc: update.UpdateError) -> HTTPException:
    """Nothing is saved, and the page gets every field at fault."""
    db.rollback()
    return _error(exc.status, "invalid" if exc.status in (400, 422) else "refused", exc.message, exc.errors)


def _kind(user: User) -> str:
    try:
        return scope.require_kind(user)
    except scope.ScopeError as exc:
        raise _error(403, "forbidden", str(exc)) from None


# --------------------------------------------------------------------------
# Filing
# --------------------------------------------------------------------------
@router.get("/acceptance/inbox")
def get_inbox(
    authority: str = Query(..., description="ICT|CRA"),
    tab: str = counts.TAB_ALL,
    q: str | None = Query(None, max_length=4000),
    basket: str | None = Query(None, max_length=80),
    bucket: str | None = Query(None, max_length=20),
    view: str = inbox.VIEW_GROUPS,
    contractor_id: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_filing),
) -> dict:
    """One authority's open cases: two groups, oldest in basket first, or
    (``view=villages``, UEP-32) one row per village with its status bucket."""
    _kind(user)
    counts.ensure_synced(db)
    try:
        out = inbox.build(db, user, _authority(user, authority), tab,
                          inbox.Filters(q, basket, bucket, contractor_id), view)
    except inbox.InboxError as exc:
        raise _error(400, "invalid_tab", str(exc)) from None
    out["can"] = _abilities(user, may_change=allows_any(user, results_tabs(user, authority.upper().strip()), "edit"))
    return out


def _abilities(user: User, *, may_change: bool) -> dict:
    """What the page offers. At See, nothing but reading."""
    kind = scope.viewer_kind(user) if may_change else None
    deciding = may_change and user.role.name in scope.DECIDING_ROLES
    return {
        "record_letters": deciding or kind == scope.KIND_CONTRACTOR,
        "comment": deciding or kind == scope.KIND_CONTRACTOR,
        "fix": deciding or kind in (scope.KIND_CONTRACTOR, scope.KIND_TEAM),
        "change_basket": deciding,
        # UEP-82: who may give a village another owner than its reason's.
        "choose_owner": may_change and reasons.may_choose_owner(user),
        "check_recoveries": deciding,
        # UEP-24 F10: a basket owner marks its own cases fixed (one button).
        "owner_fix": kind == scope.KIND_TEAM,
        "lands_directly": deciding,
        "read_only": not (deciding or kind in (scope.KIND_CONTRACTOR, scope.KIND_TEAM)),
    }


def _comment_line(row: CaseRow, latest: dict | None) -> dict:
    return {
        "stale": row.stale,
        "age_days": row.comment_age,
        "text": latest["text"] if latest and not row.stale else None,
        "author": latest["author"] if latest and not row.stale else None,
    }


def _status_label(row: CaseRow) -> str:
    if row.state == STATE_APPROVED:
        return "Approved"
    if row.state == STATE_REJECTED:
        return "Rejected"
    return f"Waiting for {row.authority}"


def _box(row: CaseRow, latest: dict | None, approved_on) -> dict:
    if row.state == STATE_APPROVED:
        sub = f"Approved on {approved_on:%d %b %Y}" if approved_on else "Approved"
    elif row.state == STATE_REJECTED:
        sub = f"{row.category_label or rules.NEEDS_REASON} · {row.basket_owner}"
    else:
        sub = f"Contractor basket · {row.basket_owner}"
    return {
        "case_id": row.case_id, "authority": row.authority, "state": row.state,
        "label": _status_label(row), "days_in_basket": row.days_in_basket,
        "over_sla": row.over_sla, "sub": sub, "category": row.category_code,
        "basket_key": row.basket_key, "basket_owner": row.basket_owner,
        "in_validation": row.being_checked, "owner_role": row.basket_role,
        "recovering": row.recovering, "recovered": row.recovered,
        "comment": None if row.state == STATE_APPROVED else _comment_line(row, latest),
    }


@router.get("/acceptance/filings")
def get_filings(
    authority: str = Query(..., description="ICT|CRA"),
    month: str | None = Query(None, max_length=7, description="YYYY-MM, Gregorian, or all"),
    status: str = Query("all", max_length=12),
    q: str | None = Query(None, max_length=200),
    cursor: str | None = Query(None, max_length=80),
    db: Session = Depends(get_db),
    user: User = Depends(require_filing),
) -> dict:
    """UEP-41: Filing's History tab, newest first. UEP-104: filed in UEP or
    given by a CPM file (``source``; its ``submission_id`` is negative)."""
    try:
        qy = filings.Query(_authority(user, authority), filings.parse_month(month, counts.clock(db).today),
                           status, q, cursor)
        return filings.list_filings(db, user, qy)
    except scope.ScopeError as exc:
        raise _error(403, "forbidden", str(exc)) from None
    except filings.FilingsError as exc:
        raise _error(400, "invalid_filter", str(exc)) from None


@router.get("/acceptance/filings/{submission_id}")
def get_filing(submission_id: int, db: Session = Depends(get_db), user: User = Depends(require_story)) -> dict:
    """One result with its files and comment, and the village's whole story."""
    try:
        out = filings.filing_detail(db, user, submission_id)
    except scope.ScopeError as exc:
        raise _error(403, "forbidden", str(exc)) from None
    if out is None:
        raise _error(404, "not_found", "Filing not found")
    _story_authority(user, out["authority"])
    return out


class CorrectionIn(BaseModel):
    """UEP-104: what a recorded result should have been, and why."""

    techs: dict[str, str] = Field(..., max_length=5)
    letter_no: str | None = Field(None, max_length=120)
    letter_date: str | None = Field(None, max_length=20)
    reason: str | None = Field(None, max_length=2000)
    category: str | None = Field(None, max_length=40)
    owner: str | None = Field(None, max_length=40)
    comment: str | None = Field(None, max_length=4000)
    request_id: str | None = Field(None, max_length=64)


@router.post("/acceptance/filings/{submission_id}/correct")
def post_correction(submission_id: int, payload: CorrectionIn, db: Session = Depends(get_db),
                    user: User = Depends(require_filing_edit)) -> dict:
    """A PM or coordinator corrects the result that counts; it applies at once."""
    try:
        found = filed.readable(db, user, submission_id)
        if found is None:
            raise _error(404, "not_found", "Filing not found")
        _authority(user, found.authority, "edit")
        correction.correct(db, user, found, correction.CorrectionRequest(**payload.model_dump()))
    except scope.ScopeError as exc:
        raise _error(403, "forbidden", str(exc)) from None
    except update.UpdateError as exc:
        raise _refused(db, exc) from None
    db.commit()
    return {"submission_id": submission_id}


# --------------------------------------------------------------------------
# Export: one row per village (UEP-104)
# --------------------------------------------------------------------------
def _export_authority(user: User, view: str, raw: str) -> str:
    """The authority asked for, when the caller has the page that is exported."""
    if view != village_export.VIEW_VALIDATION:
        return _authority(user, raw)
    value = (raw or "").upper().strip()
    if value not in VALIDATION_TAB:
        raise _error(400, "invalid_authority", "authority must be ICT or CRA")
    check(user, VALIDATION_TAB[value])
    return value


@router.get("/acceptance/village-list/export.xlsx",
            dependencies=[Depends(require_access(Feature.EXPORTS)), recorded("Acceptance villages", "Acceptance")])
def export_villages(
    authority: str = Query(..., description="ICT|CRA"),
    view: str = Query(..., max_length=12, description="todo|history|validation|basket"),
    bucket: str | None = Query(None, max_length=20),
    part: str | None = Query(None, max_length=20),
    month: str | None = Query(None, max_length=7),
    status: str = Query("all", max_length=12),
    contractor_id: int | None = None,
    region_id: int | None = None,
    q: str | None = Query(None, max_length=4000),
    db: Session = Depends(get_db),
    user: User = Depends(require_story),
) -> Response:
    """The villages an Acceptance page shows now, with its own filters."""
    if region_id is not None and user.role.name != PM:
        raise _error(403, "forbidden_filter", "The region filter is the PM's")
    ask = village_export.Ask(_export_authority(user, view, authority), view, bucket, part, month, status,
                             contractor_id, region_id, q)
    try:
        content = village_export.build(db, user, ask)
    except scope.ScopeError as exc:
        raise _error(403, "forbidden", str(exc)) from None
    except (filings.FilingsError, village_export.ExportError) as exc:
        raise _error(400, "invalid_filter", str(exc)) from None
    except validation.ValidationError as exc:
        raise _error(exc.status, exc.code, str(exc)) from None
    return Response(content, media_type=XLSX_MEDIA_TYPE,
                    headers=file_headers(village_export.filename(ask), inline=False))


@router.get("/acceptance/cases/{village_id}")
def get_case(
    village_id: int,
    authority: str = Query(..., description="ICT|CRA"),
    db: Session = Depends(get_db),
    user: User = Depends(require_story),
) -> dict:
    """A village's two status boxes, the current authority's first."""
    _kind(user)
    current = _story_authority(user, authority)
    c = counts.clock(db)
    rows = scope.all_cases_of_village(db, user, c, village_id)
    if not rows:
        raise _error(404, "not_found", "Village not found")
    latest = history.latest_comment(db, [r.case_id for r in rows])
    rows.sort(key=lambda r: r.authority != current)
    head = rows[0]
    return {
        "village": {
            "id": head.village_id, "code": head.village_code, "name": head.village_name,
            "site_code": head.site_code, "work_item_id": head.work_item_id,
            "province": head.province, "tech": head.tech,
            "contractor": head.contractor_name,
        },
        "boxes": [_box(r, latest.get(r.case_id), r.state_since if r.state == STATE_APPROVED else None)
                  for r in rows],
        "sla_days": c.sla_days,
        "fresh_days": c.fresh_days,
    }


@router.get("/acceptance/cases/{village_id}/history")
def get_history(
    village_id: int,
    authority: str = Query(..., description="ICT|CRA"),
    db: Session = Depends(get_db),
    user: User = Depends(require_story),
) -> dict:
    _kind(user)
    wanted = _story_authority(user, authority)
    c = counts.clock(db)
    row = next((r for r in scope.all_cases_of_village(db, user, c, village_id) if r.authority == wanted), None)
    if row is None:
        raise _error(404, "not_found", "Village not found")
    return history.build(db, row, c.today)


@router.get("/acceptance/villages/{village_id}/journey")
def get_journey(village_id: int, db: Session = Depends(get_db), user: User = Depends(require_story)) -> dict:
    """A village's approval journey with ICT and CRA: who did what, and when."""
    _kind(user)
    c = counts.clock(db)
    rows = scope.all_cases_of_village(db, user, c, village_id)
    if not rows:
        raise _error(404, "not_found", "Village not found")
    return journey.of_village(db, rows, c)


@router.get("/acceptance/people")
def get_people(authority: str = Query(..., description="ICT|CRA"), db: Session = Depends(get_db),
               user: User = Depends(require_filing)) -> dict:
    """The History tab's "Done by" list."""
    try:
        return {"people": journey.people(db, user, _authority(user, authority))}
    except scope.ScopeError as exc:
        raise _error(403, "forbidden", str(exc)) from None


@router.get("/acceptance/actions")
def get_actions(
    authority: str = Query(..., description="ICT|CRA"),
    person: int = Query(..., ge=1),
    month: str | None = Query(None, description="YYYY-MM or all"),
    q: str | None = Query(None, max_length=120),
    db: Session = Depends(get_db),
    user: User = Depends(require_filing),
) -> dict:
    """What one person did on this authority's villages, newest first."""
    wanted = _authority(user, authority)
    try:
        ask = journey.Ask(wanted, person, filings.parse_month(month, counts.clock(db).today), q)
        return journey.of_person(db, user, ask)
    except filings.FilingsError as exc:
        raise _error(400, "invalid_filter", str(exc)) from None
    except scope.ScopeError as exc:
        raise _error(403, "forbidden", str(exc)) from None


class UpdateItemIn(BaseModel):
    """UEP-32: one village's result per technology."""

    village_id: int
    techs: dict[str, str] = Field(..., max_length=5)
    category: str | None = Field(None, max_length=40)
    owner: str | None = Field(None, max_length=40)
    comment: str | None = Field(None, max_length=4000)


class UpdateIn(BaseModel):
    """One choice for ``village_ids`` (UEP-22), or ``items`` (UEP-32)."""

    village_ids: list[int] = Field(default_factory=list, max_length=update.MAX_VILLAGES)
    authority: str
    choice: str | None = None
    items: list[UpdateItemIn] = Field(default_factory=list, max_length=update.MAX_VILLAGES)
    comment: str | None = Field(None, max_length=4000)
    category: str | None = Field(None, max_length=40)
    owner: str | None = Field(None, max_length=40)
    letter_no: str | None = Field(None, max_length=120)
    letter_date: str | None = Field(None, max_length=20)
    scan_ids: list[str] = Field(default_factory=list, max_length=10)
    request_id: str | None = Field(None, max_length=64)


@router.post("/acceptance/cases/update")
def post_update(payload: UpdateIn, db: Session = Depends(get_db), user: User = Depends(require_filing_edit)) -> dict:
    """Save one choice for one or many villages, all or nothing."""
    _kind(user)
    _authority(user, payload.authority, "edit")
    req = update.UpdateRequest(
        village_ids=tuple(payload.village_ids), authority=payload.authority,
        choice=payload.choice, comment=payload.comment, category=payload.category, owner=payload.owner,
        letter_no=payload.letter_no, letter_date=payload.letter_date,
        scan_ids=tuple(payload.scan_ids), request_id=payload.request_id,
        items=tuple(update.ItemInput(i.village_id, dict(i.techs), i.category, i.owner, i.comment)
                    for i in payload.items),
    )
    try:
        outcome = update.save(db, user, req)
    except update.UpdateError as exc:
        raise _refused(db, exc) from None
    db.commit()
    return {
        "authority": outcome.authority, "choice": outcome.choice, "replayed": outcome.replayed,
        "applied": outcome.applied, "in_validation": outcome.in_validation,
        "recovering": outcome.recovering,
    }


class BasketIn(BaseModel):
    """A new reason, a new owner, or both (UEP-82)."""

    category: str = Field(..., max_length=40)
    owner: str | None = Field(None, max_length=40)
    comment: str | None = Field(None, max_length=2000)
    request_id: str | None = Field(None, max_length=64)


@router.post("/acceptance/cases/{case_id}/basket")
def post_basket(case_id: int, payload: BasketIn, db: Session = Depends(get_db),
                user: User = Depends(require_filing_edit)) -> dict:
    _check_cases(db, user, [case_id], lambda a: results_tabs(user, a))
    try:
        update.change_basket(db, user, case_id, payload.category, payload.owner,
                             payload.comment, payload.request_id)
    except update.UpdateError as exc:
        raise _refused(db, exc) from None
    db.commit()
    return {"case_id": case_id, "category": payload.category}


class OwnerActionIn(BaseModel):
    action: str = Field(..., max_length=20)
    comment: str | None = Field(None, max_length=4000)
    scan_ids: list[str] = Field(default_factory=list, max_length=10)
    request_id: str | None = Field(None, max_length=64)


@router.post("/acceptance/cases/{case_id}/owner")
def post_owner_action(case_id: int, payload: OwnerActionIn, db: Session = Depends(get_db),
                      user: User = Depends(require_filing_edit)) -> dict:
    """The team that owns a basket comments on, or recovers ("fixed"), a case
    in it. A recovery waits for a PM or coordinator (UEP-82)."""
    try:
        update.owner_action(db, user, case_id, payload.action, payload.comment,
                            tuple(payload.scan_ids), payload.request_id)
    except update.UpdateError as exc:
        raise _refused(db, exc) from None
    db.commit()
    return {"case_id": case_id, "action": payload.action}


class RecoveryReviewIn(BaseModel):
    case_ids: list[int] = Field(..., min_length=1, max_length=update.MAX_VILLAGES)
    decision: str = Field(..., max_length=20)
    reason: str | None = Field(None, max_length=2000)
    request_id: str | None = Field(None, max_length=64)


@router.post("/acceptance/recoveries/review")
def post_recovery_review(payload: RecoveryReviewIn, db: Session = Depends(get_db),
                         user: User = Depends(require_recovery_check)) -> dict:
    """UEP-82: approve recovered villages, or send them back with a reason."""
    _check_cases(db, user, payload.case_ids, lambda a: (VALIDATION_TAB[a],))
    try:
        outcome = recovery.review(db, user, payload.case_ids, payload.decision,
                                  payload.reason, payload.request_id)
    except update.UpdateError as exc:
        raise _refused(db, exc) from None
    db.commit()
    return {"decision": outcome.decision, "count": len(outcome.case_ids),
            "case_ids": outcome.case_ids, "replayed": outcome.replayed}


@router.get("/acceptance/recoveries/{event_id}/files/{index}")
def get_recovery_file(event_id: int, index: int, db: Session = Depends(get_db),
                      user: User = Depends(require_story)) -> Response:
    """One file the owner attached to a recovery, as a download."""
    found = recovery.file_of(db, user, event_id, index)
    if found is None:
        raise _error(404, "not_found", "File not found")
    try:
        content = evidence_store.read(db, found["stored_path"])
    except evidence_store.FileMissing:
        raise _error(404, "missing_file", "The stored file is missing") from None
    return Response(content=content, media_type=evidence_store.media_type_for(found["stored_path"]),
                    headers=file_headers(found["filename"], inline=False))


class PairsIn(BaseModel):
    """UEP-82: a letter's villages as pasted, one site ID and village ID a line."""

    authority: str
    lines: list[str] = Field(..., min_length=1, max_length=pairs.MAX_PAIRS)


@router.post("/acceptance/villages/resolve")
def resolve_villages(payload: PairsIn, db: Session = Depends(get_db),
                     user: User = Depends(require_filing)) -> dict:
    """The pasted villages this user can fill now, and why the others cannot."""
    _kind(user)
    counts.ensure_synced(db)
    return pairs.resolve(db, user, _authority(user, payload.authority), payload.lines)


@router.get("/acceptance/categories")
def get_categories(authority: str | None = Query(None, description="ICT|CRA"), db: Session = Depends(get_db),
                   user: User = Depends(require_story)) -> dict:
    """The reasons a letter can give, each with the owner it sets, and the
    owners a PM or coordinator can choose from."""
    found = reasons.list_active(db, _story_authority(user, authority) if authority else None)
    return {
        "reasons": [{"id": c.id, "code": c.code, "authority": c.authority, "label": c.label,
                     "owner_role": c.basket_role, "owner": owners.owner_name(c.basket_role)} for c in found],
        "owners": owners.owner_options(),
        "can_choose_owner": reasons.may_choose_owner(user),
    }


# --------------------------------------------------------------------------
# Insights > Acceptance baskets: retired in UEP-48
# --------------------------------------------------------------------------
_BASKETS_GONE = (
    "Acceptance baskets was retired in UEP-48. Who holds each village and for how long is "
    "on Insights > Status (/api/v1/kpi/status/holders and /api/v1/kpi/status/panel)."
)


@router.get("/insights/acceptance-baskets", deprecated=True, status_code=410)
def get_baskets(_: User = Depends(require_baskets)) -> dict:
    """Gone (UEP-48): answers 410 with where to look instead."""
    raise HTTPException(410, _BASKETS_GONE)


@router.get("/insights/acceptance-baskets/cell", deprecated=True, status_code=410)
def get_basket_cell(_: User = Depends(require_baskets)) -> dict:
    """Gone (UEP-48): answers 410 with where to look instead."""
    raise HTTPException(410, _BASKETS_GONE)

