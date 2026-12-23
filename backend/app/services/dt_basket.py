"""One contractor's basket on the Drive test dashboard (UEP-74): the on-air
sites they held on day 1 of a month, what came in, what left, what is left.

Holdings are ``drive_test_analytics.holdings``, the rule the scorecard uses.
Four cases need a word more, so that the basket closes on the same figures the
rest of the page shows:

* **No assignment date.** A contractor known only from CPM has held the site
  since it went on air; with no on-air date, since before the first column.
* **Tested before it was assigned.** The assignment was recorded afterwards
  and dates nothing, so the site counts from its on-air date as well. A site
  assigned again after its test was done is not pending and does not return.
* **The live contractor is not the last one assigned** (an undone import).
  The last holding is the live contractor's, as in ``_held_at``.
* **Done with no DT date.** It left on an unknown day, so it is in no month,
  as in the chart's drive tests.
"""
from __future__ import annotations

from datetime import date
from typing import Iterator, NamedTuple

from app.models.workitem import WorkItem
from app.services.drive_test_analytics import (
    effective_contractor_id,
    holdings,
    is_dt_done,
    onair_date,
)

START, NEW, TESTED, MOVED, END = FLOWS = ("start", "new", "tested", "moved", "end")

#: Held since before any column.
ALWAYS = date.min


class Span(NamedTuple):
    since: date
    until: date | None  # None: still held
    left: str | None  # TESTED or MOVED once ``until`` is set


def touched(wi: WorkItem, contractor_id: int) -> bool:
    """Whether the contractor holds the site or was ever assigned it."""
    return effective_contractor_id(wi) == contractor_id or any(
        a.contractor_id == contractor_id for a in wi.assignments
    )


def spans(wi: WorkItem, contractor_id: int, today: date) -> list[Span]:
    """When this contractor held the site, oldest first."""
    return [
        Span(min(since, today), None if until is None else min(until, today), left)
        for holder, since, until, left in _held(wi)
        if holder == contractor_id
    ]


def flows(held: list[Span], start: date, end: date) -> Iterator[str]:
    """Which figures of the period ``[start, end)`` one site counts in. The
    same comparisons as the scorecard, so a period ends as the next starts."""
    for since, until, left in held:
        if since < start and (until is None or until >= start):
            yield START
        if start <= since < end:
            yield NEW
        if until is not None and start <= until < end:
            yield left
        if since < end and (until is None or until >= end):
            yield END


def _held(wi: WorkItem) -> list[tuple[int | None, date, date | None, str | None]]:
    """Everyone's holdings as ``(contractor, since, until, how it ended)``."""
    done = is_dt_done(wi)
    done_on = wi.dt_date_gregorian if done else None
    live = effective_contractor_id(wi)

    rows = [
        (holder, since, until)
        for holder, since, until in holdings(wi)
        if done_on is None or since <= done_on
    ]
    if not rows:
        since = onair_date(wi) or ALWAYS
        rows = [(live, since if done_on is None else min(since, done_on), done_on)]
    elif rows[-1][2] is None:
        rows[-1] = (live, *rows[-1][1:])

    merged: list[tuple[int | None, date, date | None]] = []
    for holder, since, until in rows:
        if merged and merged[-1][0] == holder:  # a new round, not a new contractor
            merged[-1] = (holder, merged[-1][1], until)
        else:
            merged.append((holder, since, until))

    last = len(merged) - 1
    return [
        (holder, since, until, None if until is None else TESTED if i == last else MOVED)
        for i, (holder, since, until) in enumerate(merged)
        if not (done and until is None)
    ]
