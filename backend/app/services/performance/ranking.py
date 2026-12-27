"""The Ranking tab: a live league of peers (UEP-44).

Contractors are ranked against contractors, coordinators against coordinators
and regional managers against regional managers. Everything the board shows
is a fold of one list of :class:`Credit` -- *one site or village credited to
one item from one step to another* -- so the board, the drill list and its
Excel file cannot disagree: the drill filters the very credits the board
counted.

Nothing is defined here that Roles Performance already defines. The universe
is :func:`facts.load` (the same target villages Status uses); DT done includes
CPM-imported Done sites; the approvals are the same flags Area and Status
count. Ownership is the *current* assignment (``Ownership.owner`` with no
day), so past results move with a reassigned region or province (UEP-17).

======  ========================================  ===========================
Item    Counts                                    Dated by
======  ========================================  ===========================
dt      sites whose DT is done                    DT done date
ot      DT done within the SLA of the assignment  DT done date
ict     villages ICT approved                     approval date
cra     villages CRA approved                     approval date
both    villages approved by both                 the later approval date
rej     recorded rejection decisions              the decision date
======  ========================================  ===========================

Time is cut into steps (weeks of up to 13, otherwise Shamsi months) and every
value is cumulative: a step shows the total up to its end. An undated row (CPM
import with no date) counts from the first step in **Total** and is left out
of a custom period.
"""
from __future__ import annotations

from bisect import bisect_left
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, timedelta

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import jalali
from app.models.acceptance_case import EVENT_CORRECTED, EVENT_REJECTED, AcceptanceCase, AcceptanceCaseEvent
from app.models.reference import Contractor
from app.services import dt_universe, kpi, sla_policy
from app.services.performance import facts as F
from app.services.performance import ranking_rules as R
from app.services.performance.ownership import UNATTRIBUTED, Ownership
from app.services.performance.periods import tehran_day
from app.services.performance.status import village_names

GROUPS = ("contractor", "coordinator", "regional_manager")
GROUP_LENS = {
    "contractor": kpi.LENS_CONTRACTOR,
    "coordinator": kpi.LENS_COORDINATOR,
    "regional_manager": kpi.LENS_RM,
}
TECHS = ("ict", "cra", "both")
MODES = ("points", "approvals")
MAX_WEEK_STEPS = 13
REMAINING = "rem_"
_PERSIAN = str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹")


@dataclass(frozen=True, slots=True)
class Raw:
    """A credit with dates, before the steps exist."""

    key: str
    day: date | None
    entity: F.SiteNow | F.VillageNow
    authority: str | None = None
    #: Remaining only: the day it was approved, which ends it.
    stop: date | None = None


@dataclass(frozen=True, slots=True)
class Credit:
    key: str
    start: int
    until: int
    entity: F.SiteNow | F.VillageNow
    authority: str | None
    who: dict[str, str | None]


# ----- Steps ----------------------------------------------------------------


@dataclass(frozen=True)
class Step:
    label: str
    start: date
    end: date


class Timeline:
    """The period, its steps, and which step a day falls in."""

    def __init__(self, steps: list[Step], total: bool) -> None:
        self.steps = steps
        self.total = total
        self.start, self.end = steps[0].start, steps[-1].end
        self._ends = [s.end for s in steps]

    @property
    def n(self) -> int:
        return len(self.steps)

    def slot(self, day: date | None) -> int | None:
        """The first step a dated event counts in; None when it is outside the
        period. Undated: from the first step in Total, left out otherwise."""
        if day is None or day < self.start:
            return 0 if self.total else None
        return None if day > self.end else bisect_left(self._ends, day)

    def stop_slot(self, day: date) -> int:
        """The step an approval ends a remaining credit (n: never within)."""
        if day < self.start:
            return 0
        return self.n if day > self.end else bisect_left(self._ends, day)


def _saturday(day: date) -> date:
    return day - timedelta(days=(day.weekday() + 2) % 7)


def _week_steps(start: date, end: date) -> list[Step]:
    steps, week = [], _saturday(start)
    while week <= end:
        steps.append(Step(f"W{len(steps) + 1}", max(week, start), min(week + timedelta(days=6), end)))
        week += timedelta(days=7)
    return steps


def _month_steps(start: date, end: date) -> list[Step]:
    steps = []
    year, month, _ = jalali.to_shamsi_date(start)
    while True:
        first = jalali.from_shamsi_date(year, month, 1)
        last = jalali.from_shamsi_date(year, month, jalali.days_in_month(year, month))
        if first > end:
            return steps
        label = f"{jalali.month_name(month)} {str(year).translate(_PERSIAN)}"
        steps.append(Step(label, max(first, start), min(last, end)))
        year, month = jalali.next_period(year, month)


def build_steps(start: date, end: date) -> list[Step]:
    """Weeks (Saturday first) up to 13 of them, otherwise Shamsi months."""
    weeks = _week_steps(start, end)
    return weeks if len(weeks) <= MAX_WEEK_STEPS else _month_steps(start, end)


def parse_period(frm: date | None, to: date | None) -> tuple[date, date] | None:
    """The custom period, or None for Total."""
    if frm is None and to is None:
        return None
    if frm is None or to is None or frm > to:
        raise HTTPException(422, "Give both from and to, with from on or before to")
    return frm, to


# ----- Credits --------------------------------------------------------------


def _assigned_day(row) -> date | None:
    """The day the live assignment (else the latest) was made."""
    mine = [a for a in row.assignments if a.assigned_at is not None]
    if not mine:
        return None
    chosen = next((a for a in mine if a.is_active), None) or max(mine, key=lambda a: a.assigned_at)
    return tehran_day(chosen.assigned_at)


def _on_time(site: F.SiteNow, row, sla_days: int) -> bool:
    """DT finished within the SLA, from the assignment to DT done. A site with
    no in-app assignment (CPM only) is neither on time nor late."""
    assigned = _assigned_day(row)
    return assigned is not None and site.dt_day is not None and (site.dt_day - assigned).days <= sla_days


def _site_raws(facts: F.Facts, rows: dict, sla_days: int):
    for site in facts.sites:
        if not site.dt_done:
            continue
        yield Raw("dt", site.dt_day, site)
        if _on_time(site, rows[site.id], sla_days):
            yield Raw("ot", site.dt_day, site)


def _village_raws(village: F.VillageNow):
    if village.ict:
        yield Raw("ict", village.ict_day, village)
    if village.cra:
        yield Raw("cra", village.cra_day, village)
    if village.fully:
        yield Raw("both", village.fully_day, village)
    if not village.site.dt_done:
        return
    for tech, approved, day in (
        ("ict", village.ict, village.ict_day),
        ("cra", village.cra, village.cra_day),
        ("both", village.fully, village.fully_day),
    ):
        if not approved:
            yield Raw(REMAINING + tech, village.site.dt_day, village)
        elif day is not None:
            yield Raw(REMAINING + tech, village.site.dt_day, village, stop=day)


def _rejections(db: Session, villages: dict[int, F.VillageNow]):
    """Every recorded ICT or CRA rejection decision. VERIFY (UEP-44 4.1): the
    case history is append-only and keeps each ``rejected`` event, so each is
    counted, dated by when it was recorded. UEP-104: a result corrected to
    approved was never a rejection, and one corrected to rejected is."""
    rows = db.execute(
        select(AcceptanceCase.village_id, AcceptanceCase.authority, AcceptanceCaseEvent.kind,
               AcceptanceCaseEvent.created_at, AcceptanceCaseEvent.meta)
        .join(AcceptanceCase, AcceptanceCase.id == AcceptanceCaseEvent.case_id)
        .where(AcceptanceCaseEvent.kind.in_((EVENT_REJECTED, EVENT_CORRECTED)))
        .order_by(AcceptanceCaseEvent.id)
    ).all()
    # What each corrected result is now, by its latest correction.
    corrected = {meta["corrected_filing"]: (meta["result"], village_id, authority, at)
                 for village_id, authority, kind, at, meta in rows if kind == EVENT_CORRECTED}
    # A rejection that came with a CPM file names no filing, only its village.
    from_cpm = {(village_id, authority) for filing, (_result, village_id, authority, _at) in corrected.items()
                if filing < 0}
    decided = [(village_id, authority, at) for village_id, authority, kind, at, meta in rows
               if kind == EVENT_REJECTED and (meta or {}).get("submission_id") not in corrected
               and not ("backfill" in (meta or {}) and (village_id, authority) in from_cpm)]
    decided += [rest for result, *rest in corrected.values() if result == "rejected"]
    for village_id, authority, at in decided:
        village = villages.get(village_id)
        if village is not None:
            yield Raw("rej", tehran_day(at), village, authority)


def _raws(db: Session, facts: F.Facts, rows: dict) -> list[Raw]:
    sla_days = sla_policy.get_all(db)["dt_test"]
    raws = list(_site_raws(facts, rows, sla_days))
    for village in facts.villages:
        raws.extend(_village_raws(village))
    raws.extend(_rejections(db, {v.id: v for v in facts.villages}))
    return raws


def _timeline(raws: list[Raw], period: tuple[date, date] | None, today: date) -> Timeline:
    if period is not None:
        return Timeline(build_steps(*period), total=False)
    days = [r.day for r in raws if r.day is not None]
    start = min(days) if days else today
    return Timeline(build_steps(start, max(today, start)), total=True)


def _credit(raw: Raw, line: Timeline, who) -> Credit | None:
    start = line.slot(raw.day)
    if start is None:
        return None
    until = line.n if raw.stop is None else line.stop_slot(raw.stop)
    if until <= start:
        return None
    return Credit(raw.key, start, until, raw.entity, raw.authority, who(raw.entity))


def _owners(ownership: Ownership):
    cache: dict[tuple, dict] = {}

    def who(entity) -> dict[str, str | None]:
        site = entity.site if isinstance(entity, F.VillageNow) else entity
        key = (site.province_fa, site.contractor)
        if key not in cache:
            cache[key] = {
                g: _named(ownership.owner(GROUP_LENS[g], site.province_fa, site.contractor, None))
                for g in GROUPS
            }
        return cache[key]

    return who


def _named(name: str) -> str | None:
    return None if name == UNATTRIBUTED else name


@dataclass
class Ledger:
    line: Timeline
    credits: list[Credit]
    rows: dict
    members: dict[str, list[str]]


def ledger(db: Session, period: tuple[date, date] | None) -> Ledger:
    rows = {r.id: r for r in dt_universe.load_all(db)}
    facts = F.load(db, list(rows.values()))
    raws = _raws(db, facts, rows)
    line = _timeline(raws, period, jalali.tehran_today())
    who = _owners(Ownership.load(db))
    credits = [c for r in raws if (c := _credit(r, line, who)) is not None]
    return Ledger(line, credits, rows, _members(db))


def _members(db: Session) -> dict[str, list[str]]:
    contractors = db.execute(
        select(Contractor.name).where(
            Contractor.type == "drive_test", Contractor.active.is_(True),
            Contractor.show_in_dt.is_(True),
        )
    ).scalars()
    return {
        "contractor": list(contractors),
        "coordinator": kpi.lens_options(db, kpi.LENS_COORDINATOR),
        "regional_manager": kpi.lens_options(db, kpi.LENS_RM),
    }


# ----- Payload --------------------------------------------------------------

ITEM_KEYS = R.ITEM_KEYS
APPROVAL_KEYS = TECHS


def _series(credits: list[Credit], n: int) -> list[int]:
    """Cumulative count at each step."""
    delta = [0] * (n + 1)
    for c in credits:
        delta[c.start] += 1
        delta[c.until] -= 1
    out, running = [], 0
    for step in range(n):
        running += delta[step]
        out.append(running)
    return out


def _people(led: Ledger, group: str) -> list[dict]:
    by_person: dict[str, dict[str, list[Credit]]] = defaultdict(lambda: defaultdict(list))
    for c in led.credits:
        if (name := c.who[group]) is not None:
            by_person[name][c.key].append(c)
    names = sorted({*led.members[group], *by_person}, key=str.casefold)
    n = led.line.n

    def counts(name: str, keys) -> dict[str, list[int]]:
        return {k: _series(by_person[name].get(k, []), n) for k in keys}

    return [
        {
            "id": name, "name": name, "initial": name[:1].upper(),
            "counts": counts(name, ITEM_KEYS),
            "approved": counts(name, TECHS),
            "remaining": {t: _series(by_person[name].get(REMAINING + t, []), n) for t in TECHS},
        }
        for name in names
    ]


def payload(db: Session, user, frm: date | None, to: date | None) -> dict:
    led = ledger(db, parse_period(frm, to))
    return {
        "steps": [{"label": s.label, "start": s.start.isoformat(), "end": s.end.isoformat()}
                  for s in led.line.steps],
        "total": led.line.total,
        "groups": {g: _people(led, g) for g in GROUPS},
        "rules": [{k: r[k] for k in ("item_key", "points", "enabled")} for r in R.get(db)],
        "can_edit_rules": R.can_edit(user),
    }


# ----- Drill ----------------------------------------------------------------

ITEM_LABELS = {i.key: i.label for i in R.ITEMS}


def _wanted_keys(db: Session, mode: str, item: str | None, tech: str, show: str) -> list[str]:
    if mode == "approvals":
        if tech not in TECHS or show not in ("approved", "remaining"):
            raise HTTPException(422, "tech must be ict, cra or both; show approved or remaining")
        return [tech if show == "approved" else REMAINING + tech]
    if item is not None:
        if item not in ITEM_KEYS:
            raise HTTPException(422, f"item must be one of {', '.join(ITEM_KEYS)}")
        return [item]
    on = R.enabled_keys(R.get(db))
    return [k for k in ITEM_KEYS if k in on]


def _state(credit: Credit, mode: str) -> str:
    if mode == "approvals":
        return "Remaining" if credit.key.startswith(REMAINING) else "Approved"
    label = ITEM_LABELS[credit.key]
    return f"{label} · {credit.authority}" if credit.authority else label


def _site_of(entity) -> F.SiteNow:
    return entity.site if isinstance(entity, F.VillageNow) else entity


def _item(led: Ledger, credit: Credit, names: dict, mode: str) -> dict:
    entity = credit.entity
    village = entity if isinstance(entity, F.VillageNow) else None
    site = _site_of(entity)
    code, vname = names.get(village.id, (None, None)) if village else (None, None)
    return {
        "site_id": led.rows[site.id].site.site_code, "village_id": code, "village_name": vname,
        "province": site.province_fa, "contractor": site.contractor,
        "state": _state(credit, mode), "days": None,
    }


def drill(db: Session, group: str, person: str, step: int, mode: str, item: str | None,
          tech: str, show: str, period: tuple[date, date] | None, limit: int | None = None) -> dict:
    """The sites and villages behind one person's value at one step. ``total``
    is the number clicked: in Points the count per item, summed."""
    if group not in GROUPS or mode not in MODES:
        raise HTTPException(422, "group or mode is not one of the known values")
    keys = _wanted_keys(db, mode, item, tech, show)
    led = ledger(db, period)
    if not 0 <= step < led.line.n:
        raise HTTPException(422, "step is outside the period")
    wanted = person.casefold()
    picked = sorted(
        (c for c in led.credits
         if c.key in keys and c.start <= step < c.until and (c.who[group] or "").casefold() == wanted),
        key=lambda c: (keys.index(c.key), led.rows[_site_of(c.entity).id].site.site_code or "", c.entity.id),
    )
    names = village_names(db, [c.entity.id for c in picked if isinstance(c.entity, F.VillageNow)])
    items = [_item(led, c, names, mode) for c in picked]
    villages = {c.entity.id for c in picked if isinstance(c.entity, F.VillageNow)}
    sites = {_site_of(c.entity).id for c in picked}
    return {
        "unit": "villages", "total": len(items), "villages": len(villages), "sites": len(sites),
        "items": items if limit is None else items[:limit],
    }
