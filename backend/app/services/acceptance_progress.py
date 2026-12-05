"""Acceptance progress: approvals per month against both plans, three streams.

What the Acceptance Dashboard's chart and month panel read
(``GET /acceptance/progress``). One payload serves all three tabs, so
switching tab never refetches:

* ``village`` -- villages fully accepted (ICT **and** CRA approved), plan
  stream ``ACCEPTANCE``;
* ``ict`` -- villages approved by ICT, plan stream ``ICT``;
* ``cra`` -- villages approved by CRA, plan stream ``CRA``.

Each month carries what was approved and two plans: the **Internal PIP**
(the PM's own number, ``AcceptanceMonthlyTarget``) and the **Contractor PIP**
(the contractors' approved PIPs, ``ContractorMonthlyPlan``).

Nothing here decides anything new. The universe and its scope are
``acceptance_plan.load_scoped_villages`` -- the same DT-Done, pure-هدف set
the overview counts -- the month a village cleared a stream is
``acceptance_plan.approval_period``, and the plan lines are the same lookups
and the same ``cumulative_plan`` anchoring the older trend uses.

**Undated approvals are an opening balance.** A village approved without a
verdict date (seeded that way) has no month to be counted in. It is counted
in every month's ``approved_cumulative`` from the first month of the window,
and in no month's ``approved``. That is what makes the last month's running
total equal the overview's approved figure for the same scope.

**One Shamsi year** (``year=``): the year's twelve months, Farvardin to
Esfand. A month after the running one has not happened yet: it carries its
plans, ``approved`` and ``approved_cumulative`` are None, and ``is_future``
is True. ``years`` lists every year the dropdown offers -- each year with a
dated approval or a plan the caller may see, and the current year -- newest
first. Without ``year`` the window is the last *months* months, as before.

**Plans are None, never 0**, when there is no plan for that month and stream,
when the view is narrowed to a province (plans are programme-wide), and --
for the Internal PIP -- when the caller may not see it (a contractor, or staff
narrowed to one contractor).

**Like with like (UEP-41).** The PIP card compares each plan with approvals
counted over the *same scope as that plan*, in ``internal_actual`` and
``contractor_actual``; ``approved`` stays the caller's own scope, as the chart
and the KPI band read it. For staff who see every province the three are the
same number. For staff with a narrower scope (a coordinator's CRA regions):

* the Internal PIP is programme-wide, so ``internal_actual`` is the
  programme's approvals;
* contractor PIPs have no province or region split, so the Contractor PIP is
  the PIPs of the DT contractors with work in the caller's scope, and
  ``contractor_actual`` is those contractors' approvals everywhere.

A contractor's own PIP is compared with their own villages, as before.
"""
from __future__ import annotations

import math
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import jalali
from app.core.deps import CONTRACTOR
from app.models.monthly_plan import (
    STATUS_APPROVED,
    STATUS_REVISION_REQUESTED,
    STATUS_SUBMITTED,
    STREAM_ACCEPTANCE,
    STREAM_CRA,
    STREAM_ICT,
    ContractorMonthlyPlan,
)
from app.models.reference import User
from app.services import acceptance_plan, acceptance_universe
from app.services.acceptance_cases import counts
from app.services.acceptance_cases import scope as case_scope
from app.services.visibility import visible_province_ids

Period = tuple[int, int]

#: The payload's key for each stream, in tab order, and the plan stream behind it.
STREAM_KEYS: dict[str, str] = {
    "village": STREAM_ACCEPTANCE,
    "ict": STREAM_ICT,
    "cra": STREAM_CRA,
}

DEFAULT_MONTHS = 12
MAX_MONTHS = 24


# ---------------------------------------------------------------------------
# Scope
# ---------------------------------------------------------------------------
@dataclass(frozen=True)
class _Scope:
    """Who is asking, narrowed to what, and which plans that lets them see."""

    province_id: int | None
    #: The contractor the villages and the Contractor PIP are narrowed to.
    #: Always the caller's own company for a contractor account.
    contractor_id: int | None
    plans_available: bool
    internal_visible: bool
    is_contractor: bool = False
    #: Staff who do not see every province: their plans are compared like
    #: with like (module docstring).
    narrowed: bool = False


def _resolve_scope(user: User, province_id: int | None, contractor_id: int | None) -> _Scope:
    is_contractor = user.role.name == CONTRACTOR
    contractor_id = acceptance_plan.plan_contractor(user, contractor_id)
    return _Scope(
        province_id=province_id,
        contractor_id=contractor_id,
        plans_available=province_id is None,
        internal_visible=not is_contractor and contractor_id is None,
        is_contractor=is_contractor,
        narrowed=not is_contractor and visible_province_ids(user) is not None,
    )


# ---------------------------------------------------------------------------
# Month window
# ---------------------------------------------------------------------------
def _window(today: date, months: int) -> list[Period]:
    """The *months* Shamsi periods ending with today's, oldest first."""
    year, month, _ = jalali.to_shamsi_date(today)
    periods: list[Period] = []
    period: Period = (year, month)
    for _ in range(max(1, min(months, MAX_MONTHS))):
        periods.append(period)
        period = jalali.previous_period(*period)
    return list(reversed(periods))


def _year(year: int) -> list[Period]:
    """One Shamsi year's twelve periods, Farvardin to Esfand."""
    return [(year, month) for month in range(1, 13)]


# ---------------------------------------------------------------------------
# Actuals: every stream bucketed in one pass over the villages
# ---------------------------------------------------------------------------
@dataclass
class _Actuals:
    """One stream's approvals: undated ones, and dated ones per month."""

    opening: int = 0
    monthly: dict[Period, int] = field(default_factory=dict)

    def before(self, period: Period) -> int:
        """Approved before *period* began, the opening balance included."""
        return self.opening + sum(n for p, n in self.monthly.items() if p < period)

    def through(self, period: Period) -> int:
        """Approved by the end of *period*."""
        return self.before(jalali.next_period(*period))


def _bucket(villages: Iterable) -> dict[str, _Actuals]:
    """Each stream's approvals, from one walk over the scoped villages."""
    actuals = {key: _Actuals() for key in STREAM_KEYS}
    for village in villages:
        for key, stream in STREAM_KEYS.items():
            if not acceptance_plan.is_approved(village, stream):
                continue
            period = acceptance_plan.approval_period(village, stream)
            bucket = actuals[key]
            if period is None:
                bucket.opening += 1
            else:
                bucket.monthly[period] = bucket.monthly.get(period, 0) + 1
    return actuals


# ---------------------------------------------------------------------------
# Plans
# ---------------------------------------------------------------------------
@dataclass(frozen=True)
class _Plan:
    """One plan line for one stream: monthly amounts and their running total."""

    monthly: dict[Period, int]
    cumulative: dict[Period, int]

    def at(self, period: Period) -> tuple[int | None, int | None]:
        """(monthly, cumulative) for a month, both None where nothing was planned."""
        if period not in self.monthly:
            return None, None
        return self.monthly[period], self.cumulative.get(period)


_NO_PLAN = _Plan({}, {})


def _anchored(monthly: dict[Period, int], actuals: _Actuals) -> _Plan:
    """A plan line whose running total starts from what was actually approved."""
    return _Plan(monthly, acceptance_plan.cumulative_plan(monthly, actuals.before))


def _internal_plan(db: Session, scope: _Scope, stream: str, actuals: _Actuals) -> _Plan:
    if not (scope.plans_available and scope.internal_visible):
        return _NO_PLAN
    return _anchored(acceptance_plan.internal_monthly_targets(db, stream), actuals)


def _contractor_plan(
    db: Session, scope: _Scope, stream: str, actuals: _Actuals, ids: set[int] | None
) -> _Plan:
    """*ids*: the contractors whose PIPs make the line (a narrowed scope's)."""
    if not scope.plans_available:
        return _NO_PLAN
    if ids is not None:
        monthly = acceptance_plan.all_contractor_monthly_pips(db, stream, ids)
    elif scope.contractor_id is None:
        monthly = acceptance_plan.all_contractor_monthly_pips(db, stream)
    else:
        monthly = acceptance_plan.contractor_monthly_pips(db, scope.contractor_id, stream)
    return _anchored(monthly, actuals)


# ---------------------------------------------------------------------------
# Like with like (UEP-41)
# ---------------------------------------------------------------------------
@dataclass
class _Bases:
    """What each plan row is counted against, per stream key."""

    internal: dict[str, _Actuals]
    contractor: dict[str, _Actuals]
    #: The contractors whose PIPs form the Contractor PIP; None = as before.
    contractor_ids: set[int] | None = None


def _bases(db: Session, user: User, scope: _Scope, actuals: dict[str, _Actuals],
           in_scope: set[int]) -> _Bases:
    """Like with like: for a narrowed scope, the Internal PIP against the
    programme's approvals and the Contractor PIP (its contractors' PIPs)
    against those contractors' approvals everywhere."""
    if not (scope.narrowed and scope.plans_available):
        return _Bases(actuals, actuals)
    ids = {scope.contractor_id} if scope.contractor_id is not None else in_scope
    programme = acceptance_plan.scoped_village_pairs(
        db, user, province_ids=None, contractor_id=None, programme=True
    )
    return _Bases(
        internal=_bucket(v for _, v in programme),
        contractor=_bucket(v for wi, v in programme if wi.dt_sc_contractor_id in ids),
        contractor_ids=ids,
    )


def expected_today(plan: int | None, *, current: bool, future: bool, day: int, days: int) -> int | None:
    """Where the month should be today: the plan prorated by day, rounded
    down; the whole plan once the month is over; None with no plan or ahead."""
    if plan is None or future:
        return None
    return math.floor(plan * day / days) if current else plan


def _gap(actual: int | None, plan: int | None) -> int | None:
    return None if actual is None or plan is None else actual - plan


# ---------------------------------------------------------------------------
# Assembly
# ---------------------------------------------------------------------------
@dataclass(frozen=True)
class _Clock:
    current: Period
    day: int


def _stream_month(
    period: Period, actuals: _Actuals, internal: _Plan, contractor: _Plan, *, future: bool,
    bases: tuple[_Actuals, _Actuals], clock: _Clock, show_internal: bool = True,
) -> dict:
    internal_plan, internal_cumulative = internal.at(period)
    contractor_plan, contractor_cumulative = contractor.at(period)
    internal_actual = None if future or not show_internal else bases[0].monthly.get(period, 0)
    contractor_actual = None if future else bases[1].monthly.get(period, 0)
    pace = {"current": period == clock.current, "future": future, "day": clock.day,
            "days": jalali.days_in_month(*period)}
    return {
        # A month that has not started has no approvals yet -- not zero of them.
        "approved": None if future else actuals.monthly.get(period, 0),
        "approved_cumulative": None if future else actuals.through(period),
        "internal_plan": internal_plan,
        "internal_plan_cumulative": internal_cumulative,
        "contractor_plan": contractor_plan,
        "contractor_plan_cumulative": contractor_cumulative,
        # UEP-41: each plan's own actual, gap and today's expected figure.
        "internal_actual": internal_actual,
        "contractor_actual": contractor_actual,
        "internal_gap": _gap(internal_actual, internal_plan),
        "contractor_gap": _gap(contractor_actual, contractor_plan),
        "internal_expected_today": expected_today(internal_plan, **pace),
        "contractor_expected_today": expected_today(contractor_plan, **pace),
    }


# ---------------------------------------------------------------------------
# Who has a plan (staff) and where the caller's own plan stands (contractor)
# ---------------------------------------------------------------------------
def _plan_coverage(db: Session, in_scope: set[int]) -> dict[str, dict[Period, int]]:
    """Per stream key and month: how many in-scope contractors have an
    approved plan. ``contractors_total`` is ``len(in_scope)``."""
    out: dict[str, dict[Period, int]] = {}
    for key, stream in STREAM_KEYS.items():
        counts_by_month: dict[Period, int] = {}
        for cid, months in acceptance_plan.pips_by_contractor(db, stream).items():
            if cid in in_scope:
                for period in months:
                    counts_by_month[period] = counts_by_month.get(period, 0) + 1
        out[key] = counts_by_month
    return out


@dataclass
class _OwnPlans:
    """A contractor's own plans: what waits for them, what waits for the PM."""

    waiting: int = 0
    submitted: set[tuple[str, Period]] = field(default_factory=set)
    approved_on: dict[tuple[str, Period], date] = field(default_factory=dict)


def _own_plans(db: Session, contractor_id: int, today: date) -> _OwnPlans:
    """``plans_waiting`` is the Monthly plan module's own count of plans the
    contractor owes (Home's "Monthly plan to submit": streams not filed for
    the running month, and returned plans still open)."""
    from app.services.action_queues.sources.plans import contractor_plan_gaps

    gaps = contractor_plan_gaps(db, contractor_id, today)
    own = _OwnPlans(waiting=len(gaps.missing) + len(gaps.returned))
    for plan in db.execute(
        select(ContractorMonthlyPlan)
        .where(ContractorMonthlyPlan.contractor_id == contractor_id)
        .order_by(ContractorMonthlyPlan.version)
    ).scalars():
        key = (plan.stream, (plan.shamsi_year, plan.shamsi_month))
        if plan.is_current and plan.status in (STATUS_SUBMITTED, STATUS_REVISION_REQUESTED):
            own.submitted.add(key)
        if plan.status == STATUS_APPROVED and plan.decided_at is not None:
            own.approved_on[key] = plan.decided_at.date()
    return own


def _extras(key: str, period: Period, coverage: dict | None, in_scope: set[int],
            own: _OwnPlans | None) -> dict:
    stream = STREAM_KEYS[key]
    if own is not None:
        approved_on = own.approved_on.get((stream, period))
        return {
            "plans_waiting": own.waiting,
            "plan_submitted": (stream, period) in own.submitted,
            "contractor_plan_approved_on": approved_on.isoformat() if approved_on else None,
        }
    if coverage is None:
        return {}
    return {"contractors_with_plan": coverage[key].get(period, 0), "contractors_total": len(in_scope)}


def progress(
    db: Session,
    user: User,
    *,
    months: int = DEFAULT_MONTHS,
    year: int | None = None,
    province_id: int | None = None,
    contractor_id: int | None = None,
    today: date | None = None,
) -> dict:
    """Approvals against plan, month by month, for all three streams.

    Shaped as ``schemas.AcceptanceProgress``. With *year*, that Shamsi year's
    twelve months (and *months* is ignored); without it, the last *months*
    months ending with today's. *today* is the Tehran day by default; tests
    pin it.
    """
    today = today or jalali.tehran_today()
    scope = _resolve_scope(user, province_id, contractor_id)
    villages, in_scope = _universe(db, user, scope)
    actuals = _bucket(villages)
    bases = _bases(db, user, scope, actuals, in_scope)
    plans = {
        key: (
            _internal_plan(db, scope, stream, bases.internal[key]),
            _contractor_plan(db, scope, stream, bases.contractor[key], bases.contractor_ids),
        )
        for key, stream in STREAM_KEYS.items()
    }

    this_year, this_month, day = jalali.to_shamsi_date(today)
    current: Period = (this_year, this_month)
    clock = _Clock(current, day)
    own = _own_plans(db, scope.contractor_id, today) if scope.is_contractor else None
    coverage = _plan_coverage(db, in_scope) if not scope.is_contractor and scope.plans_available else None
    periods = _year(year) if year is not None else _window(today, months)
    out_months = [
        {
            "shamsi_year": p[0],
            "shamsi_month": p[1],
            "label": jalali.month_name(p[1]),
            "is_current": p == current,
            "is_future": p > current,
            "days_in_month": jalali.days_in_month(*p),
            **{
                key: {
                    **_stream_month(p, actuals[key], *plans[key], future=p > current,
                                    bases=(bases.internal[key], bases.contractor[key]), clock=clock,
                                    show_internal=scope.internal_visible),
                    **_extras(key, p, coverage, in_scope, own),
                }
                for key in STREAM_KEYS
            },
        }
        for p in periods
    ]
    return {
        "today": {
            "shamsi_year": this_year,
            "shamsi_month": this_month,
            "day": day,
            "days_in_month": jalali.days_in_month(this_year, this_month),
        },
        "plans_available": scope.plans_available,
        "internal_visible": scope.internal_visible,
        "years": _years(this_year, actuals, plans),
        "months": out_months,
    }


def contractor_months(
    db: Session, user: User, contractor_id: int, stream: str, periods: list[Period]
) -> list[dict]:
    """One contractor's months for one acceptance stream, in *periods* order.

    ``delivered`` and ``pip`` are the dashboard's ``approved`` and
    ``contractor_plan``. ``base`` is the villages in acceptance (UEP-38): for a
    closed month, those whose drive test was done by its end. A case keeps no
    entry date of its own, so a village with no drive-test date counts in every
    month, as an undated approval counts in the opening balance.
    """
    scope = _resolve_scope(user, None, contractor_id)
    villages = _villages(db, user, None, scope.contractor_id)
    actuals = _bucket(villages)[next(k for k, s in STREAM_KEYS.items() if s == stream)]
    plan = acceptance_plan.contractor_monthly_pips(db, scope.contractor_id, stream)
    entered = [v.work_item.dt_date_gregorian for v in villages]

    def base(period: Period) -> int:
        return sum(d is None or jalali.to_shamsi(d) <= period for d in entered)

    return [
        {
            "base": base(p),
            "entered": base(p) - base(jalali.previous_period(*p)),
            "pip": plan.get(p),
            "delivered": actuals.monthly.get(p, 0),
        }
        for p in periods
    ]


def _universe(db: Session, user: User, scope: _Scope) -> tuple[list, set[int]]:
    """The villages the page counts and, for staff, the DT contractors with
    work among them (the "M" of "N of M contractors have an approved plan")."""
    if scope.is_contractor:
        return _villages(db, user, scope.province_id, scope.contractor_id), set()
    pairs = acceptance_plan.scoped_village_pairs(
        db, user,
        province_ids={scope.province_id} if scope.province_id is not None else None,
        contractor_id=scope.contractor_id,
    )
    return [v for _, v in pairs], {wi.dt_sc_contractor_id for wi, _ in pairs if wi.dt_sc_contractor_id}


def _villages(
    db: Session, user: User, province_id: int | None, contractor_id: int | None
) -> list:
    """The DT-done villages the page counts. A contractor's are those with a
    case (UEP-38), the same set its KPI tiles count."""
    if user.role.name != CONTRACTOR:
        return acceptance_plan.load_scoped_villages(
            db,
            user,
            province_ids={province_id} if province_id is not None else None,
            contractor_id=contractor_id,
        )
    counts.ensure_synced(db)
    ids = case_scope.contractor_case_villages(db, user)
    return [
        village
        for wi in acceptance_universe.load(db, user, ids)
        if province_id is None or wi.province_id == province_id
        for village in wi.villages
    ]


def _years(
    this_year: int, actuals: dict[str, _Actuals], plans: dict[str, tuple[_Plan, _Plan]]
) -> list[int]:
    """The years the dashboard can show, newest first: every year with a dated
    approval or a plan this caller may see (a withheld plan is ``_NO_PLAN``,
    so it adds nothing), and always the current year."""
    years = {this_year}
    for key in STREAM_KEYS:
        years.update(p[0] for p in actuals[key].monthly)
        for plan in plans[key]:
            years.update(p[0] for p in plan.monthly)
    return sorted(years, reverse=True)
