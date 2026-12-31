"""Acceptance: the reporting read, and the submission workflow.

Two audiences share this module, and it is worth knowing which is which.

``/overview`` is the read surface — the KPIs, ICT-vs-CRA analysis and
per-province status behind Reports → Acceptance Dashboard. It computes and
returns; it changes nothing.

Everything below it is the work surface behind My Work: the village queue and
its buckets, and the submit / correct / review / evidence endpoints. All of it
goes through services/acceptance_workflow.py — this module resolves and
authorises, and holds no rules of its own.
"""
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.orm import Session

from app.api.exports import recorded
from app.core import audit_actions, jalali
from app.core.access import RESULTS_TAB, VALIDATION_TAB, Area, Feature as F, check, require_access, require_any
from app.core.database import get_db
from app.core.deps import PM, get_current_user
from app.core.streaming import disposition
from app.models.reference import Province, User
from app.schemas import (
    AcceptanceAnalysis,
    AcceptanceKpis,
    AcceptanceOverview,
    AcceptancePlanPeriod,
    AcceptancePlanResponse,
    AcceptancePlanUpdate,
    ContractorAcceptanceKpis,
    AcceptanceProgress,
    AcceptanceSiteList,
    AcceptanceSiteRow,
    AcceptanceTrendMonth,
    AcceptanceTrendsResponse,
    ProvinceAcceptanceRow,
)
from app.services import (
    acceptance_plan,
    acceptance_progress,
    acceptance_progress_export,
    acceptance_site_export,
)
from app.api.drive_test import _province_options as _dt_province_options
from app.core import count_cache
from app.schemas.acceptance_dashboard import AcceptanceDashboard as AcceptanceDashboardPayload
from app.schemas.acceptance_dashboard import AcceptanceDrill as AcceptanceDrillPayload
from app.schemas.acceptance_dashboard import DashboardVillages
from app.services import acceptance_dashboard, cra_regions
from app.services.acceptance_analytics import SITE_METRICS, AcceptanceAnalytics
from app.services.acceptance_village_list import DashboardVillageList

router = APIRouter(prefix="/acceptance", tags=["acceptance"])

#: UEP-25: every export also needs the "Export to Excel" feature.
EXPORTER = Depends(require_access(F.EXPORTS))

#: Insights dashboard reads: who may use them is the central permission map's
#: (``Area.INSIGHTS_ACCEPTANCE``), so a role outside it is a 403 here.
DASHBOARD_READER = Depends(require_access(Area.INSIGHTS_ACCEPTANCE))

#: The target is a PM's to set, mirroring ``api/monthly_plan.py``'s own local
#: alias of the same guard -- re-declared here rather than imported from that
#: sibling module, which is this codebase's existing convention for a
#: one-line role alias.
require_pm = require_access(F.ACCEPTANCE_TARGET, "edit")


def _resolve_province_filter(
    db: Session,
    coordinator_id: int | None,
    regional_manager_id: int | None,
    province_id: int | None = None,
) -> set[int] | None:
    """Turn a coordinator/regional-manager pick into the provinces Admin
    assigned them, intersecting when both are given, and with *province_id*
    (the dashboard's scope picker) when that is given too.

    Returns ``None`` — no province narrowing — when no filter is set, so an
    unfiltered dashboard never pays for this resolution.
    """
    province_ids: set[int] | None = None if province_id is None else {province_id}
    if coordinator_id is not None:
        matched = {
            p.id
            for p in db.query(Province.id).filter(
                Province.coordinator_user_id == coordinator_id
            )
        }
        province_ids = matched if province_ids is None else province_ids & matched
    if regional_manager_id is not None:
        matched = {
            p.id
            for p in db.query(Province.id).filter(
                Province.regional_manager_user_id == regional_manager_id
            )
        }
        province_ids = matched if province_ids is None else province_ids & matched
    return province_ids


@router.get("/overview", response_model=AcceptanceOverview, dependencies=[DASHBOARD_READER])
def acceptance_overview(
    coordinator_id: int | None = Query(default=None),
    regional_manager_id: int | None = Query(default=None),
    contractor_id: int | None = Query(default=None),
    province_id: int | None = Query(default=None),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> AcceptanceOverview:
    """Return the Acceptance dashboard payload for this user's scope.

    The three filters narrow that scope further; they never widen it. See
    ``_resolve_province_filter`` and ``AcceptanceAnalytics`` for how a
    coordinator/RM pick becomes a set of provinces and how contractor scopes
    directly on the work item, respectively.
    """
    province_ids = _resolve_province_filter(
        db, coordinator_id, regional_manager_id, province_id
    )
    data = AcceptanceAnalytics(
        db, user, province_ids=province_ids, contractor_id=contractor_id
    ).build()
    return AcceptanceOverview(
        kpis=(
            ContractorAcceptanceKpis if "in_acceptance" in data["kpis"] else AcceptanceKpis
        )(**data["kpis"]),
        analysis=AcceptanceAnalysis(**data["analysis"]),
        provinces=[ProvinceAcceptanceRow(**row) for row in data["provinces"]],
    )


# ---------------------------------------------------------------------------
# The sites behind a figure: what every quantity on the dashboard opens.
# ---------------------------------------------------------------------------
_XLSX_MEDIA_TYPE = (
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
)


def _site_rows(
    db: Session,
    user: User,
    metric: str,
    coordinator_id: int | None,
    regional_manager_id: int | None,
    contractor_id: int | None,
    province_id: int | None = None,
    authority: str | None = None,
) -> dict:
    """One figure's sites, through the same analytics the figure came from.

    An unknown metric is a 422, not an empty list: a list that silently
    answers a different question from the one asked is the failure this whole
    drill-through exists to prevent.
    """
    province_ids = _resolve_province_filter(
        db, coordinator_id, regional_manager_id, province_id
    )
    analytics = AcceptanceAnalytics(
        db, user, province_ids=province_ids, contractor_id=contractor_id
    )
    try:
        return analytics.site_rows(
            metric, authority.upper().strip() if authority else None
        )
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


@router.get("/sites", response_model=AcceptanceSiteList, dependencies=[DASHBOARD_READER])
def acceptance_sites(
    metric: str = Query(
        description=f"Which figure to open. One of: {', '.join(SITE_METRICS)}"
    ),
    limit: int = Query(100, ge=1, le=500, description="Rows per page, at most 500"),
    offset: int = Query(0, ge=0),
    coordinator_id: int | None = Query(default=None),
    regional_manager_id: int | None = Query(default=None),
    contractor_id: int | None = Query(default=None),
    province_id: int | None = Query(default=None),
    authority: str | None = Query(
        default=None, description="ICT|CRA: that authority's reading of the figure"
    ),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> AcceptanceSiteList:
    """The sites behind one quantity on the Acceptance dashboard.

    ``total`` is the figure that was clicked — village rows, counted before
    the page is cut, through the dashboard's own universe. The rows are the
    sites those villages sit on, so a reader can go straight from a number to
    the site ids it is about.

    Open to every signed-in role because the answer is already scoped to the
    caller: ``apply_work_item_scope`` inside the analytics decides which work
    items exist for them, and the three filters here can only narrow that.
    """
    data = _site_rows(
        db, user, metric, coordinator_id, regional_manager_id, contractor_id,
        province_id, authority,
    )
    page = data["rows"][offset : offset + limit]
    return AcceptanceSiteList(
        metric=data["metric"],
        label=data["label"],
        total=data["total"],
        site_count=data["site_count"],
        rows=[AcceptanceSiteRow(**row) for row in page],
    )


@router.get("/sites/export", dependencies=[DASHBOARD_READER, EXPORTER, recorded("Acceptance sites")])
def export_acceptance_sites(
    metric: str = Query(
        description=f"Which figure to open. One of: {', '.join(SITE_METRICS)}"
    ),
    coordinator_id: int | None = Query(default=None),
    regional_manager_id: int | None = Query(default=None),
    contractor_id: int | None = Query(default=None),
    province_id: int | None = Query(default=None),
    authority: str | None = Query(
        default=None, description="ICT|CRA: that authority's reading of the figure"
    ),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Response:
    """The same list as an Excel file: same figure, same scope, same rows.

    Built from the same call the screen makes, so the file cannot hold a site
    the panel would not have shown. It is not paginated — the panel shows a
    screenful and this is how a reader gets the rest.
    """
    data = _site_rows(
        db, user, metric, coordinator_id, regional_manager_id, contractor_id,
        province_id, authority,
    )
    content = acceptance_site_export.build_site_list_export(
        data["rows"], label=data["label"], total=data["total"]
    )
    return Response(
        content=content,
        media_type=_XLSX_MEDIA_TYPE,
        headers={
            "Content-Disposition": (
                'attachment; filename="'
                f'{acceptance_site_export.filename(metric, authority=authority)}"'
            )
        },
    )


# ---------------------------------------------------------------------------
# Acceptance plan: the PM's monthly target, and the trend it is measured
# against.
# ---------------------------------------------------------------------------
def _plan_names(db: Session, targets: list) -> dict[int, str]:
    ids = {t.set_by for t in targets if t.set_by is not None}
    if not ids:
        return {}
    from sqlalchemy import select as _select

    return dict(
        db.execute(_select(User.id, User.full_name).where(User.id.in_(ids))).all()
    )


def _plan_period(target, names: dict[int, str]) -> AcceptancePlanPeriod:
    return AcceptancePlanPeriod(
        shamsi_year=target.shamsi_year,
        shamsi_month=target.shamsi_month,
        label=jalali.month_name(target.shamsi_month),
        target_count=target.target_count,
        set_by=names.get(target.set_by),
        set_at=target.set_at,
        note=target.note,
    )


@router.get("/plan", response_model=AcceptancePlanResponse, dependencies=[DASHBOARD_READER])
def acceptance_plan_view(
    months: int = Query(12, ge=1, le=acceptance_plan.MAX_HISTORY_MONTHS),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> AcceptancePlanResponse:
    """MTN's internal acceptance target: this month's, last month's, history.

    A monthly amount (villages to be fully accepted in that month). Staff
    only: this is MTN's own number, and a contractor sees only its own data --
    its plan line on the dashboard is its own approved PIP (``/trends``).
    Only a PM may change it (see ``PUT /plan``).
    """
    if user.role.name == CONTRACTOR:
        raise HTTPException(403, "The internal target is not available to contractors")
    year, month = jalali.current_shamsi_period()
    current = acceptance_plan.get_current_target(db, year, month)

    # The period to look "previous" up against is the current target's own
    # period when one is set, or the running month otherwise -- so a
    # programme with no target yet still gets a sensible (empty) previous
    # rather than one computed off an arbitrary period.
    base_year, base_month = (
        (current.shamsi_year, current.shamsi_month) if current is not None
        else (year, month)
    )
    prev_year, prev_month = jalali.previous_period(base_year, base_month)
    previous = acceptance_plan.get_current_target(db, prev_year, prev_month)

    history = acceptance_plan.recent_targets(
        db, upto_year=year, upto_month=month, months=months
    )
    names = _plan_names(db, [t for t in (current, previous) if t] + history)

    return AcceptancePlanResponse(
        current=_plan_period(current, names) if current is not None else None,
        previous=_plan_period(previous, names) if previous is not None else None,
        history=[_plan_period(t, names) for t in history],
    )


@router.put("/plan", response_model=AcceptancePlanPeriod)
def set_acceptance_plan(
    payload: AcceptancePlanUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_pm),
) -> AcceptancePlanPeriod:
    """Set MTN's internal acceptance target (a monthly amount) for one month.

    PM only. Always appends a new version -- see
    ``services/acceptance_plan.set_target`` and the module docstring on
    ``models/acceptance_plan.py`` for why there is no in-place edit.
    """
    before = acceptance_plan.get_current_target(
        db, payload.shamsi_year, payload.shamsi_month
    )
    before_snapshot = (
        {"target_count": before.target_count, "version": before.version}
        if before is not None else None
    )
    try:
        target = acceptance_plan.set_target(
            db,
            year=payload.shamsi_year,
            month=payload.shamsi_month,
            target_count=payload.target_count,
            user=user,
            note=payload.note,
        )
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None

    record_audit(
        db, user_id=user.id, action=audit_actions.CREATED,
        module="Acceptance",
        entity_type="AcceptanceMonthlyTarget", entity_id=target.id,
        old_value=before_snapshot,
        new_value={
            "shamsi_year": target.shamsi_year,
            "shamsi_month": target.shamsi_month,
            "target_count": target.target_count,
            "version": target.version,
        },
        reason=target.note,
    )
    db.commit()
    db.refresh(target)
    names = _plan_names(db, [target])
    return _plan_period(target, names)


@router.get("/trends", response_model=AcceptanceTrendsResponse, deprecated=True, dependencies=[DASHBOARD_READER])
def acceptance_trends(
    coordinator_id: int | None = Query(default=None),
    regional_manager_id: int | None = Query(default=None),
    contractor_id: int | None = Query(default=None),
    months: int = Query(9, ge=1, le=acceptance_plan.MAX_HISTORY_MONTHS),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> AcceptanceTrendsResponse:
    """Monthly pace of ICT/CRA/full acceptance, for this user's scope.

    Same scope resolution as ``/overview``, and the same read permission.

    **Deprecated**: the Acceptance Dashboard reads ``/progress`` instead.
    Kept for any external reader; nothing in this codebase calls it.
    """
    province_ids = _resolve_province_filter(db, coordinator_id, regional_manager_id)
    months_data = acceptance_plan.monthly_approval_trend(
        db, user, province_ids=province_ids, contractor_id=contractor_id, months=months
    )
    return AcceptanceTrendsResponse(
        months=[AcceptanceTrendMonth(**m) for m in months_data]
    )


def _chosen_provinces(
    province_id: int | None = Query(default=None),
    cra_region: str | None = Query(default=None, description="All provinces of one CRA region; not with province_id"),
    db: Session = Depends(get_db),
) -> set[int] | None:
    """The page's place: one province, one CRA region, or None for all."""
    return cra_regions.chosen_provinces(db, province_id, cra_region)


@router.get("/progress", response_model=AcceptanceProgress, dependencies=[DASHBOARD_READER])
def acceptance_progress_view(
    months: int = Query(
        acceptance_progress.DEFAULT_MONTHS, ge=1, le=acceptance_progress.MAX_MONTHS
    ),
    year: int | None = Query(default=None, ge=1300, le=1500),
    province_ids: set[int] | None = Depends(_chosen_provinces),
    contractor_id: int | None = Query(default=None),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> AcceptanceProgress:
    """Approvals against the Internal PIP and the Contractor PIP, per month,
    for the village, ICT and CRA streams at once.

    Open to every signed-in role, like ``/overview``: the villages are the
    caller's own scope, a contractor's ``contractor_id`` is always its own
    company, and the Internal PIP is withheld (``null``) wherever the caller
    may not see it. With ``year``, that Shamsi year's twelve months, months
    after the running one carrying plans only (``is_future``). See
    ``services/acceptance_progress.py``.
    """
    return AcceptanceProgress(
        **acceptance_progress.progress(
            db,
            user,
            months=months,
            year=year,
            province_ids=province_ids,
            contractor_id=contractor_id,
        )
    )


@router.get("/progress/export", dependencies=[DASHBOARD_READER, EXPORTER, recorded("Acceptance progress")])
def export_acceptance_progress(
    months: int = Query(
        acceptance_progress.DEFAULT_MONTHS, ge=1, le=acceptance_progress.MAX_MONTHS
    ),
    province_ids: set[int] | None = Depends(_chosen_provinces),
    contractor_id: int | None = Query(default=None),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Response:
    """The same payload as ``/progress``, as a workbook: one sheet per stream."""
    data = acceptance_progress.progress(
        db, user, months=months, province_ids=province_ids, contractor_id=contractor_id
    )
    return Response(
        content=acceptance_progress_export.build_progress_export(data),
        media_type=_XLSX_MEDIA_TYPE,
        headers={
            "Content-Disposition": (
                f'attachment; filename="{acceptance_progress_export.filename()}"'
            )
        },
    )


# ---------------------------------------------------------------------------
# Submission workflow
# ---------------------------------------------------------------------------
from datetime import datetime, timedelta, timezone  # noqa: E402

# HTTPException, Query and Response are already imported at the top of the
# module, which the drill-through endpoints above need; only the
# submission workflow's own names are added here.
from fastapi import File, Form, UploadFile  # noqa: E402
from sqlalchemy import and_, exists, func, or_, select  # noqa: E402
from sqlalchemy.orm import selectinload  # noqa: E402

from app.core.deps import CONTRACTOR, COORDINATOR  # noqa: E402
from app.core.jalali import format_shamsi, parse_shamsi  # noqa: E402
from app.models.acceptance_workflow import (  # noqa: E402
    AUTHORITIES,
    REVIEW_PENDING,
    REVIEW_RETURNED,
    REVIEW_VALIDATED,
    SOURCE_CONTRACTOR,
    SOURCE_COORDINATOR,
    AcceptanceEvidence,
    AcceptanceSubmission,
)
from app.models.reference import User as UserModel  # noqa: E402
from app.models.acceptance import Acceptance  # noqa: E402
from app.models.workitem import Site, Village, WorkItem  # noqa: E402
from app.schemas import (  # noqa: E402
    AcceptanceBucketCounts,
    AcceptanceReviewRequest,
    AcceptanceSubmissionCreate,
    AcceptanceSubmissionOut,
    AcceptanceSubmissionUpdate,
    AcceptanceUploadLimits,
    AcceptanceVillageDetail,
    AcceptanceVillageList,
    AcceptanceVillageRow,
    BulkSubmissionCreate,
    BulkSubmissionResult,
    BulkSubmissionRow,
    EvidenceOut,
    TechnologyClaimOut,
)
from app.services import acceptance_workflow as flow  # noqa: E402
from app.services.acceptance_cases.scope import fileable_villages, may_file_village  # noqa: E402
from app.services import evidence_store  # noqa: E402
from app.api import my_work  # noqa: E402
from app.services import acceptance_rounds  # noqa: E402
from app.services.audit import notify_roles, record_audit  # noqa: E402

# Who may put a claim in, and who may turn it into a fact. Admin is absent from
# both on purpose — it is a systems role, and the separation of duties that
# keeps it out of health-check and drive-test decisions applies here too.
_SUBMIT_ROLES = (CONTRACTOR, COORDINATOR, PM)
_REVIEW_ROLES = (COORDINATOR, PM)


def _village_query(user: UserModel, db: Session):
    """Villages this user may see, with everything the rows need loaded."""
    return flow.visible_villages(user, db).options(
        selectinload(Village.acceptances),
        selectinload(Village.work_item).selectinload(WorkItem.site).selectinload(
            Site.province
        ),
        selectinload(Village.work_item).selectinload(WorkItem.villages).selectinload(
            Village.acceptances
        ),
    )


def _load_village(db: Session, user: UserModel, village_id: int) -> Village:
    village = db.execute(
        _village_query(user, db).where(Village.id == village_id)
    ).scalar_one_or_none()
    if village is None:
        # Deliberately the same answer whether the village does not exist or is
        # simply outside this user's scope: a contractor must not be able to
        # discover which site codes belong to someone else by probing ids.
        raise HTTPException(404, "Village not found")
    return village


def _require_filing_access(db: Session, user: UserModel, village_id: int) -> None:
    """Filing follows the case basket (UEP-34); the same 404 as an unseen village."""
    if not may_file_village(db, user, village_id):
        raise HTTPException(404, "Village not found")


def _submission_states(db: Session, village_ids: list[int]) -> dict:
    """Per village, which authorities are awaiting review or were returned."""
    if not village_ids:
        return {}
    rows = db.execute(
        select(
            AcceptanceSubmission.village_id,
            AcceptanceSubmission.authority,
            AcceptanceSubmission.review_status,
        ).where(
            AcceptanceSubmission.village_id.in_(village_ids),
            AcceptanceSubmission.review_status.in_([REVIEW_PENDING, REVIEW_RETURNED]),
        )
    ).all()
    states: dict = {}
    for village_id, authority, status in rows:
        bucket = states.setdefault(village_id, {"pending": set(), "returned": set()})
        if status == REVIEW_PENDING:
            bucket["pending"].add(authority)
        else:
            bucket["returned"].add(authority)
    return states


def _row_bucket(village: Village) -> str:
    """Which queue bucket this village falls in.

    The Python twin of :func:`_bucket_clause`. The rule itself lives in
    ``acceptance_workflow.queue_bucket`` because the Acceptance dashboard
    counts the same four groups; the two implementations here are asserted to
    agree in tests/test_my_work_endpoint.py.
    """
    return flow.queue_bucket(village.ict_status, village.cra_status)


def _row(village: Village, states: dict, activity: dict | None = None) -> AcceptanceVillageRow:
    work_item = village.work_item
    site = work_item.site if work_item else None
    state = states.get(village.id, {})
    pending = sorted(state.get("pending", ()))

    # An authority can be submitted when nothing is awaiting review for it and
    # it is not already approved. A returned submission does not block: the
    # contractor is expected to send a corrected round.
    can_submit = [
        authority
        for authority in ("ICT", "CRA")
        if authority not in pending
        and flow.authority_verdict(village, authority) != flow.APPROVED
        and work_item is not None
        and work_item.dt_status == flow.DT_DONE
    ]

    return AcceptanceVillageRow(
        village_id=village.id,
        village_code=village.village_code,
        village_name=village.village_name,
        site_code=site.site_code if site else None,
        work_item_id=village.work_item_id,
        province_name=site.province.name if site and site.province else None,
        requested_technologies=flow.requested_technologies(village),
        ict_verdict=flow.authority_verdict(village, "ICT"),
        cra_verdict=flow.authority_verdict(village, "CRA"),
        verdict=flow.village_verdict(village),
        # The cached queue statuses — what the workspace renders on the ICT and
        # CRA cards, and what the buckets above were computed from.
        ict_status=village.ict_status,
        cra_status=village.cra_status,
        village_status=flow.village_status(village.ict_status, village.cra_status),
        bucket=_row_bucket(village),
        site_status=flow.site_status(work_item) if work_item else flow.SITE_OPEN,
        waiting_days=flow.days_since((activity or {}).get(village.id)),
        pending_authorities=pending,
        returned_authorities=sorted(state.get("returned", ())),
        can_submit=can_submit,
    )


def _names(db: Session, user_ids: set[int]) -> dict:
    ids = {i for i in user_ids if i}
    if not ids:
        return {}
    return dict(
        db.execute(
            select(UserModel.id, UserModel.full_name).where(UserModel.id.in_(ids))
        ).all()
    )


def _submission_out(
    submission: AcceptanceSubmission, names: dict, village: Village | None = None
) -> AcceptanceSubmissionOut:
    village = village or submission.village
    work_item = village.work_item if village else None
    site = work_item.site if work_item else None
    return AcceptanceSubmissionOut(
        id=submission.id,
        village_id=submission.village_id,
        authority=submission.authority,
        round_no=submission.round_no,
        letter_number=submission.letter_number,
        letter_date=submission.letter_date,
        letter_date_shamsi=format_shamsi(submission.letter_date),
        source=submission.source,
        review_status=submission.review_status,
        submitted_by_name=names.get(submission.submitted_by),
        submitted_at=submission.submitted_at,
        reviewed_by_name=names.get(submission.reviewed_by),
        reviewed_at=submission.reviewed_at,
        review_comment=submission.review_comment,
        technologies=[
            TechnologyClaimOut.model_validate(t) for t in submission.technologies
        ],
        evidence=[EvidenceOut.model_validate(e) for e in submission.evidence],
        village_name=village.village_name if village else None,
        village_code=village.village_code if village else None,
        site_code=site.site_code if site else None,
        province_name=site.province.name if site and site.province else None,
    )


def _claims(technologies) -> list[dict]:
    return [t.model_dump() for t in technologies]


def _letter_date(raw: str | None):
    try:
        return parse_shamsi(raw)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None


_REVIEW_AUDIT_ACTION = {
    acceptance_rounds.RESULT_APPROVED: audit_actions.APPROVED,
    acceptance_rounds.RESULT_REJECTED: audit_actions.REJECTED,
    acceptance_rounds.RESULT_RETURNED: audit_actions.RETURNED,
}


def _retiring(response: Response) -> None:
    """Mark a response from an endpoint My Work's redesign retires.

    Kept for one release so a stale browser tab keeps working; nothing in
    this codebase calls them any more (docs/design/my-work-api.md §8).
    """
    response.headers["Deprecation"] = "true"


@router.get("/limits", response_model=AcceptanceUploadLimits)
def upload_limits(user: User = Depends(get_current_user)) -> AcceptanceUploadLimits:
    """What the evidence upload box should tell the user it accepts."""
    from app.core.config import get_settings

    return AcceptanceUploadLimits(
        accepted_extensions=evidence_store.ACCEPTED_EXTENSIONS,
        max_file_mb=get_settings().max_upload_mb,
        max_files_per_submission=evidence_store.MAX_FILES_PER_SUBMISSION,
    )


# ---------------------------------------------------------------------------
# The queue: buckets, sorting and counting, all in SQL
#
# These read villages.ict_status / cra_status — the write-through cache that
# services/acceptance_workflow.py maintains in the same transaction as every
# state change. The row bodies below still report the derived verdicts, which
# remain the source of truth; the cache exists so that grouping, filtering,
# sorting and counting four hundred villages do not require loading four
# hundred acceptance graphs first.
# ---------------------------------------------------------------------------
BUCKET_NEEDS_ATTENTION = flow.BUCKET_NEEDS_ATTENTION
BUCKET_READY = flow.BUCKET_READY
BUCKET_AWAITING_REVIEW = flow.BUCKET_AWAITING_REVIEW
BUCKET_CLOSED = flow.BUCKET_CLOSED
BUCKET_RECENTLY_VALIDATED = "recently_validated"

# The four that partition the list. Order matters: a village is placed in the
# first one it matches, so a village whose ICT was returned while CRA is
# awaiting review is the contractor's move, not the reviewer's.
_PARTITION = flow.QUEUE_BUCKETS
BUCKETS = _PARTITION + (BUCKET_RECENTLY_VALIDATED,)

# How recent "recently validated" is, for the reviewer's third bucket.
_RECENT_DAYS = 30

SORTS = ("oldest_first", "newest_first", "village_name", "site_code")

_NEEDS_ATTENTION = flow.NEEDS_ATTENTION_STATUSES


def _last_activity_column():
    """A correlated scalar of when each village's acceptance last moved.

    The queue is ordered by how long something has been sitting, so this has
    to be available to ORDER BY rather than computed after the page is cut.
    """
    return (
        select(
            func.max(
                func.coalesce(
                    AcceptanceSubmission.reviewed_at,
                    AcceptanceSubmission.submitted_at,
                )
            )
        )
        .where(AcceptanceSubmission.village_id == Village.id)
        .correlate(Village)
        .scalar_subquery()
    )


def _bucket_clause(bucket: str):
    """The SQL predicate for one bucket, exclusive of the buckets above it."""
    closed = and_(
        Village.ict_status == flow.STATUS_APPROVED,
        Village.cra_status == flow.STATUS_APPROVED,
    )
    attention = or_(
        Village.ict_status.in_(_NEEDS_ATTENTION),
        Village.cra_status.in_(_NEEDS_ATTENTION),
    )
    awaiting = or_(
        Village.ict_status == flow.STATUS_PENDING,
        Village.cra_status == flow.STATUS_PENDING,
    )

    if bucket == BUCKET_CLOSED:
        return closed
    if bucket == BUCKET_NEEDS_ATTENTION:
        return and_(~closed, attention)
    if bucket == BUCKET_AWAITING_REVIEW:
        return and_(~closed, ~attention, awaiting)
    if bucket == BUCKET_READY:
        # Whatever is left: drive test done, nothing awaiting review, nothing
        # sent back, and not yet closed. A letter can be filed today.
        return and_(~closed, ~attention, ~awaiting)
    if bucket == BUCKET_RECENTLY_VALIDATED:
        # Not part of the partition — a reviewer's "what did I just decide"
        # list, which necessarily overlaps closed and needs_attention.
        cutoff = datetime.now(timezone.utc) - timedelta(days=_RECENT_DAYS)
        return Village.id.in_(
            select(AcceptanceSubmission.village_id).where(
                AcceptanceSubmission.review_status == REVIEW_VALIDATED,
                AcceptanceSubmission.reviewed_at >= cutoff,
            )
        )
    raise HTTPException(400, f"bucket must be one of {', '.join(BUCKETS)}")


def _authority_status_clause(authority: str | None, status: str | None):
    """`this authority has that status` — one Acceptance dashboard figure.

    Both halves are required: a status with no authority would have to mean
    "either authority", which double counts a village that holds the status on
    both sides, and that is exactly the arithmetic the dashboard exists to
    stop people doing by hand.
    """
    if authority is None or status is None:
        raise HTTPException(400, "authority and status must be given together")
    authority = authority.upper().strip()
    if authority not in AUTHORITIES:
        raise HTTPException(400, f"authority must be {' or '.join(AUTHORITIES)}")
    status = status.strip().title() if status.strip().lower() != "notfiled" else "NotFiled"
    if status not in flow.AUTHORITY_STATUSES:
        raise HTTPException(
            400, f"status must be one of {', '.join(flow.AUTHORITY_STATUSES)}"
        )
    column = Village.ict_status if authority == "ICT" else Village.cra_status
    return column == status


VERDICTS = (flow.APPROVED, flow.REJECTED, flow.PENDING, "NotApproved")


def _verdict_clause(authority: str, verdict: str):
    """`this authority's verdict on the village is that` — as SQL.

    A *verdict* is not a queue *status*, and the Acceptance dashboard counts
    verdicts. The difference is what is in flight: a village ICT refused and
    the contractor has already re-filed has verdict Rejected and status
    Pending, because the queue answers "whose move is it" and the dashboard
    answers "where does this stand". Linking the dashboard's Rejected figure
    to ``status=Rejected`` therefore opened a list that was missing exactly
    the villages someone had already acted on — a number that could not be
    examined, which is the one thing this page promises.

    Expressed against the same two facts ``acceptance_workflow`` derives from:

    * Approved — the cached status, which is Approved for one reason only,
      that every requested technology is approved;
    * Rejected — any requested technology refused, which is the rule
      ``authority_verdict`` applies and the reason one refusal refuses the
      village;
    * Pending — neither of the above; nobody has finished deciding.

    ``NotApproved`` is Rejected or Pending together — the "not the other one"
    half of the ICT-versus-CRA cross tabs.
    """
    authority = authority.upper().strip()
    if authority not in AUTHORITIES:
        raise HTTPException(400, f"authority must be {' or '.join(AUTHORITIES)}")
    verdict = verdict.strip()
    verdict = "NotApproved" if verdict.lower() == "notapproved" else verdict.title()
    if verdict not in VERDICTS:
        raise HTTPException(400, f"verdict must be one of {', '.join(VERDICTS)}")

    status_column = Village.ict_status if authority == "ICT" else Village.cra_status
    tech_column = (
        Acceptance.ict_status if authority == "ICT" else Acceptance.cra_status
    )
    approved = status_column == flow.STATUS_APPROVED
    # A technology is only "requested" if the work item asked for it; an
    # acceptance row for anything else is not the village's verdict. The names
    # are 2G/3G/4G, none a substring of another, so containment is exact.
    refused = exists().where(
        and_(
            Acceptance.village_id == Village.id,
            tech_column == flow.REJECTED,
            WorkItem.requested_technology.icontains(Acceptance.technology),
        )
    )
    if verdict == flow.APPROVED:
        return approved
    if verdict == flow.REJECTED:
        return refused
    if verdict == "NotApproved":
        return ~approved
    return and_(~approved, ~refused)


def _queue_query(
    user: UserModel,
    db: Session,
    *,
    province_id: int | None = None,
    site_id: int | None = None,
    search: str | None = None,
    awaiting: str | None = None,
    authority: str | None = None,
    status: str | None = None,
    ict_verdict: str | None = None,
    cra_verdict: str | None = None,
):
    """Villages this user may see that acceptance applies to, before bucketing.

    Acceptance is the approval of finished drive-test work, so only DT-Done
    sites appear here at all.

    ``awaiting`` narrows to one authority's outstanding reviews — what the
    Action Center's "Awaiting ICT" and "Awaiting CRA" counters link into, so
    that clicking a number lands on exactly the villages it counted rather
    than on a queue the reader has to re-filter by hand.

    ``authority`` + ``status`` is the general form of the same idea, and is
    what every figure on the Acceptance dashboard's authority cards links to:
    authority=ICT&status=Rejected is the 103 the ICT card shows. Passing
    ``authority`` alone is not a filter — an authority is not a subset of
    villages — so it is refused rather than silently ignored.

    ``ict_verdict`` / ``cra_verdict`` filter on the *verdict* instead, which
    is what the Acceptance dashboard counts. See :func:`_verdict_clause` for
    why the two vocabularies are not interchangeable.
    """
    stmt = (
        _village_query(user, db)
        .join(WorkItem, Village.work_item_id == WorkItem.id)
        .join(Site, WorkItem.site_id == Site.id)
        .where(WorkItem.dt_status == flow.DT_DONE)
    )
    if province_id is not None:
        stmt = stmt.where(Site.province_id == province_id)
    if site_id is not None:
        stmt = stmt.where(Site.id == site_id)
    # `awaiting=ICT` is the older, narrower spelling of
    # `authority=ICT&status=Pending`. Kept because the Action Center counters
    # are already built on it.
    if awaiting is not None:
        authority, status = awaiting, flow.STATUS_PENDING
    if authority is not None or status is not None:
        stmt = stmt.where(_authority_status_clause(authority, status))
    # The dashboard's own vocabulary. Independent of each other, so
    # ict_verdict=Approved&cra_verdict=NotApproved is the cross tab "approved
    # by one authority, not the other" without a second endpoint.
    if ict_verdict is not None:
        stmt = stmt.where(_verdict_clause("ICT", ict_verdict))
    if cra_verdict is not None:
        stmt = stmt.where(_verdict_clause("CRA", cra_verdict))
    if search:
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                Village.village_name.ilike(pattern),
                Village.village_code.ilike(pattern),
                Site.site_code.ilike(pattern),
            )
        )
    return stmt


def _ordering(sort: str | None, bucket: str | None):
    """The ORDER BY for one sort choice.

    Needs-attention defaults to oldest first: the village that has been sitting
    longest is the one costing the programme money, and it is the one a queue
    ordered by anything else buries.
    """
    if sort is None:
        sort = "oldest_first" if bucket == BUCKET_NEEDS_ATTENTION else "newest_first"
    if sort not in SORTS:
        raise HTTPException(400, f"sort must be one of {', '.join(SORTS)}")

    if sort == "village_name":
        return (Village.village_name.asc(), Village.id.asc())
    if sort == "site_code":
        return (Site.site_code.asc(), Village.village_name.asc(), Village.id.asc())

    activity = _last_activity_column()
    if sort == "oldest_first":
        # A village nothing has ever happened to is not the oldest thing
        # waiting — it is simply unstarted, so it sorts after the ageing ones.
        return (activity.asc().nulls_last(), Village.id.asc())
    return (activity.desc().nulls_last(), Village.id.desc())


@router.get("/villages/bucket-counts", response_model=AcceptanceBucketCounts, deprecated=True, dependencies=[Depends(_retiring)])
def bucket_counts(
    province_id: int | None = None,
    site_id: int | None = None,
    search: str | None = None,
    awaiting: str | None = Query(None, description="ICT|CRA"),
    authority: str | None = Query(None, description="ICT|CRA, with status"),
    status: str | None = Query(None, description="Approved|Rejected|Pending|Returned|NotFiled"),
    ict_verdict: str | None = Query(None, description="Approved|Rejected|Pending|NotApproved"),
    cra_verdict: str | None = Query(None, description="Approved|Rejected|Pending|NotApproved"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> AcceptanceBucketCounts:
    """How much work sits in each bucket, in one round trip.

    This is what the filter chips and the page header are counted from. The
    four buckets partition the list, so they sum to the total.
    """
    base = _queue_query(
        user, db, province_id=province_id, site_id=site_id, search=search,
        awaiting=awaiting, authority=authority, status=status,
        ict_verdict=ict_verdict, cra_verdict=cra_verdict,
    ).with_only_columns(Village.id)

    counts = {
        bucket: db.execute(
            select(func.count()).select_from(
                base.where(_bucket_clause(bucket)).subquery()
            )
        ).scalar_one()
        for bucket in _PARTITION
    }
    return AcceptanceBucketCounts(
        needs_attention=counts[BUCKET_NEEDS_ATTENTION],
        ready=counts[BUCKET_READY],
        awaiting_review=counts[BUCKET_AWAITING_REVIEW],
        closed=counts[BUCKET_CLOSED],
        total=sum(counts.values()),
    )


@router.get("/villages", response_model=AcceptanceVillageList, deprecated=True, dependencies=[Depends(_retiring)])
def list_villages(
    bucket: str | None = Query(
        None, description="needs_attention|ready|awaiting_review|closed|recently_validated"
    ),
    sort: str | None = Query(
        None, description="oldest_first|newest_first|village_name|site_code"
    ),
    province_id: int | None = None,
    site_id: int | None = None,
    search: str | None = None,
    awaiting: str | None = Query(None, description="ICT|CRA"),
    authority: str | None = Query(None, description="ICT|CRA, with status"),
    status: str | None = Query(None, description="Approved|Rejected|Pending|Returned|NotFiled"),
    ict_verdict: str | None = Query(None, description="Approved|Rejected|Pending|NotApproved"),
    cra_verdict: str | None = Query(None, description="Approved|Rejected|Pending|NotApproved"),
    limit: int = Query(50, le=500),
    offset: int = 0,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> AcceptanceVillageList:
    """The village-by-village acceptance list, scoped to this user."""
    stmt = _queue_query(
        user, db, province_id=province_id, site_id=site_id, search=search,
        awaiting=awaiting, authority=authority, status=status,
        ict_verdict=ict_verdict, cra_verdict=cra_verdict,
    )

    if bucket:
        stmt = stmt.where(_bucket_clause(bucket))

    total = db.execute(
        select(func.count()).select_from(
            stmt.with_only_columns(Village.id).order_by(None).subquery()
        )
    ).scalar_one()

    villages = (
        db.execute(stmt.order_by(*_ordering(sort, bucket)).offset(offset).limit(limit))
        .unique()
        .scalars()
        .all()
    )
    village_ids = [v.id for v in villages]
    states = _submission_states(db, village_ids)
    activity = flow.last_activity(db, village_ids)
    return AcceptanceVillageList(
        total=total, rows=[_row(v, states, activity) for v in villages]
    )


@router.get("/villages/{village_id}", response_model=AcceptanceVillageDetail)
def village_detail(
    village_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(my_work.require_worker),
) -> AcceptanceVillageDetail:
    """One village: its CPM facts and both sides with every round ever filed.

    The full history, both authorities, every round — this is what makes an
    argument about a rejection settleable. ``village`` / ``dt_status`` /
    ``submissions`` are the old workspace's shape, kept for one release.
    """
    village = _load_village(db, user, village_id)
    submissions = db.execute(
        select(AcceptanceSubmission)
        .where(AcceptanceSubmission.village_id == village_id)
        .order_by(
            AcceptanceSubmission.authority,
            AcceptanceSubmission.round_no.desc(),
            AcceptanceSubmission.id.desc(),
        )
    ).unique().scalars().all()

    names = _names(
        db,
        {s.submitted_by for s in submissions} | {s.reviewed_by for s in submissions},
    )
    states = _submission_states(db, [village_id])
    return AcceptanceVillageDetail(
        **my_work.village_fields(db, user, village),
        village=_row(village, states, flow.last_activity(db, [village_id])),
        dt_status=village.work_item.dt_status if village.work_item else None,
        submissions=[_submission_out(s, names, village) for s in submissions],
    )


@router.post("/villages/{village_id}/submissions", response_model=AcceptanceSubmissionOut, status_code=201, deprecated=True, dependencies=[Depends(_retiring)])
def create_submission(
    village_id: int,
    payload: AcceptanceSubmissionCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_any(tuple(RESULTS_TAB.values()), "edit")),
) -> AcceptanceSubmissionOut:
    """Record a claimed ICT or CRA verdict for one village."""
    _check_tab(user, RESULTS_TAB, payload.authority)
    village = _load_village(db, user, village_id)
    _require_filing_access(db, user, village_id)
    source = (
        SOURCE_CONTRACTOR if user.role.name == CONTRACTOR else SOURCE_COORDINATOR
    )
    try:
        submission = flow.submit(
            db,
            village=village,
            authority=payload.authority,
            letter_number=payload.letter_number,
            letter_date=_letter_date(payload.letter_date_shamsi),
            claims=_claims(payload.technologies),
            user=user,
            source=source,
        )
    except flow.WorkflowError as exc:
        raise HTTPException(400, str(exc)) from None

    db.flush()
    record_audit(
        db, user_id=user.id, action=audit_actions.SUBMITTED,
        module="Acceptance",
        entity_type="AcceptanceSubmission", entity_id=submission.id,
        new_value={
            "village_id": village_id,
            "authority": submission.authority,
            "round_no": submission.round_no,
            "letter_number": submission.letter_number,
            "claims": {t.technology: t.claimed_status for t in submission.technologies},
        },
    )
    notify_roles(
        db, role_names=list(_REVIEW_ROLES), type="AcceptanceSubmitted",
        message=(
            f"{submission.authority} acceptance submitted for village "
            f"{village.village_name or village.village_code}"
        ),
        entity_type="AcceptanceSubmission", entity_id=submission.id,
    )
    db.commit()
    db.refresh(submission)
    return _submission_out(submission, _names(db, {user.id}), village)


@router.post("/submissions/bulk", response_model=BulkSubmissionResult, status_code=201, deprecated=True, dependencies=[Depends(_retiring)])
def create_bulk_submissions(
    payload: str = Form(
        ..., description="A JSON BulkSubmissionCreate, sent alongside the scan"
    ),
    file: UploadFile | None = File(None),
    db: Session = Depends(get_db),
    user: User = Depends(require_any(tuple(RESULTS_TAB.values()), "edit")),
) -> BulkSubmissionResult:
    """File one letter against many villages at once.

    One ICT letter routinely covers a hundred villages. Filing them one at a
    time is the same form a hundred times, and the hundredth is where the typo
    goes in.

    It is deliberately all-or-nothing. Every village is checked against the
    same rules the single-village endpoint applies — its site's drive test must
    be done, its requested technologies must match the claim, nothing may
    already be awaiting review — and if any one of them fails, the whole batch
    rolls back and the response names every village that failed and why. A
    partly-filed batch would leave the submitter with no way to tell which
    villages went in.

    The scan is uploaded once. Evidence is content-addressed, so the hundredth
    village on the same letter costs one row and no bytes.
    """
    try:
        request = BulkSubmissionCreate.model_validate_json(payload)
    except ValueError as exc:
        raise HTTPException(400, f"Invalid request: {exc}") from None
    _check_tab(user, RESULTS_TAB, request.authority)

    # Order preserved, duplicates dropped: filing the same village twice under
    # one letter is a mis-click, not an instruction.
    village_ids = list(dict.fromkeys(request.village_ids))

    villages = {
        v.id: v
        for v in db.execute(
            _village_query(user, db).where(
                Village.id.in_(village_ids),
                Village.id.in_(fileable_villages(user, db).with_only_columns(Village.id)),
            )
        ).unique().scalars().all()
    }

    source = SOURCE_CONTRACTOR if user.role.name == CONTRACTOR else SOURCE_COORDINATOR
    letter_date = _letter_date(request.letter_date_shamsi)
    claims = _claims(request.technologies)

    created: list = []
    failures: list[dict] = []
    for village_id in village_ids:
        village = villages.get(village_id)
        if village is None:
            # Same answer as the single-village endpoint gives, for the same
            # reason: a contractor must not learn which villages are someone
            # else's by putting ids into a batch.
            failures.append({"village_id": village_id, "reason": "Village not found"})
            continue
        try:
            submission = flow.submit(
                db,
                village=village,
                authority=request.authority,
                letter_number=request.letter_number,
                letter_date=letter_date,
                claims=claims,
                user=user,
                source=source,
            )
        except flow.WorkflowError as exc:
            failures.append(
                {
                    "village_id": village_id,
                    "village_name": village.village_name or village.village_code,
                    "reason": str(exc),
                }
            )
            continue
        created.append((village, submission))

    if failures:
        db.rollback()
        raise HTTPException(
            400,
            {
                "message": (
                    f"{len(failures)} of {len(village_ids)} villages could not be "
                    "submitted, so none were"
                ),
                "failures": failures,
            },
        )

    db.flush()

    # Stored only once every village has passed, so a refused batch cannot
    # leave an orphan blob behind.
    stored = None
    if file is not None:
        try:
            stored = evidence_store.store(
                db, file.filename or "", evidence_store.read_capped(file.file)
            )
        except evidence_store.EvidenceError as exc:
            raise HTTPException(400, str(exc)) from None

    if stored is not None:
        now = datetime.now(timezone.utc)
        for _village, submission in created:
            db.add(
                AcceptanceEvidence(
                    submission_id=submission.id,
                    sha256=stored["sha256"],
                    stored_path=stored["stored_path"],
                    original_filename=(file.filename or "")[:255],
                    content_type=file.content_type,
                    size_bytes=stored["size_bytes"],
                    uploaded_by=user.id,
                    uploaded_at=now,
                )
            )

    record_audit(
        db, user_id=user.id, action=audit_actions.SUBMITTED,
        module="Acceptance",
        entity_type="AcceptanceSubmission", entity_id=None,
        new_value={
            "authority": request.authority,
            "letter_number": request.letter_number,
            "village_ids": [v.id for v, _s in created],
            "submission_ids": [s.id for _v, s in created],
            "claims": {c["technology"]: c["claimed_status"] for c in claims},
        },
        reason="Bulk acceptance submission",
    )
    # One notification, not one per village. A reviewer told a hundred times
    # that a letter arrived learns nothing after the first.
    notify_roles(
        db, role_names=list(_REVIEW_ROLES), type="AcceptanceBulkSubmitted",
        message=(
            f"{request.authority} letter {request.letter_number} submitted for "
            f"{len(created)} villages"
        ),
        entity_type="AcceptanceSubmission",
        entity_id=created[0][1].id if created else None,
    )
    db.commit()

    return BulkSubmissionResult(
        created=[
            BulkSubmissionRow(village_id=village.id, submission_id=submission.id)
            for village, submission in created
        ],
        letter_number=request.letter_number,
        count=len(created),
    )


def _check_tab(user: UserModel, tabs: dict, authority: str) -> None:
    """403 unless the authority's own tab is at Change. An authority that is
    neither ICT nor CRA is left for the workflow to refuse."""
    tab = tabs.get((authority or "").upper().strip())
    if tab is not None:
        check(user, tab, "edit")


def _editable(db: Session, user: UserModel, submission_id: int) -> AcceptanceSubmission:
    """Load a submission the caller is allowed to change, or refuse."""
    submission = db.get(AcceptanceSubmission, submission_id)
    if submission is None or not may_file_village(db, user, submission.village_id):
        raise HTTPException(404, "Submission not found")
    # The submitter fixes their own mistakes; staff may correct anyone's.
    if submission.submitted_by != user.id and user.role.name not in _REVIEW_ROLES:
        raise HTTPException(403, "You can only change your own submissions")
    check(user, RESULTS_TAB[submission.authority], "edit")
    return submission


@router.put("/submissions/{submission_id}", response_model=AcceptanceSubmissionOut, deprecated=True, dependencies=[Depends(_retiring)])
def update_submission(
    submission_id: int,
    payload: AcceptanceSubmissionUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_any(tuple(RESULTS_TAB.values()), "edit")),
) -> AcceptanceSubmissionOut:
    """Correct a submission that has not been reviewed yet."""
    submission = _editable(db, user, submission_id)
    before = {t.technology: t.claimed_status for t in submission.technologies}
    try:
        flow.update(
            db,
            submission=submission,
            letter_number=payload.letter_number,
            letter_date=_letter_date(payload.letter_date_shamsi),
            claims=_claims(payload.technologies),
        )
    except flow.WorkflowError as exc:
        raise HTTPException(400, str(exc)) from None

    db.flush()
    record_audit(
        db, user_id=user.id, action=audit_actions.UPDATED,
        module="Acceptance",
        entity_type="AcceptanceSubmission", entity_id=submission.id,
        old_value={"claims": before},
        new_value={
            "claims": {t.technology: t.claimed_status for t in submission.technologies},
            "letter_number": submission.letter_number,
        },
    )
    db.commit()
    db.refresh(submission)
    return _submission_out(submission, _names(db, {submission.submitted_by}))


@router.post("/submissions/{submission_id}/withdraw", response_model=AcceptanceSubmissionOut, deprecated=True, dependencies=[Depends(_retiring)])
def withdraw_submission(
    submission_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_any(tuple(RESULTS_TAB.values()), "edit")),
) -> AcceptanceSubmissionOut:
    """Take back a submission before anyone has reviewed it."""
    submission = _editable(db, user, submission_id)
    try:
        flow.withdraw(db, submission=submission)
    except flow.WorkflowError as exc:
        raise HTTPException(400, str(exc)) from None

    record_audit(
        db, user_id=user.id, action=audit_actions.UPDATED,
        module="Acceptance",
        entity_type="AcceptanceSubmission", entity_id=submission.id,
        new_value={"review_status": submission.review_status},
    )
    db.commit()
    db.refresh(submission)
    return _submission_out(submission, _names(db, {submission.submitted_by}))


@router.post("/submissions/{submission_id}/review", response_model=AcceptanceSubmissionOut, deprecated=True, dependencies=[Depends(_retiring)])
def review_submission(
    submission_id: int,
    payload: AcceptanceReviewRequest,
    db: Session = Depends(get_db),
    user: User = Depends(require_any(tuple(VALIDATION_TAB.values()), "edit")),
) -> AcceptanceSubmissionOut:
    """Validate a submission into the record, or return it to the submitter.

    A validation is the moment a claim becomes a fact: it is the only path by
    which anything reaches the ``acceptances`` table.
    """
    submission = db.get(AcceptanceSubmission, submission_id)
    if submission is None or not flow.may_see_village(db, user, submission.village_id):
        raise HTTPException(404, "Submission not found")
    check(user, VALIDATION_TAB[submission.authority], "edit")

    try:
        flow.review(
            db,
            submission=submission,
            decision=payload.decision,
            comment=payload.comment,
            user=user,
        )
    except flow.WorkflowError as exc:
        raise HTTPException(400, str(exc)) from None

    village = submission.village
    record_audit(
        db, user_id=user.id,
        # By outcome: a validated round is approved or rejected by its claims,
        # a returned one is a return. ``review_status`` is never "Approved"
        # (it is Validated or Returned), so comparing it to that recorded
        # every decision as REJECTED.
        action=_REVIEW_AUDIT_ACTION[acceptance_rounds.round_result(submission)],
        module="Acceptance",
        entity_type="AcceptanceSubmission", entity_id=submission.id,
        new_value={
            "review_status": submission.review_status,
            "village_verdict": flow.village_verdict(village),
        },
        reason=submission.review_comment,
    )
    if submission.submitted_by:
        from app.services.audit import notify

        notify(
            db, user_id=submission.submitted_by, type="AcceptanceReviewed",
            message=(
                f"{submission.authority} submission for "
                f"{village.village_name or village.village_code} was "
                f"{submission.review_status.lower()}"
            ),
            entity_type="AcceptanceSubmission", entity_id=submission.id,
        )
    db.commit()
    db.refresh(submission)
    return _submission_out(submission, _names(db, {submission.submitted_by, user.id}))


# ---------------------------------------------------------------------------
# Evidence
# ---------------------------------------------------------------------------
@router.post("/submissions/{submission_id}/evidence", response_model=EvidenceOut, status_code=201, deprecated=True, dependencies=[Depends(_retiring)])
def upload_evidence(
    submission_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(require_any(tuple(RESULTS_TAB.values()), "edit")),
) -> EvidenceOut:
    """Attach a scanned letter or supporting document to a pending submission."""
    submission = _editable(db, user, submission_id)
    if submission.review_status != REVIEW_PENDING:
        raise HTTPException(400, "Evidence can only be added before review")
    if len(submission.evidence) >= evidence_store.MAX_FILES_PER_SUBMISSION:
        raise HTTPException(
            400,
            f"At most {evidence_store.MAX_FILES_PER_SUBMISSION} files per submission",
        )

    try:
        content = evidence_store.read_capped(file.file)
        stored = evidence_store.store(db, file.filename or "", content)
    except evidence_store.EvidenceError as exc:
        raise HTTPException(400, str(exc)) from None

    record = AcceptanceEvidence(
        submission_id=submission.id,
        sha256=stored["sha256"],
        stored_path=stored["stored_path"],
        original_filename=(file.filename or "")[:255],
        content_type=file.content_type,
        size_bytes=stored["size_bytes"],
        uploaded_by=user.id,
        uploaded_at=datetime.now(timezone.utc),
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    return EvidenceOut.model_validate(record)


@router.get("/evidence/{evidence_id}/download")
def download_evidence(
    evidence_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Download one evidence file, if the caller may see its village."""
    record = db.get(AcceptanceEvidence, evidence_id)
    if record is None:
        raise HTTPException(404, "Evidence not found")
    submission = db.get(AcceptanceSubmission, record.submission_id)
    if submission is None or not flow.may_see_village(db, user, submission.village_id):
        raise HTTPException(404, "Evidence not found")

    try:
        content = evidence_store.read(db, record.stored_path)
    except evidence_store.FileMissing:
        raise HTTPException(404, "The stored file is missing") from None

    return Response(
        content=content,
        # Derived from the extension the magic bytes were checked against, not
        # from the Content-Type the uploader sent. The stored value is a claim
        # by whoever uploaded the file, and echoing a claim back as the type
        # the browser should treat the bytes as is how a document becomes a
        # script. Content-Disposition and nosniff both bound this already; this
        # removes the need to rely on them.
        media_type=evidence_store.media_type_for(record.stored_path),
        headers={
            "Content-Disposition": disposition(record.original_filename),
        },
    )


@router.delete("/evidence/{evidence_id}", status_code=204, deprecated=True, dependencies=[Depends(_retiring)])
def delete_evidence(
    evidence_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_any(tuple(RESULTS_TAB.values()), "edit")),
) -> Response:
    """Remove an attachment from a submission that is still awaiting review.

    Only the database row goes. The blob on disk is shared by every submission
    that uploaded the same letter, so deleting it here would take the evidence
    away from a hundred other villages.
    """
    record = db.get(AcceptanceEvidence, evidence_id)
    if record is None:
        raise HTTPException(404, "Evidence not found")
    submission = _editable(db, user, record.submission_id)
    if submission.review_status != REVIEW_PENDING:
        raise HTTPException(400, "Evidence can only be removed before review")

    db.delete(record)
    db.commit()
    return Response(status_code=204)


# ---------------------------------------------------------------- UEP-46
#
# The redesigned dashboard page, shaped like Drive Test's (UEP-45): one
# summary call per filter change and one drill call per click in the details
# panel. Two endpoints rather than more fields on ``/overview``: the page
# needs every figure in villages *and* sites, per stream, with a year cut,
# and ``/overview``'s contract is read by the Area tab and the old KPI band.
# The plans stay in ``/progress``, which the page reads beside this. Both
# count through ``services/acceptance_dashboard.py`` over
# ``AcceptanceAnalytics.rows()``, the universe ``/overview`` and ``/sites``
# count, so no figure has a second definition.


def _dashboard_year(year: str | None) -> int | None:
    """``None`` for all years; the current year when omitted."""
    current, _ = jalali.current_shamsi_period()
    if year is None:
        return current
    if year == "all":
        return None
    if not year.isdigit() or not acceptance_dashboard.FIRST_YEAR <= int(year) <= current:
        raise HTTPException(422, f"year must be 'all' or {acceptance_dashboard.FIRST_YEAR}–{current}")
    return int(year)


@router.get("/dashboard", response_model=AcceptanceDashboardPayload, dependencies=[DASHBOARD_READER])
def acceptance_dashboard_view(
    year: str | None = Query(None, description="Shamsi year, or 'all'; default the current year"),
    province_id: int | None = Query(None),
    cra_region: str | None = Query(None),
    province_ids: set[int] | None = Depends(_chosen_provinces),
    contractor_id: int | None = Query(None, description="Ignored for a contractor account"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> AcceptanceDashboardPayload:
    """Totals per stream, the month (or year) series and where the remaining is."""
    shamsi_year = _dashboard_year(year)
    service = acceptance_dashboard.AcceptanceDashboard(db, user, province_ids, contractor_id)
    key = ("acc-dashboard", user.id, province_id, cra_region, service.contractor_id, shamsi_year)

    def compute() -> dict:
        provinces = _dt_province_options(db, user)
        return {
            **service.summary(shamsi_year),
            "provinces": provinces,
            "cra_regions": cra_regions.region_options(db, (p.id for p in provinces)),
            "contractors": service.contractor_options(),
            "province_id": province_id,
            "cra_region": cra_region,
            "contractor_id": service.contractor_id,
        }

    return AcceptanceDashboardPayload(**count_cache.get_or_compute(key, compute))


def _drill_period(period: str | None) -> tuple[int, int] | None:
    """``1405-03`` as a Shamsi month."""
    if period is None:
        return None
    year, month = (int(part) for part in period.split("-"))
    if not 1 <= month <= 12:
        raise HTTPException(422, "period must be a Shamsi month, YYYY-MM")
    return year, month


def _drill_filters(items: list[str]) -> tuple[tuple[str, str], ...]:
    filters = []
    for item in items:
        name, sep, value = item.partition(":")
        if not sep or name not in acceptance_dashboard.DRILL_KEYS:
            raise HTTPException(422, f"Unknown drill filter: {item}")
        filters.append((name, value))
    return tuple(filters)


def _drill_selection(
    root: str = Query(..., pattern="^(dtdone|approved|remaining|waiting|rejected)$"),
    stream: str = Query("village", pattern="^(village|ict|cra)$"),
    f: list[str] = Query([], description="Filters as key:value, in breadcrumb order"),
    year: str | None = Query(None, description="A past Shamsi year cuts the figure at its end"),
    period: str | None = Query(None, pattern=r"^\d{4}-\d{2}$",
                               description="One month's approvals or drive tests, YYYY-MM"),
) -> acceptance_dashboard.Selection:
    """The villages a request is about: shared by the panel, its list and the file."""
    if period is not None and root not in ("approved", "dtdone"):
        raise HTTPException(422, "period is only for approved and dtdone")
    return acceptance_dashboard.Selection(
        stream=stream, root=root, year=_dashboard_year(year),
        period=_drill_period(period), filters=_drill_filters(f),
    )


def _drill_service(
    province_ids: set[int] | None = Depends(_chosen_provinces),
    contractor_id: int | None = Query(None, description="Ignored for a contractor account"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> acceptance_dashboard.AcceptanceDashboard:
    return acceptance_dashboard.AcceptanceDashboard(db, user, province_ids, contractor_id)


@router.get("/dashboard/drill", response_model=AcceptanceDrillPayload, dependencies=[DASHBOARD_READER])
def acceptance_dashboard_drill(
    selection: acceptance_dashboard.Selection = Depends(_drill_selection),
    service: acceptance_dashboard.AcceptanceDashboard = Depends(_drill_service),
) -> AcceptanceDrillPayload:
    """The details panel: one selection, broken down by the next questions."""
    return AcceptanceDrillPayload(**service.drill(selection))


@router.get("/dashboard/villages", response_model=DashboardVillages, dependencies=[DASHBOARD_READER])
def acceptance_dashboard_villages(
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    selection: acceptance_dashboard.Selection = Depends(_drill_selection),
    service: acceptance_dashboard.AcceptanceDashboard = Depends(_drill_service),
    db: Session = Depends(get_db),
) -> DashboardVillages:
    """The villages of the panel's selection, one row each."""
    listing = DashboardVillageList(db, service, selection)
    return DashboardVillages(total=listing.total, rows=listing.rows(limit, offset))


@router.get("/dashboard/export", dependencies=[DASHBOARD_READER, EXPORTER, recorded("Acceptance")])
def export_acceptance_dashboard(
    selection: acceptance_dashboard.Selection = Depends(_drill_selection),
    service: acceptance_dashboard.AcceptanceDashboard = Depends(_drill_service),
    db: Session = Depends(get_db),
) -> Response:
    """The same villages as an Excel file, always one row per village (UEP-75)."""
    listing = DashboardVillageList(db, service, selection)
    return Response(
        content=listing.workbook(),
        media_type=_XLSX_MEDIA_TYPE,
        headers={"Content-Disposition": f'attachment; filename="{listing.filename()}"'},
    )
