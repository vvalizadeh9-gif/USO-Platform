"""Monthly plans and CPM changes, as pending items.

The queries behind them live here once, so Home, the digest and the screens
that list these items cannot count differently.
"""
from __future__ import annotations

from collections.abc import Iterable
from datetime import date, datetime, time

from sqlalchemy import Select, select, tuple_
from sqlalchemy.orm import Session

from app.core import jalali
from app.models.acceptance import CpmChangeRequest
from app.models.coordinator_pip import PIP_ASSIGNED, PIP_COMMENTED, CoordinatorPip
from app.models.monthly_plan import STATUS_APPROVED, STATUS_SUBMITTED, ContractorMonthlyPlan
from app.models.reference import Contractor, User
from app.models.workitem import Site, WorkItem
from app.services import monthly_plan as plans
from app.services.action_queues.context import QueueContext
from app.services.action_queues.sla import TEHRAN
from app.services.action_queues.types import OwnerRef, PendingItem
from app.services.pip_board import STREAMS
from app.services.visibility import visible_work_item_ids

PM_OWNER = OwnerRef("role", None, "PM")


# Shared queries
# --------------------------------------------------------------------------
def _pips(db: Session, status: str, now: datetime) -> Iterable[CoordinatorPip]:
    """Current coordinator PIPs in one status, for the running and next month."""
    running = jalali.to_shamsi_date(now.astimezone(TEHRAN).date())[:2]
    months = [running, jalali.next_period(*running)]
    return db.execute(
        select(CoordinatorPip).where(
            CoordinatorPip.is_current.is_(True),
            CoordinatorPip.status == status,
            tuple_(CoordinatorPip.shamsi_year, CoordinatorPip.shamsi_month).in_(months),
        )
    ).scalars()


def missing_targets(db: Session, contractor_id: int, period: tuple[int, int]) -> list[str]:
    """Streams with neither a shared target nor a PIP for the month. None for
    a company that is no DT contractor: it has no PIP."""
    if db.scalar(select(Contractor.id).where(Contractor.id == contractor_id, plans.is_dt_contractor())) is None:
        return []
    known = set(
        db.execute(
            select(ContractorMonthlyPlan.stream).where(
                ContractorMonthlyPlan.contractor_id == contractor_id,
                ContractorMonthlyPlan.shamsi_year == period[0],
                ContractorMonthlyPlan.shamsi_month == period[1],
                ContractorMonthlyPlan.status.in_([STATUS_SUBMITTED, STATUS_APPROVED]),
            )
        ).scalars()
    )
    return [s for s in STREAMS if s not in known]


def pending_change_requests(db: Session, user: User) -> list[CpmChangeRequest]:
    """CPM change requests awaiting validation, inside this user's scope."""
    return list(
        db.execute(
            select(CpmChangeRequest)
            .where(
                CpmChangeRequest.status == "Pending",
                CpmChangeRequest.site_code.in_(_visible_site_codes(db, user)),
            )
            .order_by(CpmChangeRequest.id.desc())
        ).scalars()
    )


def _visible_site_codes(db: Session, user: User) -> Select:
    """Site codes inside this user's scope, as a subquery.

    Change requests are keyed by site code rather than by work item, so they
    cannot reuse ``visible_work_item_ids`` directly.
    """
    return (
        select(Site.site_code)
        .join(WorkItem, WorkItem.site_id == Site.id)
        .where(WorkItem.id.in_(visible_work_item_ids(user, db)))
        .distinct()
    )


# --------------------------------------------------------------------------
# Queues
# --------------------------------------------------------------------------
def _end_of_day(day: date) -> datetime:
    """The last instant of ``day`` in Tehran: due *on* a day means late only
    once that day is over, and the date shown is still that day."""
    return datetime.combine(day, time.max, tzinfo=TEHRAN)


def pip_comments(ctx: QueueContext) -> list[PendingItem]:
    """The coordinators who asked for another number, waiting on the PM."""
    return [PendingItem(p.id, p.set_at, owner=PM_OWNER) for p in _pips(ctx.db, PIP_COMMENTED, ctx.now)]


def pips_to_answer(ctx: QueueContext) -> list[PendingItem]:
    """A coordinator's own PIPs that have no answer yet."""
    return [
        PendingItem(p.id, p.set_at, owner=OwnerRef("coordinator", ctx.user.id, ctx.user.full_name))
        for p in _pips(ctx.db, PIP_ASSIGNED, ctx.now) if p.coordinator_id == ctx.user.id
    ]


def cpm_changes(ctx: QueueContext) -> list[PendingItem]:
    return [
        PendingItem(cr.id, cr.created_at, owner=PM_OWNER)
        for cr in pending_change_requests(ctx.db, ctx.user)
    ]


def _target_items(ctx: QueueContext, contractor_id: int, period: tuple[int, int]) -> list[PendingItem]:
    due = _end_of_day(plans.deadline_for(*period))
    return [
        PendingItem(f"{contractor_id}:{stream}:{period[0]}-{period[1]}", None, due_at=due,
                    owner=ctx.contractor(contractor_id))
        for stream in missing_targets(ctx.db, contractor_id, period)
    ]


def target_to_share(ctx: QueueContext) -> list[PendingItem]:
    """Streams the contractor has shared no target for, for next month.

    Due on the plan deadline (day 3 of the month). For staff, every contractor
    who has had a plan. A month the PM has assigned has nothing left to share.
    """
    # The board's own clock, not the wall clock: a digest run for a given day
    # must see that day's months.
    period = jalali.next_period(*jalali.to_shamsi_date(ctx.now.astimezone(TEHRAN).date())[:2])
    if ctx.is_contractor:
        return _target_items(ctx, ctx.user.contractor_id, period)
    filers = ctx.db.execute(select(ContractorMonthlyPlan.contractor_id).distinct()).scalars()
    return [item for cid in filers for item in _target_items(ctx, cid, period)]
