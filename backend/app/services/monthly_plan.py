"""Contractor monthly plan (PIP): its reads, bounds and calendar.

``services/pip_board.py`` writes the plans: a target the contractor shares,
and the PIP the PM assigns. Each write appends a version.

Two nearly identical words: **current** is the latest version, whatever its
status; **in force** is the latest *approved* version, and is the PIP. Only
:func:`in_force_plan` and :func:`approved_pip_in_force` decide which row that
is. Statuses other than Submitted and Approved are on older rows only.
"""
from __future__ import annotations

from datetime import date, timezone

from sqlalchemy import ColumnElement, and_, or_, select
from sqlalchemy.orm import Session

from app.core.read_once import read_once
from app.core import jalali
from app.models.monthly_plan import (
    PLAN_STREAMS,
    STATUS_APPROVED,
    STREAM_DT,
    ContractorMonthlyPlan,
)
from app.models.reference import Contractor, User
from app.models.workitem import WorkItem

# ---------------------------------------------------------------------------
# Bounds
# ---------------------------------------------------------------------------
#: The plan is a count of drive tests one contractor commits to in one month.
#: The whole programme is a few tens of thousands of sites over its life, so a
#: five-figure monthly commitment is a typo, not a promise. The cap exists to
#: catch a stray keystroke, not to express policy.
MAX_COMMITTED_COUNT = 10_000

#: A plausible range of Shamsi years. Wide enough that nobody planning ahead
#: hits it, narrow enough that ``14005`` or ``2025`` is refused at the door.
MIN_SHAMSI_YEAR = 1390
MAX_SHAMSI_YEAR = 1500

#: The plan is due on day 3 of the month it covers. Later submissions are
#: accepted — a plan filed late is worth more than no plan — and recorded as
#: late through ``submitted_at``, which is what :func:`is_late` reads. This is
#: deliberately not a hard block.
DEADLINE_DAY = 3


class PlanError(ValueError):
    """A rule violation, with a message meant for the person who caused it."""


# ---------------------------------------------------------------------------
# Validation
# ---------------------------------------------------------------------------
FILING_PERIOD_MESSAGE = "Plans can be sent for this month or next month only."


def is_filing_period(year: int, month: int) -> bool:
    """UEP-24 F6: a contractor files for the running Shamsi month or the next."""
    current = jalali.current_shamsi_period()
    return (year, month) in (current, jalali.next_period(*current))


def validate_period(year: int, month: int) -> None:
    """Refuse a Shamsi period that cannot exist.

    Pydantic checks the same bounds on the request bodies. This is here as
    well because the query-string endpoints and any future internal caller
    reach the service without passing through a schema, and a plan filed
    against month 13 is a row nothing will ever find again.
    """
    if not MIN_SHAMSI_YEAR <= year <= MAX_SHAMSI_YEAR:
        raise PlanError(
            f"Year must be between {MIN_SHAMSI_YEAR} and {MAX_SHAMSI_YEAR}"
        )
    if not 1 <= month <= 12:
        raise PlanError("Month must be between 1 and 12")


def validate_stream(stream: str) -> None:
    """Refuse a stream that is not one of :data:`PLAN_STREAMS`."""
    if stream not in PLAN_STREAMS:
        raise PlanError(f"Stream must be one of {', '.join(PLAN_STREAMS)}")


# ---------------------------------------------------------------------------
# The deadline
# ---------------------------------------------------------------------------
def deadline_for(year: int, month: int) -> date:
    """The Gregorian date that day 3 of this Shamsi month falls on.

    Stored dates are Gregorian and displayed Shamsi throughout the platform,
    and this is no different: the deadline is expressed in the calendar the
    contractor works in and compared in the one the database keeps.
    """
    return jalali.from_shamsi_date(year, month, DEADLINE_DAY)


def deadline_has_passed(year: int, month: int, today: date | None = None) -> bool:
    """Whether day 3 of that Shamsi month is behind us."""
    return (today or date.today()) > deadline_for(year, month)


def is_late(plan: ContractorMonthlyPlan) -> bool:
    """Whether this plan was handed in after its month's deadline.

    Derived from ``submitted_at`` rather than stored as a flag. A stored one
    would be a second copy of a fact the timestamp already carries, free to
    drift from it, and would have to be got right at every write; this cannot
    be wrong unless the timestamp is.
    """
    if plan.submitted_at is None:
        return False
    submitted = plan.submitted_at
    if submitted.tzinfo is None:
        # SQLite hands back naive datetimes for values written as aware ones,
        # and comparing the two raises. Everything here is written in UTC.
        submitted = submitted.replace(tzinfo=timezone.utc)
    return submitted.date() > deadline_for(plan.shamsi_year, plan.shamsi_month)


# ---------------------------------------------------------------------------
# Reads
# ---------------------------------------------------------------------------
def current_plan(
    db: Session,
    contractor_id: int,
    year: int,
    month: int,
    stream: str = STREAM_DT,
) -> ContractorMonthlyPlan | None:
    """The latest version of one contractor's plan for one stream and month.

    Keyed by contractor rather than by user, which is the whole of decision 2:
    a second account at the same company opening this month finds the plan its
    colleague started, not an empty form.

    This is the row the contractor works on and the PM decides. It is *not*
    necessarily the PIP -- see :func:`in_force_plan`.
    """
    return db.execute(
        select(ContractorMonthlyPlan).where(
            ContractorMonthlyPlan.contractor_id == contractor_id,
            ContractorMonthlyPlan.stream == stream,
            ContractorMonthlyPlan.shamsi_year == year,
            ContractorMonthlyPlan.shamsi_month == month,
            ContractorMonthlyPlan.is_current.is_(True),
        )
    ).scalar_one_or_none()


def in_force_plan(
    db: Session,
    contractor_id: int,
    year: int,
    month: int,
    stream: str = STREAM_DT,
) -> ContractorMonthlyPlan | None:
    """The approved version in force for one contractor, stream and month.

    The highest approved version. A pending or returned revision above it
    does not displace it: the approved number stays in force until a revision
    of it is approved, and then that revision is the highest approved version.
    """
    return db.execute(
        select(ContractorMonthlyPlan)
        .where(
            ContractorMonthlyPlan.contractor_id == contractor_id,
            ContractorMonthlyPlan.stream == stream,
            ContractorMonthlyPlan.shamsi_year == year,
            ContractorMonthlyPlan.shamsi_month == month,
            ContractorMonthlyPlan.status == STATUS_APPROVED,
        )
        .order_by(ContractorMonthlyPlan.version.desc())
        .limit(1)
    ).scalar_one_or_none()


def approved_pip_in_force(
    db: Session,
    year: int,
    month: int,
    stream: str = STREAM_DT,
    contractor_id: int | None = None,
) -> dict[int, int]:
    """Every contractor's PIP in force for one stream and month, by id.

    The bulk form of :func:`in_force_plan`, for readers that want the whole
    month at once (the scorecard, the programme total). ``contractor_id``
    narrows it in the query, so a contractor-scoped caller never loads a
    competitor's number to throw it away afterwards.
    """
    stmt = (
        select(
            ContractorMonthlyPlan.shamsi_month,
            ContractorMonthlyPlan.contractor_id,
            ContractorMonthlyPlan.committed_count,
        )
        # The year at once: a page that reads twelve months asks one time.
        .where(
            ContractorMonthlyPlan.stream == stream,
            ContractorMonthlyPlan.shamsi_year == year,
            ContractorMonthlyPlan.status == STATUS_APPROVED,
        )
        # Ascending, so the highest approved version is the one left standing
        # when the rows are folded into the dict below.
        .order_by(ContractorMonthlyPlan.version)
    )
    if contractor_id is not None:
        stmt = stmt.where(ContractorMonthlyPlan.contractor_id == contractor_id)
    rows = read_once(db, ("pip.approved", stream, year, contractor_id), lambda: db.execute(stmt).all())
    return {cid: count or 0 for of_month, cid, count in rows if of_month == month}


def expected_contractors(
    db: Session, year: int, month: int, stream: str, own: int | None = None
) -> dict[int, str]:
    """{id: name} of the contractors who are expected to have a plan.

    Every active DT contractor, plus any other one that filed for the month:
    deactivating a company must not make its commitment disappear. ``own``
    narrows it in the query for a contractor account.
    """
    active = select(Contractor.id).where(Contractor.active.is_(True), is_dt_contractor())
    offered = read_once(db, "pip.offered", lambda: set(db.scalars(active)))
    filed = select(ContractorMonthlyPlan.shamsi_month, ContractorMonthlyPlan.contractor_id).where(
        ContractorMonthlyPlan.stream == stream, ContractorMonthlyPlan.shamsi_year == year
    ).distinct()
    rows = read_once(db, ("pip.filed", stream, year), lambda: db.execute(filed).all())
    ids = offered | {cid for of_month, cid in rows if of_month == month}
    if own is not None:
        ids &= {own}
    names = read_once(db, "contractor.names", lambda: dict(db.execute(select(Contractor.id, Contractor.name)).tuples().all()))
    return {cid: names[cid] for cid in sorted(ids)}


def _plans_of_month(db: Session, year: int, month: int, stream: str) -> list[ContractorMonthlyPlan]:
    """Every contractor's plans of one month, the lowest version first."""
    return list(db.scalars(
        select(ContractorMonthlyPlan)
        .where(
            ContractorMonthlyPlan.stream == stream,
            ContractorMonthlyPlan.shamsi_year == year,
            ContractorMonthlyPlan.shamsi_month == month,
        )
        .order_by(ContractorMonthlyPlan.version)
    ))


def in_force_plans(
    db: Session, year: int, month: int, stream: str = STREAM_DT
) -> dict[int, ContractorMonthlyPlan]:
    """:func:`in_force_plan` of every contractor, in one question."""
    return {p.contractor_id: p for p in _plans_of_month(db, year, month, stream) if p.status == STATUS_APPROVED}


def approved_pip_totals(
    db: Session,
    years: list[int],
    stream: str = STREAM_DT,
    contractor_id: int | None = None,
) -> dict[tuple[int, int], int]:
    """The programme's PIP in force per Shamsi (year, month), in one query.

    The same rule as :func:`approved_pip_in_force` -- the highest approved
    version of each contractor's plan -- folded over many months at once, so
    a year-by-year chart is one query rather than twelve per year.
    """
    if not years:
        return {}
    stmt = (
        select(
            ContractorMonthlyPlan.contractor_id,
            ContractorMonthlyPlan.shamsi_year,
            ContractorMonthlyPlan.shamsi_month,
            ContractorMonthlyPlan.committed_count,
        )
        .where(
            ContractorMonthlyPlan.stream == stream,
            ContractorMonthlyPlan.shamsi_year.in_(years),
            ContractorMonthlyPlan.status == STATUS_APPROVED,
        )
        .order_by(ContractorMonthlyPlan.version)
    )
    if contractor_id is not None:
        stmt = stmt.where(ContractorMonthlyPlan.contractor_id == contractor_id)
    latest: dict[tuple[int, int, int], int] = {}
    for cid, year, month, count in db.execute(stmt).all():
        latest[(cid, year, month)] = count or 0
    totals: dict[tuple[int, int], int] = {}
    for (_, year, month), count in latest.items():
        totals[(year, month)] = totals.get((year, month), 0) + count
    return totals


def previous_approved_count(
    db: Session,
    contractor_id: int,
    year: int,
    month: int,
    stream: str = STREAM_DT,
) -> int | None:
    """Last month's approved commitment for this contractor, or None.

    The single most useful number to put in front of somebody filling in this
    month's: almost every plan is last month's figure adjusted.
    """
    prev_year, prev_month = jalali.previous_period(year, month)
    plan = in_force_plan(db, contractor_id, prev_year, prev_month, stream)
    return plan.committed_count if plan is not None else None


# ---------------------------------------------------------------------------
# The three figures the contractor's screen is built on
#
# Assignment, PIP and Delivered mean one thing on every screen in the
# platform, and they mean it because they come from one place:
# ``DriveTestAnalytics.scorecard``, which is also what the Drive Test
# dashboard reads. Nothing here recomputes them. If the screen and the
# dashboard could disagree about a month, eventually they would, and the
# argument that followed would be about which one to believe rather than
# about the work.
#
# The vocabulary, once, so the rest of this section can use it plainly:
#
#   Assignment -- the sites the contractor holds in that month: carried in
#                 from earlier months plus newly assigned during it. A stock,
#                 not a flow, which is why two months' assignment cannot be
#                 added together.
#   PIP        -- the count the PM approved for that month. None, never 0,
#                 when nothing was approved: a contractor with no approved
#                 plan has not committed to nothing, they have not committed.
#   Delivered  -- drive tests completed in that month.
# ---------------------------------------------------------------------------

#: How many months the contractor's screen shows behind them, the running one
#: included. Six is what fits across the chart without the bars going thin.
MONTHS_ON_SCREEN = 6


def month_label(year: int, month: int) -> str:
    """"مرداد 1405" — a Shamsi period as a person reads it.

    Built here rather than in the browser so the month names have one source,
    the same reason ``shamsi_month_name`` is already on every response.
    """
    return f"{jalali.month_name(month)} {year}"


def pace_percent(year: int, month: int, today: date | None = None) -> float:
    """How far through that Shamsi month we are, as a percentage.

    Display only. Nothing decides anything from it: a contractor who does a
    month's work in its first week is not behind on day three, and this figure
    would say they were. It is on the screen as a marker against which the
    reader can place themselves, and for no other purpose.

    Clamped to 0..100 so a month that is not the running one — which nothing
    currently asks for, but which is one caller away — reads as finished
    rather than as 340%.
    """
    reference = today or date.today()
    ref_year, ref_month, ref_day = jalali.to_shamsi_date(reference)
    if (ref_year, ref_month) > (year, month):
        return 100.0
    if (ref_year, ref_month) < (year, month):
        return 0.0
    return round(min(100.0, ref_day / jalali.days_in_month(year, month) * 100), 1)


def trailing_periods(months: int) -> list[tuple[int, int]]:
    """The last *months* Shamsi periods, oldest first, ending with this one.

    Rolling rather than year-to-date: in فروردین a year-to-date window is one
    month long, and one month is not a record of anything.

    Here rather than in each caller because three of them wanted the same six
    lines -- the PIP scorecard, its export, and the contractor's own history --
    and a fourth (the DT workbook) would have made four. A window that differs
    between two files is two files that cannot be compared.
    """
    year, month = jalali.current_shamsi_period()
    periods: list[tuple[int, int]] = []
    for _ in range(max(1, months)):
        periods.append((year, month))
        year, month = jalali.previous_period(year, month)
    return list(reversed(periods))


def running_month(db: Session, user: User) -> dict:
    """The month now running, for every contractor the caller may see.

    The PM's side of the same question the contractor's screen asks about
    itself, and answered by the same service, so a figure on the queue and the
    figure on that contractor's own screen cannot disagree.

    Returns the month's totals with a ``rows`` mapping keyed by contractor id,
    because the queue is driven by the contractor list and looks each one up
    rather than iterating what the scorecard happened to return.
    """
    from app.services.drive_test_analytics import DriveTestAnalytics

    year, month = jalali.current_shamsi_period()
    data = DriveTestAnalytics(db, user).scorecard([(year, month)])
    entry = data["months"][0]
    return {
        "shamsi_year": entry["shamsi_year"],
        "shamsi_month": entry["shamsi_month"],
        "shamsi_month_name": entry["shamsi_month_name"],
        "label": month_label(entry["shamsi_year"], entry["shamsi_month"]),
        "assignment": entry["available"],
        "carried_in": entry["carried_in"],
        "newly_assigned": entry["newly_assigned"],
        # The programme's PIP is a sum of approved plans, so zero means nobody
        # was approved rather than "approved for none" -- the same distinction
        # the per-contractor figure makes, made once more at the top.
        "pip": entry["pip"] or None,
        "delivered": entry["delivered"],
        "pace_pct": pace_percent(entry["shamsi_year"], entry["shamsi_month"]),
        "rows": {r["contractor_id"]: r for r in entry["rows"]},
    }


def is_dt_contractor() -> ColumnElement[bool]:
    """A PIP is for drive-test contractors only: those of Admin > Contractors,
    and a company that CPM first named as a site's builder but that is a
    site's DT contractor as well."""
    return or_(
        Contractor.type == "drive_test",
        select(WorkItem.id).where(WorkItem.dt_sc_contractor_id == Contractor.id).exists(),
    )


def queue_rows(
    db: Session, year: int, month: int, stream: str = STREAM_DT
) -> list[tuple[Contractor, ContractorMonthlyPlan | None, int | None]]:
    """One row per contractor for the PM's queue, submitted or not.

    The contractors who have not filed are the point of this screen — a queue
    of only the plans that arrived cannot show the PM who is missing. So the
    list is driven by the contractors, and the plan is what may be absent.

    Active DT contractors offered for the plan (Admin > Contractors; ICT and CRA
    also need "acceptance"), plus any other one that has a plan for this month:
    deactivating or hiding a company should not make a decision the PM still
    owes disappear from the queue it is owed in.
    """
    validate_period(year, month)
    validate_stream(stream)
    offered = [Contractor.active, Contractor.show_in_plan, is_dt_contractor()]
    if stream != STREAM_DT:
        offered.append(Contractor.show_in_acceptance)

    with_a_plan = select(ContractorMonthlyPlan.contractor_id).where(
        ContractorMonthlyPlan.stream == stream,
        ContractorMonthlyPlan.shamsi_year == year,
        ContractorMonthlyPlan.shamsi_month == month,
    )
    contractors = (
        db.query(Contractor)
        .filter(
            and_(*offered) | Contractor.id.in_(with_a_plan),
        )
        .order_by(Contractor.name)
        .all()
    )

    current = {p.contractor_id: p for p in _plans_of_month(db, year, month, stream) if p.is_current}
    previous = in_force_plans(db, *jalali.previous_period(year, month), stream)
    return [
        (contractor, current.get(contractor.id),
         previous[contractor.id].committed_count if contractor.id in previous else None)
        for contractor in contractors
    ]


def acts_for_contractor(user: User) -> int:
    """The contractor this account may read and write plans for.

    Raises rather than returning None, because every caller's next step is to
    scope a query by the result — a None that reached a query would widen it
    to every contractor, which is exactly the leak this guards.
    """
    if user.contractor_id is None:
        raise PermissionError(
            "Only a contractor account can work on a contractor's monthly plan"
        )
    return user.contractor_id

