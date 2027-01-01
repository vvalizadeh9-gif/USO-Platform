"""Insights > Ranking (UEP-79): what each league counts, in one period.

One list of :class:`Item` -- a site for Drive test, a drive-tested village for
the approvals -- stands behind the board, the person panel and both Excel
files, so they cannot disagree. The rule that turns the counts into grades and
places is :mod:`ranking_grade`.

* **All to date** is measured against the person's own list by the end of the
  month: sites that are due, or drive-tested villages. A site is due once it is
  tested or its ``dt_test`` SLA has passed; one without an assignment date (CPM
  only) is due at once.
* **One month** and **Year to date** are measured against the approved monthly
  plan (PIP); the open month by today. A coordinator or regional manager
  carries each contractor's plan by their share of its list.
* Work without a date counts in All to date only.
* Work goes to its **current** owner, also in past months (UEP-17).
"""
from __future__ import annotations

from collections import Counter, defaultdict
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date
from fractions import Fraction

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import jalali
from app.models.monthly_plan import STREAM_ACCEPTANCE, STREAM_CRA, STREAM_DT, STREAM_ICT
from app.models.reference import Contractor
from app.services import dt_universe, kpi, sla_policy
from app.services.acceptance_progress import expected_today
from app.services.monthly_plan import approved_pip_in_force
from app.services.performance import facts as F
from app.services.performance import ranking_grade as G
from app.services.performance.ownership import Ownership
from app.services.performance.ranking import GROUPS, _assigned_day, _members, _owners

WORK_DT, WORK_ICT, WORK_CRA, WORK_BOTH = "dt", "ict", "cra", "both"
STREAMS = {WORK_DT: STREAM_DT, WORK_ICT: STREAM_ICT, WORK_CRA: STREAM_CRA, WORK_BOTH: STREAM_ACCEPTANCE}
CONTRACTOR = "contractor"
#: The first year the month list offers (lib/shamsi.js FIRST_SHAMSI_YEAR).
FIRST_YEAR = 1398

Month = tuple[int, int]


# ----- The period -------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class Period:
    """One month, the year to that month, or everything to its end."""

    span: str
    year: int
    month: int
    today: date

    @property
    def by_plan(self) -> bool:
        return self.span != G.SPAN_ALL

    @property
    def is_open(self) -> bool:
        return (self.year, self.month) == jalali.to_shamsi(self.today)

    @property
    def months(self) -> list[Month]:
        """The months whose plans are summed."""
        first = 1 if self.span == G.SPAN_YEAR else self.month
        return [(self.year, m) for m in range(first, self.month + 1)]

    @property
    def start(self) -> date | None:
        return jalali.from_shamsi_date(*self.months[0], 1) if self.by_plan else None

    @property
    def end(self) -> date:
        last = jalali.from_shamsi_date(self.year, self.month, jalali.days_in_month(self.year, self.month))
        return min(last, self.today)

    def before(self, first: Month | None) -> Period | None:
        """The same view one month earlier. None for Farvardin in Year to
        date, and when the work's first dated month (``first``) is later."""
        if self.span == G.SPAN_YEAR and self.month == 1:
            return None
        year, month = jalali.previous_period(self.year, self.month)
        if first is None or (year, month) < first:
            return None
        return Period(self.span, year, month, self.today)


def parse_period(span: str, year: int | None, month: int | None) -> Period:
    today = jalali.tehran_today()
    now = jalali.to_shamsi(today)
    year, month = year or now[0], now[1] if month is None else month
    if span not in G.SPANS:
        raise HTTPException(422, f"span must be one of {', '.join(G.SPANS)}")
    if year < FIRST_YEAR or not 1 <= month <= 12:
        raise HTTPException(422, f"month must be 1 to 12 and year {FIRST_YEAR} or later")
    if (year, month) > now:
        raise HTTPException(422, "The month has not started yet")
    return Period(span, year, month, today)


# ----- What is counted ----------------------------------------------------------


@dataclass(frozen=True, slots=True)
class Item:
    """One site (Drive test) or drive-tested village (approvals)."""

    entity: F.SiteNow | F.VillageNow
    done: bool
    #: When it was done; None when not done, or done without a date.
    day: date | None
    #: When it came on the list: assigned (site) or drive-tested (village).
    listed: date | None
    who: dict[str, str | None]

    @property
    def site(self) -> F.SiteNow:
        return self.entity.site if isinstance(self.entity, F.VillageNow) else self.entity


def approval_of(village: F.VillageNow, work: str) -> tuple[bool, date | None]:
    return {
        WORK_ICT: (village.ict, village.ict_day),
        WORK_CRA: (village.cra, village.cra_day),
        WORK_BOTH: (village.fully, village.fully_day),
    }[work]


def _items(work: str, facts: F.Facts, assigned: dict[int, date | None], who) -> list[Item]:
    if work == WORK_DT:
        return [Item(s, s.dt_done, s.dt_day, assigned[s.id], who(s)) for s in facts.sites if s.contractor]
    return [Item(v, *approval_of(v, work), v.site.dt_day, who(v)) for v in facts.villages if v.site.dt_done]


@dataclass(frozen=True, slots=True)
class Count:
    """Which items count in one period. ``sla_days`` is None for villages:
    they are due as soon as they are drive-tested."""

    period: Period
    sla_days: int | None

    def finished(self, item: Item) -> bool:
        """Done by the end of the period. Without a date: since it came on the
        list, so an approval never counts before its drive test."""
        day = item.day or item.listed
        return item.done and (day is None or day <= self.period.end)

    def is_done(self, item: Item) -> bool:
        if not self.period.by_plan:
            return self.finished(item)
        return self.finished(item) and item.day is not None and item.day >= self.period.start

    def on_list(self, item: Item) -> bool:
        return self.finished(item) or item.listed is None or item.listed <= self.period.end

    def is_early(self, item: Item) -> bool:
        """On the list, not tested, and its SLA has not passed."""
        return (self.sla_days is not None and item.listed is not None and self.on_list(item)
                and not self.finished(item) and (self.period.end - item.listed).days <= self.sla_days)

    def counts(self, item: Item) -> bool:
        """In the number people see: what was done and, in All to date, what
        should have been."""
        if self.period.by_plan:
            return self.is_done(item)
        return self.on_list(item) and not self.is_early(item)


# ----- The plan -----------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class MonthPlan:
    """The approved plans of one month by contractor: whole, and by today."""

    whole: dict[str, int]
    by_today: dict[str, int]


def _month_plans(db: Session, work: str, period: Period) -> list[MonthPlan]:
    names = dict(db.execute(select(Contractor.id, Contractor.name)).all())
    now, day = jalali.to_shamsi(period.today), jalali.to_shamsi_date(period.today)[2]
    out = []
    for month in period.months:
        whole = {names[cid]: count for cid, count in
                 approved_pip_in_force(db, *month, STREAMS[work]).items() if cid in names}
        pace = {"current": month == now, "future": False, "day": day, "days": jalali.days_in_month(*month)}
        out.append(MonthPlan(whole, {name: expected_today(n, **pace) for name, n in whole.items()}))
    return out


#: contractor -> the part of its plan a person carries.
Shares = dict[str, Fraction]


def _shares(items: list[Item], count: Count, group: str) -> dict[str, Shares]:
    """A coordinator's or regional manager's part of each contractor's list."""
    listed = [i for i in items if i.site.contractor and count.on_list(i)]
    size = Counter(i.site.contractor for i in listed)
    held: dict[str, Counter] = defaultdict(Counter)
    for item in listed:
        if (name := item.who[group]) is not None:
            held[name][item.site.contractor] += 1
    return {name: {c: Fraction(n, size[c]) for c, n in part.items()} for name, part in held.items()}


def _plan_base(plans: list[MonthPlan], shares: Shares) -> tuple[G.Base, int]:
    """The base a person's share of the plans makes, rounded once, and the
    months in which nobody on their list had an approved plan."""
    missing = sum(1 for p in plans if not p.whole.keys() & shares.keys())

    def total(which: str) -> int:
        return G.half_up(sum((getattr(p, which).get(c, 0) * part for p in plans for c, part in shares.items()),
                             Fraction(0)))

    if missing == len(plans):
        return G.Base(None, 0), missing
    return G.Base(total("by_today"), total("whole")), missing


# ----- The board ------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class Person:
    standing: G.Standing
    early: int
    months_without_plan: int


@dataclass
class Board:
    """One work and period, with the items behind every number."""

    work: str
    period: Period
    before: Period | None
    first: Month
    items: list[Item]
    count: Count
    leagues: dict[str, list[Person]]
    #: group -> name -> place by grade one month earlier.
    places_before: dict[str, dict[str, int]]
    facts: F.Facts
    assigned: dict[int, date | None]
    codes: dict[int, str | None]
    #: group -> name -> work -> grade (None without one): all four works.
    grades: dict[str, dict[str, dict[str, str | None]]]

    @property
    def counted(self) -> list[Item]:
        return [i for i in self.items if self.count.counts(i)]

    def items_of(self, group: str, person: str) -> list[Item]:
        return [i for i in self.counted if i.who[group] == person]


def _league(group: str, items: list[Item], count: Count, names: list[str],
            plans: list[MonthPlan]) -> list[Person]:
    done, base, early = Counter(), Counter(), Counter()
    for item in items:
        name = item.who[group]
        done[name] += count.is_done(item)
        base[name] += count.counts(item)
        early[name] += count.is_early(item)
    by_plan = count.period.by_plan
    shares = _shares(items, count, group) if by_plan and group != CONTRACTOR else {}

    def person(name: str) -> Person:
        if not by_plan:
            own = G.Base(base[name], base[name])
            return Person(G.stand(name, done[name], own, count.period.span), early[name], 0)
        carried = {name: Fraction(1)} if group == CONTRACTOR else shares.get(name, {})
        own, missing = _plan_base(plans, carried)
        return Person(G.stand(name, done[name], own, count.period.span), 0, missing)

    return [person(name) for name in names]


def _first_month(days: Iterable[date | None]) -> Month | None:
    """The first month with data; a date before :data:`FIRST_YEAR` is a typing
    mistake and must not open years of empty months."""
    known = [d for d in days if d is not None and d >= jalali.from_shamsi_date(FIRST_YEAR, 1, 1)]
    return jalali.to_shamsi(min(known)) if known else None


def _all_days(facts: F.Facts) -> Iterable[date | None]:
    yield from (s.dt_day for s in facts.sites)
    for village in facts.villages:
        yield village.ict_day
        yield village.cra_day


def build(db: Session, work: str, period: Period) -> Board:
    if work not in STREAMS:
        raise HTTPException(422, f"work must be one of {', '.join(STREAMS)}")
    rows = dt_universe.load_all(db)
    facts = F.load(db, rows)
    assigned = {r.id: _assigned_day(r) for r in rows}
    who = _owners(Ownership.load(db))
    items = _items(work, facts, assigned, who)
    dt_days = sla_policy.get_all(db)["dt_test"]
    sla_days = dt_days if work == WORK_DT else None
    before = period.before(_first_month(i.day for i in items))
    members = _members(db)
    names = {g: sorted({*members[g], *(i.who[g] for i in items if i.who[g])}, key=str.casefold) for g in GROUPS}

    def leagues(of: Period) -> dict[str, list[Person]]:
        plans = _month_plans(db, work, of) if of.by_plan else []
        return {g: _league(g, items, Count(of, sla_days), names[g], plans) for g in GROUPS}

    def grades(now: dict[str, list[Person]]) -> dict[str, dict[str, dict[str, str | None]]]:
        """Everybody's grade in all four works, in the same period."""
        found: dict = {g: {name: dict.fromkeys(STREAMS) for name in names[g]} for g in GROUPS}
        for one in STREAMS:
            if one == work:
                people_of = now
            else:
                theirs = _items(one, facts, assigned, who)
                plans = _month_plans(db, one, period) if period.by_plan else []
                count = Count(period, dt_days if one == WORK_DT else None)
                people_of = {g: _league(g, theirs, count, names[g], plans) for g in GROUPS}
            for g, people in people_of.items():
                for p in people:
                    found[g][p.standing.name][one] = p.standing.grade
        return found

    now = leagues(period)
    earlier = leagues(before) if before else {}
    return Board(
        work=work, period=period, before=before,
        first=_first_month(_all_days(facts)) or (period.year, period.month),
        items=items, count=Count(period, sla_days), leagues=now,
        places_before={g: G.places([p.standing for p in people], G.BY_GRADE) for g, people in earlier.items()},
        facts=facts, assigned=assigned,
        codes={r.id: r.site.site_code if r.site else None for r in rows},
        grades=grades(now),
    )


# ----- Payloads -------------------------------------------------------------------


def league_rows(board: Board, group: str) -> list[dict]:
    """The league as the page and the file show it, largest quantity first."""
    people = board.leagues[group]
    standings = [p.standing for p in people]
    ranked = {by: G.places(standings, by) for by in (G.BY_QTY, G.BY_PCT, G.BY_GRADE)}
    before = board.places_before.get(group, {})
    rows = [{
        "name": (s := p.standing).name, "qty": s.qty, "base": s.base, "pct": s.pct,
        "grade": s.grade, "reason": s.reason, "early": p.early,
        "months_without_plan": p.months_without_plan,
        "places": {**{by: place.get(s.name) for by, place in ranked.items()}, "grade_before": before.get(s.name)},
        "to_next": G.to_next(s), "grades": board.grades[group][s.name],
    } for p in people]
    return sorted(rows, key=lambda r: r["places"][G.BY_QTY])


def _month_dict(month: Month) -> dict:
    return {"year": month[0], "month": month[1]}


def payload(board: Board) -> dict:
    period, before = board.period, board.before
    return {
        "work": board.work, "span": period.span, "year": period.year, "month": period.month,
        "from": period.start.isoformat() if period.start else None, "to": period.end.isoformat(),
        "is_open": period.is_open, "first": _month_dict(board.first), "open": _month_dict(jalali.to_shamsi(period.today)),
        "before": _month_dict((before.year, before.month)) if before else None,
        "limits": G.limits(),
        "groups": {g: league_rows(board, g) for g in GROUPS},
    }


def find_person(board: Board, group: str, person: str) -> str:
    """The person's name as the board writes it; 422 for anybody else."""
    if group not in GROUPS:
        raise HTTPException(422, f"group must be one of {', '.join(GROUPS)}")
    wanted = person.casefold()
    for one in board.leagues[group]:
        if one.standing.name.casefold() == wanted:
            return one.standing.name
    raise HTTPException(422, "This person is not in the league")


def person_payload(board: Board, group: str, person: str) -> dict:
    """What the person's quantity and, in All to date, base are made of. A
    plan has no provinces, so there ``base`` is None."""
    name = find_person(board, group, person)
    done, base = Counter(), Counter()
    for item in board.items_of(group, name):
        province = kpi.province_label(item.site.province_fa)
        done[province] += board.count.is_done(item)
        base[province] += 1
    by_plan = board.period.by_plan
    return {
        "group": group, "person": name,
        "provinces": [{"name": p, "qty": done[p], "base": None if by_plan else n}
                      for p, n in sorted(base.items(), key=lambda e: (-e[1], e[0]))],
    }
