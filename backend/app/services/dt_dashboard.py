"""The Drive Test dashboard (UEP-45): totals, the month series, where the
pending sits, how long it has waited, and the details panel's drill.

Every figure is counted with the predicates in ``drive_test_analytics`` over
the same scoped work items the rest of the Drive Test pages read
(``DriveTestAnalytics.onair_items``). This module adds no definition of its
own: it only adds the village count, the contractor filter and the as-of cut.

Two rules worth knowing before reading the numbers:

* **Villages** are the هدف villages of each work item (``cpm_columns.
  is_pure_target``), the same rule the Acceptance dashboard counts.
* **Past years** ("as of the end of 1400") rebuild On air, DT done and
  Pending from the launch and DT dates. The status split (Not started,
  Ongoing, Problematic) cannot be rebuilt: CPM overwrites the DT status with
  no date. Agreed with Vahid on 9 Dec 2026: the split is always today's and
  the response says so (``status_today_only``).
* **A contractor account** has no On air: its sites count from the day they
  were assigned to it (``counted_from``), under the same ``on_air`` keys.
"""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Callable, Iterable

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import jalali
from app.models.reference import Contractor, Province
from app.models.workitem import Assignment, Village, WorkItem
from app.services import cpm_columns as C
from app.services import dt_basket
from app.services.data_date import cpm_imported_at
from app.services.drive_test_analytics import (
    AGE_BAND_KEY_BY_LABEL,
    AGE_BANDS,
    ONGOING_STAGE_ORDER,
    STAGE_OTHER,
    DriveTestAnalytics,
    age_band,
    assignment_date,
    dt_done_month,
    effective_contractor_id,
    effective_problem_category,
    is_dt_done,
    is_ongoing,
    is_problematic,
    onair_date,
    own_contractor_id,
    problematic_since,
)
from app.services.monthly_plan import approved_pip_totals

#: The four states, a partition of on air. Done first: a done site is never
#: pending, which is what makes pending = not started + ongoing + problematic.
STATE_DONE, STATE_PROBLEMATIC, STATE_ONGOING, STATE_NOT_STARTED = "dn", "pr", "og", "ns"
PENDING_STATES = (STATE_NOT_STARTED, STATE_ONGOING, STATE_PROBLEMATIC)
STATE_LABELS = {
    STATE_DONE: "Drive-tested",
    STATE_NOT_STARTED: "Not started",
    STATE_ONGOING: "Ongoing",
    STATE_PROBLEMATIC: "Problematic",
}

#: The first year the year picker offers.
FIRST_YEAR = 1397

#: A pending site with no date to start its clock from (see ``wait_start``).
NO_DATE = "no_date"
NO_DATE_LABEL = "No start date"

#: How long a not-started site has been on air: (upper bound in days, key, label).
TIME_ON_AIR_BANDS: tuple[tuple[int | None, str, str], ...] = (
    (30, "lt_1m", "On air < 1 month"),
    (91, "m1_3", "On air 1–3 months"),
    (None, "gt_3m", "On air > 3 months"),
)

#: The period an undated site is counted in: before every column, so it lands
#: in the opening balance (see ``DriveTestDashboard._placed``).
UNDATED = (0, 0)

#: The drill filters the panel may send, in the order a breadcrumb reads.
#: ``year_tested`` and ``dt_month`` narrow DT done to the year or Shamsi month
#: its drive test is dated in, so "DT done in Azar 1405" -- the bar a reader
#: sees on the month chart -- is a selection the panel and its export can hold.
#: ``on_air_month`` does the same for the month a site entered the counts.
DRILL_KEYS = (
    "state", "category", "stage", "time_on_air", "province", "contractor",
    "year_tested", "dt_month", "on_air_month",
)
#: The drill keys that only make sense on drive-tested sites.
DONE_KEYS = frozenset({"year_tested", "dt_month"})
ROOTS = ("onair", "dtdone", "pending")
#: The most sites the details panel names; the site list and the file hold all.
PANEL_SITES = 100

#: The date a site enters the counts by: on air for staff, its assignment for
#: a contractor account.
FROM_ON_AIR, FROM_ASSIGNMENT = "on_air", "assignment"


# ------------------------------------------------------------------ counting
@dataclass
class Tally:
    """A count in sites and villages."""

    sites: int = 0
    villages: int = 0

    def add(self, villages: int) -> None:
        self.sites += 1
        self.villages += villages

    def as_dict(self) -> dict[str, int]:
        return {"sites": self.sites, "villages": self.villages}


@dataclass
class _Buckets:
    """Tallies keyed by any hashable, created on first use."""

    by: dict = field(default_factory=lambda: defaultdict(Tally))

    def add(self, key, villages: int) -> None:
        self.by[key].add(villages)

    def get(self, key) -> Tally:
        return self.by.get(key, Tally())


def state_of(wi: WorkItem) -> str:
    """Which of the four states an on-air site is in today."""
    if is_dt_done(wi):
        return STATE_DONE
    if is_problematic(wi):
        return STATE_PROBLEMATIC
    if is_ongoing(wi):
        return STATE_ONGOING
    return STATE_NOT_STARTED


def wait_start(wi: WorkItem, state: str) -> date | None:
    """When a pending site's clock started, by the state it is in.

    Not started waits from launch, ongoing from its live assignment (the
    existing ongoing clock), problematic from the day its current spell began
    (the existing problematic clock). ``None`` where no date exists: such a
    site is counted apart, never aged from some other date.
    """
    if state == STATE_NOT_STARTED:
        return onair_date(wi)
    if state == STATE_ONGOING:
        return assignment_date(wi)
    return problematic_since(wi)


def wait_band(wi: WorkItem, state: str, today: date) -> str:
    """The age band key a pending site sits in, or :data:`NO_DATE`."""
    label = age_band(wait_start(wi, state), today)
    return NO_DATE if label is None else AGE_BAND_KEY_BY_LABEL[label]


def time_on_air_band(wi: WorkItem, today: date) -> str:
    started = onair_date(wi)
    if started is None:
        return NO_DATE
    days = (today - started).days
    return next(key for bound, key, _ in TIME_ON_AIR_BANDS if bound is None or days <= bound)


def ongoing_stage(wi: WorkItem) -> str:
    return wi.current_stage if wi.current_stage in ONGOING_STAGE_ORDER else STAGE_OTHER


def year_end(year: int) -> date:
    """The last day of Esfand of a Shamsi year."""
    return month_start(year + 1, 1) - timedelta(days=1)


def month_start(year: int, month: int) -> date:
    return jalali.from_shamsi_date(year, month, 1)


def next_month_start(year: int, month: int) -> date:
    return month_start(year + 1, 1) if month == 12 else month_start(year, month + 1)


# ------------------------------------------------------------------ the cut
def assigned_on(wi: WorkItem, contractor_id: int) -> date | None:
    """The day the site first came to this contractor. An assignment recorded
    after the drive test was done dates nothing: it came by the test's day."""
    days = [a.assigned_at.date() for a in wi.assignments if a.contractor_id == contractor_id and a.assigned_at]
    if is_dt_done(wi) and wi.dt_date_gregorian is not None:
        days.append(wi.dt_date_gregorian)
    return min(days, default=None)


@dataclass(frozen=True)
class AsOf:
    """When the totals are read: today, or the end of a past Shamsi year."""

    end: date | None  # None means today

    @classmethod
    def for_year(cls, year: int | None) -> "AsOf":
        current, _ = jalali.current_shamsi_period()
        return cls(None if year is None or year >= current else year_end(year))

    @property
    def is_today(self) -> bool:
        return self.end is None

    def counts(self, came_on: date | None) -> bool:
        """Whether a site that came in on this day is counted by then."""
        return self.end is None or (came_on is not None and came_on <= self.end)

    def done(self, wi: WorkItem) -> bool:
        if not is_dt_done(wi):
            return False
        if self.end is None:
            return True
        return wi.dt_date_gregorian is not None and wi.dt_date_gregorian <= self.end


# ------------------------------------------------------------------ service
class DriveTestDashboard:
    """The dashboard's figures for one caller, province and contractor."""

    def __init__(
        self,
        db: Session,
        user,
        province_id: int | None = None,
        contractor_id: int | None = None,
    ) -> None:
        self._db = db
        self._user = user
        self._province_id = province_id
        # A contractor account always sees its own work only, whatever it asks.
        self._own_id = own_contractor_id(user)
        self._contractor_id = self._own_id if self._own_id is not None else contractor_id
        self._analytics = DriveTestAnalytics(db, user, province_id=province_id)
        self._touched: list[WorkItem] | None = None
        self._items: list[WorkItem] | None = None
        self._villages: dict[int, int] | None = None
        self._today = jalali.tehran_today()

    @property
    def province_id(self) -> int | None:
        return self._province_id

    @property
    def contractor_id(self) -> int | None:
        """The contractor filter in force (always their own for a contractor)."""
        return self._contractor_id

    @property
    def counted_from(self) -> str:
        return FROM_ON_AIR if self._own_id is None else FROM_ASSIGNMENT

    def _came_on(self, wi: WorkItem) -> date | None:
        """The day a site enters the counts (:attr:`counted_from`)."""
        return onair_date(wi) if self._own_id is None else assigned_on(wi, self._own_id)

    def _came_month(self, wi: WorkItem) -> tuple[int, int] | None:
        came_on = self._came_on(wi)
        return None if came_on is None else jalali.to_shamsi(came_on)

    # ---- loading
    def _touched_items(self) -> list[WorkItem]:
        """Scoped on-air work items the contractor filter holds or ever held;
        without one, all of them. The basket needs the ones since moved away."""
        if self._touched is None:
            items = self._analytics.onair_items()
            if self._contractor_id is not None:
                items = [w for w in items if dt_basket.touched(w, self._contractor_id)]
            self._touched = items
        return self._touched

    def items(self) -> list[WorkItem]:
        """Scoped on-air work items, narrowed to the contractor filter."""
        if self._items is None:
            items = self._touched_items()
            if self._contractor_id is not None:
                items = [w for w in items if effective_contractor_id(w) == self._contractor_id]
            self._items = items
        return self._items

    def villages(self, wi: WorkItem) -> int:
        if self._villages is None:
            self._villages = self._load_villages([w.id for w in self._touched_items()])
        return self._villages.get(wi.id, 0)

    def _load_villages(self, ids: list[int]) -> dict[int, int]:
        counts: dict[int, int] = defaultdict(int)
        for start in range(0, len(ids), 5000):
            chunk = ids[start : start + 5000]
            rows = self._db.execute(
                select(Village.work_item_id, Village.target_classification).where(
                    Village.work_item_id.in_(chunk), Village.deleted_at.is_(None)
                )
            )
            for work_item_id, classification in rows:
                if C.is_pure_target(classification):
                    counts[work_item_id] += 1
        return counts

    # ---- summary
    def summary(self, year: int | None) -> dict:
        as_of = AsOf.for_year(year)
        cur_year, cur_month = jalali.current_shamsi_period()
        day = jalali.to_shamsi_date(self._today)[2]
        return {
            "year": year,
            "as_of_today": as_of.is_today,
            "status_today_only": not as_of.is_today,
            "counted_from": self.counted_from,
            "today": {
                "year": cur_year,
                "month": cur_month,
                "day": day,
                "days_in_month": jalali.days_in_month(cur_year, cur_month),
            },
            "totals": self.totals(as_of),
            **self.series(year),
            "pending": self.pending_breakdown(),
            "plan_available": self._province_id is None,
            "data_from": cpm_imported_at(self._db),
        }

    def totals(self, as_of: AsOf) -> dict[str, dict[str, int]]:
        on_air, done = Tally(), Tally()
        states = _Buckets()
        for wi in self.items():
            v = self.villages(wi)
            if as_of.counts(self._came_on(wi)):
                on_air.add(v)
                if as_of.done(wi):
                    done.add(v)
            states.add(state_of(wi), v)
        pending = Tally(on_air.sites - done.sites, on_air.villages - done.villages)
        return {
            "on_air": on_air.as_dict(),
            "dt_done": done.as_dict(),
            "pending": pending.as_dict(),
            "not_started": states.get(STATE_NOT_STARTED).as_dict(),
            "ongoing": states.get(STATE_ONGOING).as_dict(),
            "problematic": states.get(STATE_PROBLEMATIC).as_dict(),
        }

    # ---- series
    def series(self, year: int | None) -> dict:
        """Monthly columns for a year, or one column per year for all years."""
        on_by, done_by, unplaced = self._placed(carry_undated=AsOf.for_year(year).is_today)
        current = jalali.current_shamsi_period()
        if year is None:
            years = list(range(FIRST_YEAR, current[0] + 1))
            columns = [(y, [(y, m) for m in range(1, 13)]) for y in years]
        else:
            years = [year]
            columns = [((year, m), [(year, m)]) for m in range(1, 13)]
        plan = self._plan(years)
        rows, cum_on, cum_done = [], self._before(on_by, columns), self._before(done_by, columns)
        for key, periods in columns:
            row, cum_on, cum_done = self._column(
                key, periods, on_by, done_by, plan, current, cum_on, cum_done
            )
            rows.append({**row, "basket": None})
        if self._contractor_id is not None:
            baskets = self._baskets([periods for _, periods in columns])
            rows = [{**row, "basket": basket} for row, basket in zip(rows, baskets, strict=True)]
        return {"periods": rows, "unplaced": unplaced.as_dict()}

    def _baskets(self, columns: list[list[tuple[int, int]]]) -> list[dict]:
        """The contractor's basket in each column (``dt_basket``)."""
        bounds = [(month_start(*periods[0]), next_month_start(*periods[-1])) for periods in columns]
        books = [{flow: Tally() for flow in dt_basket.FLOWS} for _ in bounds]
        for wi in self._touched_items():
            spans = dt_basket.spans(wi, self._contractor_id, self._today)
            for i, (start, end) in enumerate(bounds):
                for flow in dt_basket.flows(spans, start, end):
                    books[i][flow].add(self.villages(wi))
        return [{flow: tally.as_dict() for flow, tally in book.items()} for book in books]

    def _placed(self, carry_undated: bool = False) -> tuple[_Buckets, _Buckets, Tally]:
        """On air (or assigned) and DT done by month. With ``carry_undated`` (the as-of-today
        views), a site with no such date is put in the opening balance,
        so the open month's pending at end equals the Pending tile."""
        on_by, done_by, unplaced = _Buckets(), _Buckets(), Tally()
        for wi in self.items():
            v = self.villages(wi)
            period = self._came_month(wi)
            if period is None:
                unplaced.add(v)
                if carry_undated:
                    on_by.add(UNDATED, v)
            else:
                on_by.add(period, v)
            if is_dt_done(wi):
                done_period = dt_done_month(wi)
                if done_period is not None:
                    done_by.add(done_period, v)
                elif carry_undated:
                    done_by.add(UNDATED, v)
        return on_by, done_by, unplaced

    @staticmethod
    def _before(buckets: _Buckets, columns: list) -> Tally:
        """Everything placed before the first column: the opening balance."""
        first = columns[0][1][0]
        total = Tally()
        for period, tally in buckets.by.items():
            if period < first:
                total.sites += tally.sites
                total.villages += tally.villages
        return total

    def _column(self, key, periods, on_by, done_by, plan, current, cum_on, cum_done):
        on, done = Tally(), Tally()
        pending_start = Tally(cum_on.sites - cum_done.sites, cum_on.villages - cum_done.villages)
        for period in periods:
            if period > current:
                continue
            for src, dst in ((on_by.get(period), on), (done_by.get(period), done)):
                dst.sites += src.sites
                dst.villages += src.villages
        cum_on = Tally(cum_on.sites + on.sites, cum_on.villages + on.villages)
        cum_done = Tally(cum_done.sites + done.sites, cum_done.villages + done.villages)
        is_year = isinstance(key, int)
        planned = [plan[p] for p in periods if p in plan] if plan is not None else []
        row = {
            "year": key if is_year else key[0],
            "month": None if is_year else key[1],
            "label": str(key) if is_year else f"{jalali.month_name(key[1])} {key[0]}",
            "future": periods[0] > current,
            "is_open": current in periods,
            "on_air": on.as_dict(),
            "dt_done": done.as_dict(),
            "plan": sum(planned) if planned else None,
            "cum_on_air": cum_on.as_dict(),
            "cum_dt_done": cum_done.as_dict(),
            "pending_start": pending_start.as_dict(),
            "pending_end": {
                "sites": cum_on.sites - cum_done.sites,
                "villages": cum_on.villages - cum_done.villages,
            },
        }
        return row, cum_on, cum_done

    def _plan(self, years: list[int]) -> dict[tuple[int, int], int] | None:
        """PIP totals per month. Plans are set per contractor, not province,
        so a province view has no plan to show (``None``)."""
        if self._province_id is not None:
            return None
        return approved_pip_totals(self._db, years, contractor_id=self._contractor_id)

    # ---- where the pending is, and how long it has waited (today)
    def pending_breakdown(self) -> dict:
        states, categories = _Buckets(), _Buckets()
        holders = _Buckets()  # ongoing sites by who has them, None for nobody
        ages = _Buckets()  # (band, state), (band, "pr:<category>"), (band, "og:<contractor>")
        for wi in self.items():
            state = state_of(wi)
            if state == STATE_DONE:
                continue
            v = self.villages(wi)
            band = wait_band(wi, state, self._today)
            states.add(state, v)
            ages.add((band, state), v)
            if state == STATE_PROBLEMATIC:
                category = effective_problem_category(wi)
                categories.add(category, v)
                ages.add((band, f"pr:{category}"), v)
            elif state == STATE_ONGOING:
                holder = effective_contractor_id(wi)
                holders.add(holder, v)
                ages.add((band, f"og:{_key(holder)}"), v)
        return {
            "states": {s: states.get(s).as_dict() for s in PENDING_STATES},
            "categories": _ranked(categories),
            "contractors": self._holder_rows(holders),
            "ages": self._age_rows(ages, categories, holders),
        }

    def _holder_rows(self, holders: _Buckets) -> list[dict]:
        """Who has the ongoing sites, most first."""
        names = self._labels("contractor", list(holders.by))
        rows = [{"id": k, "name": names.get(k, "—"), **t.as_dict()} for k, t in holders.by.items()]
        rows.sort(key=lambda r: (-r["sites"], r["name"]))
        return rows

    @staticmethod
    def _age_rows(ages: _Buckets, categories: _Buckets, holders: _Buckets) -> list[dict]:
        keys = [*PENDING_STATES, *(f"pr:{c}" for c in categories.by), *(f"og:{_key(h)}" for h in holders.by)]
        bands = [(AGE_BAND_KEY_BY_LABEL[label], label) for _, label in AGE_BANDS]
        bands.append((NO_DATE, NO_DATE_LABEL))
        return [
            {
                "key": band,
                "label": label,
                "counts": {k: ages.get((band, k)).as_dict() for k in keys},
            }
            for band, label in bands
        ]

    # ---- the details panel
    def drill(self, year: int | None, root: str, filters: list[tuple[str, str]]) -> dict:
        base = self._drill_base(year, root)
        subset = self._narrow(base, filters)
        parent = self._narrow(base, filters[:-1])
        as_of = AsOf.for_year(year)
        return {
            "root": root,
            "status_today_only": not as_of.is_today,
            "count": self._tally(subset).as_dict(),
            "parent": self._tally(parent).as_dict(),
            "sites": self._panel_sites(subset),
            "sections": self._sections(subset, {k for k, _ in filters}, root),
        }

    def _panel_sites(self, items: list[WorkItem]) -> list[dict]:
        """The first :data:`PANEL_SITES` sites of a selection: pending ones by
        the longest wait, then drive-tested ones by the latest test. A site
        without its date comes last in its part."""
        rows = [self._panel_site(wi) for wi in items]
        rows.sort(key=lambda r: r["site_code"] or "")
        rows.sort(key=_panel_order)
        rows = rows[:PANEL_SITES]
        names = self._names(Province, [r["province_id"] for r in rows])
        return [{**r, "province": names.get(r.pop("province_id"))} for r in rows]

    def _panel_site(self, wi: WorkItem) -> dict:
        state = state_of(wi)
        since = wi.dt_date_gregorian if state == STATE_DONE else wait_start(wi, state)
        return {
            "id": wi.id,
            "site_code": wi.site.site_code if wi.site else None,
            "province_id": wi.site.province_id if wi.site else None,
            "state": state,
            "tested_on": since if state == STATE_DONE else None,
            "days": max((self._today - since).days, 0) if since and state != STATE_DONE else None,
        }

    def drill_items(
        self, year: int | None, root: str, filters: list[tuple[str, str]]
    ) -> list[WorkItem]:
        """The work items behind one panel selection -- the rows its export
        writes. The same two steps :meth:`drill` counts with, so the file
        holds exactly the sites the panel says it does."""
        return self._narrow(self._drill_base(year, root), filters)

    def describe_drill(self, root: str, filters: list[tuple[str, str]]) -> list[str]:
        """The panel's breadcrumb as text, for an export's header block."""
        crumbs = ["Assignment" if root == "onair" and self._own_id is not None else ROOT_LABELS[root]]
        for key, value in filters:
            wanted = None if value == "" else value
            labels = self._labels(key, [_typed(key, wanted)])
            crumbs.append(str(labels.get(_typed(key, wanted), value or "—")))
        return crumbs

    def _drill_base(self, year: int | None, root: str) -> list[WorkItem]:
        as_of = AsOf.for_year(year)
        return [wi for wi in self.items() if as_of.counts(self._came_on(wi)) and _in_root(root, wi, as_of)]

    def _narrow(
        self, items: list[WorkItem], filters: list[tuple[str, str]]
    ) -> list[WorkItem]:
        match = self._matcher()
        return [wi for wi in items if all(match(wi, k, v) for k, v in filters)]

    def _tally(self, items: Iterable[WorkItem]) -> Tally:
        total = Tally()
        for wi in items:
            total.add(self.villages(wi))
        return total

    def _matcher(self) -> Callable[[WorkItem, str, str], bool]:
        getters = self._getters()

        def match(wi: WorkItem, key: str, value: str) -> bool:
            return _key(getters[key](wi)) == value

        return match

    def _getters(self) -> dict[str, Callable[[WorkItem], object]]:
        today = self._today
        return {
            "state": state_of,
            "category": effective_problem_category,
            "stage": ongoing_stage,
            "time_on_air": lambda wi: time_on_air_band(wi, today),
            "province": lambda wi: wi.site.province_id if wi.site else None,
            "contractor": effective_contractor_id,
            "age": lambda wi: wait_band(wi, state_of(wi), today),
            "year_tested": lambda wi: (dt_done_month(wi) or (None,))[0],
            "dt_month": lambda wi: _month_key(dt_done_month(wi)),
            "on_air_month": lambda wi: _month_key(self._came_month(wi)),
        }

    def _sections(self, items: list[WorkItem], used: set[str], root: str = "") -> list[dict]:
        states = {state_of(wi) for wi in items}
        on_air = root == "onair"  # UEP-51: On air is only broken down by province
        specs: list[tuple[str, str, bool]] = []  # (key, title, drillable)
        if "province" not in used:
            specs.append(("province", "By province", True))
        if on_air:
            pass
        elif "state" not in used and len(states) > 1:
            specs.append(("state", "By status", True))
        elif len(states) == 1:
            specs += [
                spec for spec in _single_state_sections(next(iter(states)), used)
                if spec[0] != "time_on_air" or self._own_id is None
            ]
        if items and STATE_DONE not in states:
            specs.append(("age", "How long it has waited", False))
        if not on_air and "contractor" not in used and self._own_id is None:
            specs.append(("contractor", "By contractor", True))
        return [self._section(items, *spec) for spec in specs]

    def _section(self, items: list[WorkItem], key: str, title: str, drillable: bool) -> dict:
        getter = self._getters()[key]
        buckets = _Buckets()
        for wi in items:
            buckets.add(getter(wi), self.villages(wi))
        labels = self._labels(key, list(buckets.by))
        rows = [
            {"key": _key(k), "label": labels.get(k, "—"), **t.as_dict()}
            for k, t in buckets.by.items()
        ]
        rows.sort(key=_section_order(key))
        return {"key": key, "title": title, "drillable": drillable, "rows": rows}

    def _labels(self, key: str, values: list) -> dict:
        if key == "state":
            return STATE_LABELS
        if key == "age":
            return {**{AGE_BAND_KEY_BY_LABEL[l]: l for _, l in AGE_BANDS}, NO_DATE: NO_DATE_LABEL}
        if key == "time_on_air":
            return {**{k: l for _, k, l in TIME_ON_AIR_BANDS}, NO_DATE: "Launch date unknown"}
        if key == "province":
            return self._names(Province, values)
        if key == "contractor":
            return {None: "No contractor", **self._names(Contractor, values)}
        if key == "year_tested":
            return {v: str(v) if v is not None else "No DT date" for v in values}
        if key == "dt_month":
            return {v: _month_label(v) for v in values}
        if key == "on_air_month":
            return {v: _month_label(v, "Assigned" if self._own_id is not None else "On air", "No date") for v in values}
        return {v: str(v) for v in values}

    def _names(self, model, ids: list) -> dict:
        wanted = [i for i in ids if i is not None]
        if not wanted:
            return {}
        rows = self._db.execute(select(model.id, model.name).where(model.id.in_(wanted)))
        return dict(rows.all())

    # ---- filter options
    def contractor_options(self) -> list[dict]:
        return contractor_options(self._db, self._user)


def _panel_order(row: dict) -> tuple:
    is_done = row["state"] == STATE_DONE
    rank = row["tested_on"].toordinal() if row["tested_on"] else row["days"]
    return is_done, rank is None, -(rank or 0)


def contractor_options(db: Session, user, *, dt_only: bool = True) -> list[dict]:
    """The contractors a caller may filter by: their own for a contractor
    account, else every active one. The Drive test dashboard (``dt_only``)
    lists only companies that drive-tested for someone (a CPM DT SC or a drive
    test assignment), plus "Site SC"; Acceptance keeps the full list."""
    stmt = select(Contractor.id, Contractor.name).order_by(Contractor.name)
    own = own_contractor_id(user)
    if own is not None:
        stmt = stmt.where(Contractor.id == own)
    else:
        stmt = stmt.where(Contractor.active.is_(True))
        if dt_only:
            used = select(WorkItem.dt_sc_contractor_id).where(
                WorkItem.dt_sc_contractor_id.is_not(None)
            ).union(select(Assignment.contractor_id))
            stmt = stmt.where(Contractor.id.in_(used))
    return [
        {"id": cid, "name": name}
        for cid, name in db.execute(stmt).all()
        if not C.is_status_word(name) or (dt_only and name == C.SITE_SC)
    ]


ROOT_LABELS = {"onair": "On air", "dtdone": "Drive-tested", "pending": "Pending"}


def _month_key(period: tuple[int, int] | None) -> str | None:
    """``1405-09`` for Azar 1405; the value the panel sends for ``dt_month``."""
    return None if period is None else f"{period[0]}-{period[1]:02d}"


def _month_label(key: str | None, verb: str = "Done", undated: str = "No DT date") -> str:
    if not key:
        return undated
    year, _, month = key.partition("-")
    return f"{verb} in {jalali.month_name(int(month))} {year}"


def _typed(key: str, value: str | None) -> object:
    """A filter value back in the type its getter returns, for label lookup."""
    if value is None or key not in {"province", "contractor", "year_tested"}:
        return value
    return int(value) if value.isdigit() else value


def _key(value: object) -> str:
    """A bucket's key as the panel sends it back: text, empty for none."""
    return "" if value is None else str(value)


def _in_root(root: str, wi: WorkItem, as_of: AsOf) -> bool:
    if root == "dtdone":
        return as_of.done(wi)
    if root == "pending":
        return not as_of.done(wi)
    return True


def _single_state_sections(state: str, used: set[str]) -> list[tuple[str, str, bool]]:
    if state == STATE_DONE:
        # Drillable since the export follows the panel: a reader who opens
        # "1405" must be able to export the 1405 sites, not every done site.
        return [] if used & DONE_KEYS else [("year_tested", "By year tested", True)]
    sub = {
        STATE_PROBLEMATIC: ("category", "By problem category"),
        STATE_NOT_STARTED: ("time_on_air", "By time on air"),
    }.get(state)  # Ongoing has no breakdown of its own (UEP-51)
    return [] if sub is None or sub[0] in used else [(sub[0], sub[1], True)]


def _ranked(buckets: _Buckets) -> list[dict]:
    rows = [{"name": k, **t.as_dict()} for k, t in buckets.by.items()]
    rows.sort(key=lambda r: (-r["sites"], r["name"]))
    return rows


def _section_order(key: str) -> Callable[[dict], tuple]:
    """Ordered scales keep their order; everything else is largest first."""
    fixed = {
        "state": [STATE_DONE, *PENDING_STATES],
        "age": [*(AGE_BAND_KEY_BY_LABEL[l] for _, l in AGE_BANDS), NO_DATE],
        "time_on_air": [*(k for _, k, _ in TIME_ON_AIR_BANDS), NO_DATE],
    }
    if key in fixed:
        order = fixed[key]
        return lambda r: (order.index(r["key"]) if r["key"] in order else len(order),)
    if key == "year_tested":
        return lambda r: (r["key"] == "", -int(r["key"] or 0))
    return lambda r: (-r["sites"], r["label"])
