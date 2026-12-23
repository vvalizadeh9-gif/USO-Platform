"""Monthly plan (PIP): HTTP layer.

A thin layer, as everywhere else in this codebase: it decides who is allowed
to ask and translates a rule violation into a 400. The rules, and the audit
entry of every change, live in ``services/pip_board.py``.

* **Only the PM sets a PIP.** Admin does not: it is a systems role (the
  separation of duties in ARCHITECTURE.md).
* **A coordinator answers only their own**, and **a contractor reaches only
  its own row**: no endpoint takes either id from them, it is read off the
  account. A contractor never gets the Internal PIP.
"""
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import jalali
from app.core.access import Area, Feature as F, allows, require_access
from app.core.database import get_db
from app.core.deps import (
    CONTRACTOR,
    get_current_user,
)
from app.models.monthly_plan import (
    PLAN_STREAMS,
    STREAM_DT,
    ContractorMonthlyPlan,
)
from app.models.reference import User
from app.schemas import (
    PipAnswers,
    PipBoardOut,
    PipNumbers,
    PipOverviewOut,
    PipPeriod,
    PipTarget,
    ScorecardOut,
)
from app.services import monthly_plan as plans
from app.services import pip_board, pip_export, pip_overview
from app.services.drive_test_analytics import DriveTestAnalytics

router = APIRouter(prefix="/pip", tags=["pip"])

#: UEP-25: every export also needs the "Export to Excel" feature.
EXPORTER = Depends(require_access(F.EXPORTS))

#: Who may set a PIP. PM alone: Admin does not perform operational acts.
require_pm = require_access(F.PLAN_APPROVALS, "edit")

#: What a .xlsx is, on the wire. Same string the health-check and work-item
#: downloads use.
XLSX_MEDIA_TYPE = (
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
)


def _own_contractor(user: User) -> int:
    """The contractor this account acts for, or a 403.

    A staff account has no ``contractor_id``, so it lands here too.
    """
    try:
        return plans.acts_for_contractor(user)
    except PermissionError as exc:
        raise HTTPException(403, str(exc)) from None


def _guard(call):
    """Run a service call, turning a rule violation into a 400."""
    try:
        return call()
    except plans.PlanError as exc:
        raise HTTPException(400, str(exc)) from None


# ---------------------------------------------------------------------------
# The board: a PIP for each coordinator and each contractor
# ---------------------------------------------------------------------------
def _numbers(payload: PipNumbers) -> list[pip_board.Number]:
    return [pip_board.Number(n.side, n.id, n.stream, n.count) for n in payload.numbers]


@router.get("/board", response_model=PipBoardOut)
def read_board(
    year: int = Query(..., description="Shamsi year, e.g. 1405"),
    month: int = Query(..., ge=1, le=12, description="Shamsi month, 1-12"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> PipBoardOut:
    """One month's PIPs and the work behind them.

    A contractor gets its own row and never the coordinators' side, whose sum
    is the Internal PIP. Staff get every row their access opens.
    """
    if user.role.name == CONTRACTOR:
        _own_contractor(user)
    elif not allows(user, Area.MONTHLY_PLAN_QUEUE):
        raise HTTPException(403, "You do not have permission to read plans")
    _guard(lambda: plans.validate_period(year, month))
    return PipBoardOut(**pip_board.board(
        db, user, (year, month), internal=allows(user, Area.INTERNAL_PIP)
    ))


@router.post("/target", status_code=204)
def share_target(
    payload: PipTarget,
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.CONTRACTOR_PLAN, "edit")),
) -> None:
    """A contractor shares its own target. It only fills in the PM's number."""
    _own_contractor(user)
    _guard(lambda: pip_board.share_target(db, user, payload.period, payload.counts))
    db.commit()


@router.post("/assign", status_code=204)
def assign_pips(
    payload: PipNumbers, db: Session = Depends(get_db), user: User = Depends(require_pm)
) -> None:
    """The PM gives every coordinator and contractor their PIPs, once a month."""
    _guard(lambda: pip_board.assign(db, user, payload.period, _numbers(payload)))
    db.commit()


@router.post("/decide", status_code=204)
def decide_pips(
    payload: PipNumbers, db: Session = Depends(get_db), user: User = Depends(require_pm)
) -> None:
    """The PM keeps or changes PIPs after assigning them: approved at once."""
    _guard(lambda: pip_board.decide(db, user, payload.period, _numbers(payload)))
    db.commit()


@router.post("/answer", status_code=204)
def answer_pips(
    payload: PipAnswers,
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.INTERNAL_PIP, "view")),
) -> None:
    """A coordinator confirms their own PIPs or asks for another number.

    No request names a coordinator: only the caller's own PIPs can be answered.
    """
    answers = {a.stream: (a.count, a.comment) if a.comment else None for a in payload.answers}
    _guard(lambda: pip_board.answer(db, user, payload.period, answers))
    db.commit()


@router.post("/remind", status_code=204)
def remind_coordinators(
    payload: PipPeriod, db: Session = Depends(get_db), user: User = Depends(require_pm)
) -> None:
    """Notify the coordinators who have not answered yet."""
    pip_board.remind(db, payload.period)
    db.commit()


#: Who may read the overview: the ``internal_pip`` feature. Not Admin by
#: default, whom the page does not serve, and never a contractor: the response
#: carries MTN's internal target and every company's numbers.
require_overview_reader = require_access(F.INTERNAL_PIP, "view")


@router.get("/overview", response_model=PipOverviewOut)
def overview(
    period: str = Query("month", description="month, year or since_start"),
    year: int | None = Query(None, description="Shamsi year; the running month if omitted"),
    month: int | None = Query(None, ge=1, le=12),
    streams: str | None = Query(
        None, description="Comma-separated stream keys to compute (dt,acceptance,ict,cra); all if omitted"
    ),
    db: Session = Depends(get_db),
    user: User = Depends(require_overview_reader),
) -> PipOverviewOut:
    """The PM's Monthly Plan page: DT and Acceptance side by side, one read.

    KPIs, an All-contractors row, one row per contractor (non-filers
    included), a 12-month trend, and what needs attention now. See
    ``services/pip_overview.py`` for how each figure is made.
    """
    try:
        only = tuple(s.strip() for s in streams.split(",") if s.strip()) if streams else None
        data = pip_overview.overview(db, user, period=period, year=year, month=month, only=only)
    except (pip_overview.OverviewError, plans.PlanError) as exc:
        raise HTTPException(400, str(exc)) from None
    return PipOverviewOut(**data)


# ---------------------------------------------------------------- scorecard
#
# The month-by-month record behind the form above: what was committed, what
# was in the contractor's hands to work on, and what they delivered.
#
# It lives on this router rather than beside ``/drive-test/plan-delivery``
# because it is the Monthly Plan screen's data and carries this router's
# permission rule -- a contractor account reaches its own figures and cannot
# construct a request that names another company. The computation itself is
# ``DriveTestAnalytics.scorecard``, so the month a drive test counts into is
# decided by the same code the Drive Test dashboard uses and the two can never
# disagree about it.


def _periods(months: int, year: int | None) -> list[tuple[int, int]]:
    """The Shamsi months to report on, oldest first.

    A whole Shamsi year when one is named, otherwise the rolling window ending
    with the current month. Rolling rather than year-to-date because in
    فروردین a year-to-date window is one month long, and one month is not a
    record of anything.
    """
    if year is not None:
        return [(year, m) for m in range(1, 13)]
    return plans.trailing_periods(months)


@router.get("/scorecard", response_model=ScorecardOut)
def scorecard(
    months: int = Query(12, ge=1, le=36),
    year: int | None = Query(None, description="A whole Shamsi year instead"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ScorecardOut:
    """Commitment against delivery, month by month, for whoever is asking.

    A contractor sees only their own company; everyone else sees every
    contractor, with the per-contractor rows nested inside each month. The
    narrowing happens inside the service, on the way in, not to the rows on
    the way out.
    """
    return ScorecardOut(**DriveTestAnalytics(db, user).scorecard(_periods(months, year)))


def _revision_counts(
    db: Session, user: User, periods: list[tuple[int, int]]
) -> dict[str, dict[tuple[int, int, int], int]]:
    """Revision requests per stream, keyed by (contractor, year, month).

    A revision is a version the contractor asked for with a reason; a plan
    returned and handed in again is not one. Narrowed to the caller's own
    company in the query for a contractor account.
    """
    from sqlalchemy import func, tuple_

    stmt = (
        select(
            ContractorMonthlyPlan.stream,
            ContractorMonthlyPlan.contractor_id,
            ContractorMonthlyPlan.shamsi_year,
            ContractorMonthlyPlan.shamsi_month,
            func.count(),
        )
        .where(
            ContractorMonthlyPlan.revision_reason.is_not(None),
            tuple_(ContractorMonthlyPlan.shamsi_year, ContractorMonthlyPlan.shamsi_month).in_(periods),
        )
        .group_by(
            ContractorMonthlyPlan.stream,
            ContractorMonthlyPlan.contractor_id,
            ContractorMonthlyPlan.shamsi_year,
            ContractorMonthlyPlan.shamsi_month,
        )
    )
    if user.role.name == CONTRACTOR:
        stmt = stmt.where(ContractorMonthlyPlan.contractor_id == (user.contractor_id or -1))
    out: dict[str, dict[tuple[int, int, int], int]] = {stream: {} for stream in PLAN_STREAMS}
    for stream, cid, y, m, n in db.execute(stmt).all():
        out.setdefault(stream, {})[(cid, y, m)] = n
    return out


def _plan_export(db: Session, user: User, period: str, year: int | None, month: int | None) -> Response:
    """Every stream for the page's period, one sheet each (``PLAN_SHEETS``)."""
    from app.services import acceptance_plan as targets

    today = jalali.tehran_today()
    ry, rm, _ = jalali.to_shamsi_date(today)
    if (year is None) != (month is None):
        # Year view sends a year alone; the month is then irrelevant.
        if period == "year" and year is not None:
            month = 1
        else:
            raise HTTPException(400, "Give both year and month, or neither")
    if year is None:
        year, month = ry, rm
    _guard(lambda: plans.validate_period(year, month))
    try:
        periods = pip_overview.period_months(db, period, year, month, (ry, rm))
    except pip_overview.OverviewError as exc:
        raise HTTPException(400, str(exc)) from None

    scorecards = {
        stream: (
            DriveTestAnalytics(db, user).scorecard(periods)
            if stream == STREAM_DT
            else targets.acceptance_scorecard(db, user, periods, stream)
        )
        for stream in PLAN_STREAMS
    }
    internal = None
    if user.role.name != CONTRACTOR:
        # MTN's own number, staff only. A contractor's file never carries it.
        internal = {
            stream: {
                (y, m): (t.target_count if (t := targets.get_current_target(db, y, m, stream)) else None)
                for y, m in periods
            }
            for stream in PLAN_STREAMS
        }
    content = pip_export.plan_workbook(
        scorecards, revisions=_revision_counts(db, user, periods), internal=internal
    )
    stamp = (jalali.format_shamsi(date.today()) or "").replace("/", "-")
    return Response(
        content=content,
        media_type=XLSX_MEDIA_TYPE,
        headers={
            "Content-Disposition": f'attachment; filename="pip-plan-{period}-{stamp}.xlsx"'
        },
    )


@router.get("/scorecard.xlsx", dependencies=[EXPORTER])
def scorecard_export(
    months: int = Query(12, ge=1, le=36),
    year: int | None = Query(None),
    period: str | None = Query(
        None, description="month, year or since_start: the Monthly Plan export, every stream"
    ),
    month: int | None = Query(None, ge=1, le=12),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Response:
    """The same figures as a workbook, scoped identically.

    With ``period`` (the Monthly Plan page's Month / Year / Since start), the
    file follows that period and carries every stream: "DT Delivery",
    "Acceptance", "ICT" and "CRA" sheets, each with a row per contractor per
    month, a total per month and a grand total, and -- for staff only -- the
    Internal PIP per month.
    Without it, the older scorecard workbook below, unchanged.

    Same service call as the screen, so the file cannot report something the
    page does not -- and same scoping, so a contractor downloads their own
    months and nobody else's.

    The full ledger goes in the file even though the screen folds it into one
    column: a spreadsheet has room, and the columns that let a reader check
    that the balances close are the ones worth exporting.
    """
    if period is not None:
        return _plan_export(db, user, period, year, month)
    data = DriveTestAnalytics(db, user).scorecard(_periods(months, year))
    stamp = (jalali.format_shamsi(date.today()) or "").replace("/", "-")
    return Response(
        content=pip_export.scorecard_workbook(data),
        media_type=XLSX_MEDIA_TYPE,
        headers={
            "Content-Disposition": f'attachment; filename="pip-scorecard-{stamp}.xlsx"'
        },
    )
