"""The budget rules (UEP-92). Plain values in and out; money in whole rial.

A *job* is one site and one site type. The rules, in the words of the page:

* A job costs its price book row plus its extra cost.
* The sites that waited use a year's budget first, then the sites of the year,
  the oldest on-air date first.
* What does not fit goes back into the free budget of the year before, at its
  own price. The rest moves to the next year, at its old price or at the price
  book in force on the first day of that year, and never gets cheaper.
* Assigned counts in the year of assignment. Used, Drive test, Accepted and
  Depreciated count in the year whose budget covers the site.
"""
from __future__ import annotations

from bisect import bisect_right
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date

STEPS = ("asg", "air", "dt", "ok", "dep")
MAX_VILLAGES = 3


@dataclass
class Job:
    id: int
    site_type: str
    technology: str
    villages: int
    province: str | None
    assigned: date | None
    on_air: date | None
    assigned_year: int | None
    year: int | None
    extra: int = 0
    tested: bool = False
    accepted: bool = False
    #: On ICT's list. ``listed`` is ICT's amount, None when the list has none.
    depreciated: bool = False
    listed: int | None = None
    price: int = 0

    @property
    def due(self) -> int:
        return self.price + self.extra

    def amount(self, step: str) -> tuple[int, int] | None:
        """(whole, extra part) of this job in a step, or None when not there."""
        if step == "asg":
            return self.due, self.extra
        if self.year is None or (step == "dt" and not self.tested) or (step in ("ok", "dep") and not self.accepted):
            return None
        if step == "dep":
            if not self.depreciated:
                return None
            if self.listed is not None:  # the site cost is settled first
                return self.listed, min(self.extra, max(0, self.listed - self.price))
        return self.due, self.extra


class PriceBook:
    """``rows`` are ``(resolution, first day, site type, technology, (1, 2, 3 villages))``."""

    def __init__(self, rows):
        self._prices = {(r, kind, tech): prices for r, _, kind, tech, prices in rows}
        starts = sorted({(day, r) for r, day, *_ in rows})
        self._days, self._resolutions = [d for d, _ in starts], [r for _, r in starts]

    def resolution(self, day: date | None) -> int | None:
        """The one in force on a day. Days before the first use the first."""
        if day is None or not self._days:
            return None
        return self._resolutions[max(0, bisect_right(self._days, day) - 1)]

    def price(self, job: Job, day: date | None) -> int | None:
        prices = self._prices.get((self.resolution(day), job.site_type, job.technology))
        return prices[min(max(job.villages, 1), MAX_VILLAGES) - 1] if prices else None


@dataclass
class Waiting:
    job: Job
    cost: int


def _cost(items) -> int:
    return sum(w.cost for w in items)


def fill(jobs: list[Job], budget: dict[int, int], years: list[int],
         new_price: Callable[[Job, int], int | None] | None) -> tuple[list[dict], dict[int, tuple[int, int]]]:
    """The account of each year, and ``job id -> (year that pays, cost)``.
    ``new_price`` prices a moved job in its new year; None keeps the price."""
    of_year: dict[int, list[Job]] = {y: [] for y in years}
    for job in jobs:
        if job.year in of_year:
            of_year[job.year].append(job)
    homes: dict[int, tuple[int, int]] = {}
    rows: list[dict] = []
    queue: list[Waiting] = []
    for year in years:
        fresh = sorted(of_year[year], key=lambda j: (j.on_air, j.id))
        left_before = _cost(queue)
        waited = [Waiting(w.job, max(w.cost, ((new_price(w.job, year) if new_price else None) or 0) + w.job.extra)) for w in queue]
        items = [*waited, *(Waiting(j, j.due) for j in fresh)]
        used = n = 0
        while n < len(items) and used + items[n].cost <= budget.get(year, 0):
            used += items[n].cost
            n += 1
        homes.update({w.job.id: (year, w.cost) for w in items[:n]})
        came = sum(w.cost for w in items[:min(n, len(waited))])
        back: list[Waiting] = []
        before = rows[-1] if rows else None
        if before and n >= len(waited):
            while n < len(items) and before["left"] >= items[n].cost:
                before["left"] -= items[n].cost
                back.append(items[n])
                n += 1
            homes.update({w.job.id: (before["year"], w.cost) for w in back})
            before |= {"took_back": _cost(back), "took_count": len(back)}
        queue = items[n:]
        rows.append({
            "year": year, "budget": budget.get(year, 0),
            "site_cost": sum(j.price for j in fresh), "extra_cost": sum(j.extra for j in fresh), "jobs": len(fresh),
            "came_in": _cost(waited), "came_count": len(waited), "came_used": came, "raised": _cost(waited) - left_before,
            "own": used, "left": budget.get(year, 0) - used,
            "sent_back": _cost(back), "sent_count": len(back), "next": _cost(queue), "next_count": len(queue),
            "took_back": 0, "took_count": 0,
        })
    for row in rows:
        row["used"] = row["own"] + row["took_back"]
    return rows, homes


def _empty() -> dict:
    return {**dict.fromkeys(STEPS, 0), "extra": dict.fromkeys(STEPS, 0), "jobs": 0}


def summarise(jobs: list[Job], homes: dict[int, tuple[int, int]], years: list[int]) -> tuple[dict, dict]:
    """``(steps, provinces)``: every step in total and by year. A province has
    the same, so the provinces add up to the years. ``extra`` is a part of the
    amount beside it. In a year Used is what its budget pays, new prices
    included; in the total it is what the jobs cost."""
    place = {y: i for i, y in enumerate(years)}

    def account() -> dict:
        return {"total": _empty(), "years": [_empty() for _ in years]}

    steps, provinces = account(), {}
    for job in jobs:
        targets = [steps]
        if job.province:
            targets.append(provinces.setdefault(job.province, account()))
        home = homes.get(job.id)
        for step in STEPS:
            amount = job.amount(step)
            if amount is None:
                continue
            whole, extra = amount
            year = job.assigned_year if step == "asg" else home and home[0]
            for target in targets:
                total = target["total"]
                total[step] += whole
                total["extra"][step] += extra
                total["jobs"] += step == "air"
                if year in place:
                    row = target["years"][place[year]]
                    row[step] += home[1] if step == "air" else whole
                    row["extra"][step] += extra
                    row["jobs"] += step == "air"
    return steps, provinces
