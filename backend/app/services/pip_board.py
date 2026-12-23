"""The PIP board: a PIP for each coordinator and each contractor.

The month runs like this (docs/user-guide/contractor-monthly-plan.md):

1. a contractor may share its target for the month; it only fills in the
   number the PM starts from;
2. the PM assigns every coordinator PIP and every contractor PIP together.
   Contractor PIPs are approved at once;
3. a coordinator confirms each own PIP, or asks for another number and says why;
4. the PM keeps or changes a number, which approves it at once.

The Internal PIP is the sum of the coordinator PIPs. It is written to the
internal target (``services/acceptance_plan``) every time a PIP changes, so
every dashboard that reads that target follows. A month that was never
assigned here keeps the target it has.
"""
from __future__ import annotations

from collections import Counter
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime, timezone

from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.core import audit_actions, jalali
from app.core.deps import CONTRACTOR
from app.models.coordinator_pip import (
    PIP_APPROVED,
    PIP_ASSIGNED,
    PIP_COMMENTED,
    PIP_CONFIRMED,
    CoordinatorPip,
)
from app.models.kpi import ProvinceMapping
from app.models.monthly_plan import (
    STATUS_APPROVED,
    STATUS_SUBMITTED,
    STREAM_CRA,
    STREAM_DT,
    STREAM_ICT,
    ContractorMonthlyPlan,
)
from app.models.reference import Contractor, Province, User
from app.services import acceptance_plan, dt_universe
from app.services import drive_test_analytics as dt
from app.services.audit import record_audit
from app.services.monthly_plan import (
    FILING_PERIOD_MESSAGE,
    PlanError,
    is_dt_contractor,
    is_filing_period,
    trailing_periods,
)

#: The streams a PIP is given for. Acceptance keeps its old rows, unshown.
STREAMS = (STREAM_DT, STREAM_ICT, STREAM_CRA)
#: "Usual" is the average of this many closed months.
USUAL_MONTHS = 3

COORDINATOR_SIDE, CONTRACTOR_SIDE = "coordinator", "contractor"

Period = tuple[int, int]


@dataclass(frozen=True)
class Number:
    """One PIP the PM sets."""

    side: str
    id: int
    stream: str
    count: int


# ---------------------------------------------------------------------------
# Reads
# ---------------------------------------------------------------------------
def current_pips(db: Session, period: Period) -> dict[tuple[int, str], CoordinatorPip]:
    """Every coordinator's current PIP of a month, by (coordinator, stream)."""
    rows = db.execute(
        select(CoordinatorPip).where(
            CoordinatorPip.shamsi_year == period[0],
            CoordinatorPip.shamsi_month == period[1],
            CoordinatorPip.is_current.is_(True),
        )
    ).scalars()
    return {(r.coordinator_id, r.stream): r for r in rows}


def _contractor_plans(db: Session, period: Period) -> dict[tuple[int, str], dict]:
    """``{(contractor, stream): {"pip", "asked"}}``: the number in force (the
    highest approved version) and the target the contractor shared."""
    out: dict[tuple[int, str], dict] = {}
    for p in db.execute(
        select(ContractorMonthlyPlan)
        .where(
            ContractorMonthlyPlan.shamsi_year == period[0],
            ContractorMonthlyPlan.shamsi_month == period[1],
            ContractorMonthlyPlan.stream.in_(STREAMS),
        )
        .order_by(ContractorMonthlyPlan.version)
    ).scalars():
        entry = out.setdefault((p.contractor_id, p.stream), {"pip": None, "asked": None})
        if p.status == STATUS_APPROVED:
            entry["pip"] = p.committed_count
        elif p.status == STATUS_SUBMITTED:
            entry["asked"] = p.committed_count
    return out


def _coordinators(db: Session, extra: Iterable[int] = ()) -> list[dict]:
    """The coordinators who hold provinces, and any with a PIP already."""
    held: dict[int, set[str]] = {}
    for owner, province, region in db.execute(
        select(Province.coordinator_user_id, Province.name, ProvinceMapping.cra_region)
        .outerjoin(ProvinceMapping, and_(ProvinceMapping.province_fa == Province.name,
                                         ProvinceMapping.effective_to.is_(None)))
        .where(Province.coordinator_user_id.is_not(None))
    ).all():
        held.setdefault(owner, set()).add(region or province)
    users = db.execute(
        select(User).where(or_(User.id.in_(list(held)) & User.active, User.id.in_(list(extra))))
    ).scalars()
    return sorted(
        ({"id": u.id, "name": u.full_name, "regions": sorted(held.get(u.id, ()))} for u in users),
        key=lambda c: c["name"].casefold(),
    )


def _contractors(db: Session, plans: dict[tuple[int, str], dict]) -> list[dict]:
    """The DT contractors offered for the plan (Admin > Contractors) or with a
    number for the month already. A site contractor stays only while it still
    has a PIP above 0, so that no number counts unseen."""
    numbered = {cid for cid, _ in plans}
    counted = {cid for (cid, _), plan in plans.items() if plan["pip"]}
    offered = Contractor.active.is_(True) & Contractor.show_in_plan.is_(True)
    rows = db.execute(
        select(Contractor.id, Contractor.name)
        .where((is_dt_contractor() & (offered | Contractor.id.in_(numbered))) | Contractor.id.in_(counted))
        .order_by(Contractor.name)
    ).all()
    return [{"id": cid, "name": name} for cid, name in rows]


class _Work:
    """What everybody holds, usually delivers and delivered in one month."""

    def __init__(self, db: Session, user: User, period: Period) -> None:
        self._period = period
        # The closed months just before the running one.
        self._usual_months = set(trailing_periods(USUAL_MONTHS + 1)[:-1])
        self.holds: Counter = Counter()
        self.done: Counter = Counter()
        self._recent: Counter = Counter()
        # A contractor reads its own work only; the numbers of everybody else
        # are country-wide, whatever provinces the reader is given.
        own = user.role.name == CONTRACTOR
        owner_of = dict(
            db.execute(
                select(Province.id, Province.coordinator_user_id)
                .where(Province.coordinator_user_id.is_not(None))
            ).all()
        )
        for wi in dt_universe.load(db, user) if own else dt_universe.load_all(db):
            coordinator = owner_of.get(wi.site.province_id) if wi.site else None
            if dt.is_onair(wi):
                holders = [cid for cid, _from, until in dt.holdings(wi) if until is None]
                if holders:
                    self._hold(STREAM_DT, coordinator, holders[-1])
            if dt.is_dt_done(wi):
                self._deliver(STREAM_DT, coordinator, dt.effective_contractor_id(wi), dt.dt_done_month(wi))
        for wi, village in acceptance_plan.scoped_village_pairs(
            db, user, province_ids=None, contractor_id=user.contractor_id if own else None,
            programme=not own,
        ):
            coordinator = owner_of.get(wi.province_id)
            for stream in (STREAM_ICT, STREAM_CRA):
                if not acceptance_plan.is_approved(village, stream):
                    self._hold(stream, coordinator, wi.dt_sc_contractor_id)
                else:
                    self._deliver(stream, coordinator, wi.dt_sc_contractor_id,
                                  acceptance_plan.approval_period(village, stream))

    @staticmethod
    def _keys(stream: str, coordinator: int | None, contractor: int | None):
        return (COORDINATOR_SIDE, coordinator, stream), (CONTRACTOR_SIDE, contractor, stream)

    def _hold(self, stream, coordinator, contractor) -> None:
        self.holds.update(self._keys(stream, coordinator, contractor))

    def _deliver(self, stream, coordinator, contractor, when: Period | None) -> None:
        if when == self._period:
            self.done.update(self._keys(stream, coordinator, contractor))
        if when in self._usual_months:
            self._recent.update(self._keys(stream, coordinator, contractor))

    def usual(self, key) -> int:
        return round(self._recent[key] / USUAL_MONTHS)


def board(db: Session, user: User, period: Period, *, internal: bool) -> dict:
    """One month's PIPs with the work behind them.

    ``internal``: whether the reader may see the coordinators' side. A
    contractor account gets its own row and nothing else.
    """
    own = user.contractor_id or -1 if user.role.name == CONTRACTOR else None
    pips = current_pips(db, period)
    before = current_pips(db, jalali.previous_period(*period))
    plans = _contractor_plans(db, period)
    work = _Work(db, user, period)

    def cell(side: str, who: int, stream: str, **facts) -> dict:
        key = (side, who, stream)
        return {"holds": work.holds[key], "usual": work.usual(key), "done": work.done[key], **facts}

    coordinators = []
    if internal and own is None:
        for c in _coordinators(db, {cid for cid, _ in pips}):
            streams = {}
            for stream in STREAMS:
                pip, last = pips.get((c["id"], stream)), before.get((c["id"], stream))
                facts = cell(COORDINATOR_SIDE, c["id"], stream,
                             pip=pip.count if pip else None, status=pip.status if pip else None,
                             asked=pip.asked_count if pip else None, comment=pip.comment if pip else None)
                facts["start"] = last.count if last else facts["usual"]
                streams[stream] = facts
            coordinators.append({**c, "streams": streams})

    contractors = []
    for c in _contractors(db, plans):
        if own is not None and c["id"] != own:
            continue
        streams = {}
        for stream in STREAMS:
            facts = cell(CONTRACTOR_SIDE, c["id"], stream,
                         **plans.get((c["id"], stream), {"pip": None, "asked": None}))
            facts["start"] = facts["usual"] if facts["asked"] is None else facts["asked"]
            streams[stream] = facts
        contractors.append({**c, "streams": streams})

    today = jalali.to_shamsi_date(jalali.tehran_today())
    return {
        "shamsi_year": period[0],
        "shamsi_month": period[1],
        "assigned": bool(pips),
        "day": today[2] if today[:2] == period else None,
        "days": jalali.days_in_month(*period),
        "coordinators": coordinators,
        "contractors": contractors,
    }


# ---------------------------------------------------------------------------
# Writes. Callers commit.
# ---------------------------------------------------------------------------
def _check_period(period: Period) -> None:
    if not is_filing_period(*period):
        raise PlanError(FILING_PERIOD_MESSAGE)


def _record(db: Session, user: User, action: str, row, old: dict | None, new: dict) -> None:
    record_audit(db, user_id=user.id, action=action, module="PIP", entity_type=type(row).__name__,
                 entity_id=row.id, old_value=old, new_value=new)


def _pip_facts(pip: CoordinatorPip) -> dict:
    return {
        "coordinator_id": pip.coordinator_id, "stream": pip.stream, "shamsi_year": pip.shamsi_year,
        "shamsi_month": pip.shamsi_month, "count": pip.count, "status": pip.status,
        "asked_count": pip.asked_count, "comment": pip.comment,
    }


def _next_pip(
    db: Session, user: User, period: Period, coordinator_id: int, stream: str,
    old: CoordinatorPip | None, *, count: int, status: str, action: str,
    asked_count: int | None = None, comment: str | None = None,
) -> CoordinatorPip:
    """Append the next version of one coordinator's PIP."""
    if old is not None:
        old.is_current = False
    new = CoordinatorPip(
        coordinator_id=coordinator_id, stream=stream, shamsi_year=period[0], shamsi_month=period[1],
        version=old.version + 1 if old else 1, is_current=True, count=count, status=status,
        asked_count=asked_count, comment=comment, set_by=user.id, set_at=datetime.now(timezone.utc),
    )
    db.add(new)
    db.flush()
    _record(db, user, action, new, _pip_facts(old) if old else None, _pip_facts(new))
    return new


def _next_plan(
    db: Session, user: User, period: Period, contractor_id: int, stream: str, count: int, status: str
) -> None:
    """Append the next version of one contractor's plan: a shared target
    (``Submitted``) or the PM's PIP (``Approved``)."""
    versions = db.execute(
        select(ContractorMonthlyPlan)
        .where(
            ContractorMonthlyPlan.contractor_id == contractor_id,
            ContractorMonthlyPlan.stream == stream,
            ContractorMonthlyPlan.shamsi_year == period[0],
            ContractorMonthlyPlan.shamsi_month == period[1],
        )
        .order_by(ContractorMonthlyPlan.version)
    ).scalars().all()
    old = versions[-1] if versions else None
    for v in versions:
        v.is_current = False
    now = datetime.now(timezone.utc)
    approved = status == STATUS_APPROVED
    new = ContractorMonthlyPlan(
        contractor_id=contractor_id, stream=stream, shamsi_year=period[0], shamsi_month=period[1],
        version=old.version + 1 if old else 1, is_current=True, committed_count=count, status=status,
        is_default=False,
        **({"decided_by": user.id, "decided_at": now} if approved else {"submitted_by": user.id, "submitted_at": now}),
    )
    db.add(new)
    db.flush()

    def facts(p: ContractorMonthlyPlan) -> dict:
        return {"contractor_id": contractor_id, "stream": stream, "shamsi_year": period[0],
                "shamsi_month": period[1], "committed_count": p.committed_count, "status": p.status}

    _record(db, user, audit_actions.APPROVED if approved else audit_actions.SUBMITTED, new,
            facts(old) if old else None, facts(new))


def _save_internal(db: Session, user: User, period: Period) -> None:
    """Keep the Internal PIP of the month equal to the coordinators' sum."""
    sums: Counter = Counter()
    for (_, stream), pip in current_pips(db, period).items():
        sums[stream] += pip.count
    for stream in STREAMS:
        target = acceptance_plan.get_current_target(db, *period, stream)
        if target is None or target.target_count != sums[stream]:
            acceptance_plan.set_target(db, year=period[0], month=period[1],
                                       target_count=sums[stream], user=user, stream=stream)


def share_target(db: Session, user: User, period: Period, counts: dict[str, int]) -> None:
    """A contractor's own target for every stream, once per month."""
    if user.contractor_id is None:
        raise PermissionError("Only a contractor account can share a target")
    _check_period(period)
    if db.scalar(select(Contractor.id).where(Contractor.id == user.contractor_id, is_dt_contractor())) is None:
        raise PermissionError("Only a DT contractor has a target")
    plans = _contractor_plans(db, period)
    mine = [plans.get((user.contractor_id, s)) or {} for s in STREAMS]
    if any(p.get("pip") is not None for p in mine):
        raise PlanError("The PM has set your PIP for this month")
    if all(p.get("asked") is not None for p in mine):
        raise PlanError("Your target for this month is shared")
    for stream in STREAMS:
        _next_plan(db, user, period, user.contractor_id, stream, counts[stream], STATUS_SUBMITTED)


def assign(db: Session, user: User, period: Period, numbers: list[Number]) -> None:
    """The PM's PIP for every coordinator and every contractor, together."""
    _check_period(period)
    if current_pips(db, period):
        raise PlanError("The PIPs of this month are already assigned")
    plans = _contractor_plans(db, period)
    everybody = [(COORDINATOR_SIDE, c["id"]) for c in _coordinators(db)]
    if not everybody:
        raise PlanError("No coordinator has a region yet")
    everybody += [(CONTRACTOR_SIDE, c["id"]) for c in _contractors(db, plans)]
    given = Counter((n.side, n.id, n.stream) for n in numbers)
    if given != Counter((side, who, stream) for side, who in everybody for stream in STREAMS):
        raise PlanError("Give one PIP to every coordinator and contractor in every stream. Reload the page and try again.")
    for n in numbers:
        if n.side == COORDINATOR_SIDE:
            _next_pip(db, user, period, n.id, n.stream, None, count=n.count, status=PIP_ASSIGNED,
                      action=audit_actions.ASSIGNED)
        else:
            _next_plan(db, user, period, n.id, n.stream, n.count, STATUS_APPROVED)
    _save_internal(db, user, period)


def decide(db: Session, user: User, period: Period, numbers: list[Number]) -> None:
    """The PM keeps or changes numbers of an assigned month: approved at once."""
    _check_period(period)
    pips = current_pips(db, period)
    if not pips:
        raise PlanError("Assign the PIPs of this month first")
    plans = _contractor_plans(db, period)
    people = {(COORDINATOR_SIDE, c["id"]) for c in _coordinators(db, {cid for cid, _ in pips})}
    people |= {(CONTRACTOR_SIDE, c["id"]) for c in _contractors(db, plans)}
    for n in numbers:
        if (n.side, n.id) not in people:
            raise PlanError(f"This {n.side} has no PIP this month")
        if n.side == CONTRACTOR_SIDE:
            if plans.get((n.id, n.stream), {}).get("pip") != n.count:
                _next_plan(db, user, period, n.id, n.stream, n.count, STATUS_APPROVED)
            continue
        old = pips.get((n.id, n.stream))
        if old is not None and old.count == n.count and old.status in (PIP_CONFIRMED, PIP_APPROVED):
            continue
        _next_pip(db, user, period, n.id, n.stream, old, count=n.count, status=PIP_APPROVED,
                  action=audit_actions.APPROVED,
                  asked_count=old.asked_count if old else None, comment=old.comment if old else None)
    _save_internal(db, user, period)


def answer(
    db: Session, user: User, period: Period, answers: dict[str, tuple[int, str] | None]
) -> None:
    """A coordinator's word on their own PIPs: None confirms, a number and a
    comment ask for another one."""
    _check_period(period)
    pips = current_pips(db, period)
    for stream, asked in answers.items():
        old = pips.get((user.id, stream))
        if old is None:
            raise PlanError("You have no PIP for this month")
        if old.status != PIP_ASSIGNED:
            raise PlanError("You have answered this PIP already")
        count, comment = asked or (None, None)
        _next_pip(db, user, period, user.id, stream, old, count=old.count,
                  status=PIP_COMMENTED if asked else PIP_CONFIRMED,
                  action=audit_actions.RETURNED if asked else audit_actions.REVIEWED,
                  asked_count=count, comment=comment)


def remind(db: Session, period: Period) -> None:
    """Put the unanswered PIPs in their coordinators' notifications again."""
    now = datetime.now(timezone.utc)
    for pip in current_pips(db, period).values():
        if pip.status == PIP_ASSIGNED:
            pip.reminded_at = now
