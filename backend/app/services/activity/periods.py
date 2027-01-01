"""Activity's periods (UEP-43b, UEP-78): pure functions of dates.

* A day, a week (Saturday to Friday) or a Shamsi month; "today" is Tehran's.
  The page also asks for the 7 days that end on a day, and for any days
  (UEP-124).
* Never past today, and never before Mehr 1405, when UEP began to record
  these events: a date outside is moved to the nearest one inside.
* Every window is half-open, ``[start, end)``, in Tehran calendar days.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone

from app.core import jalali
from app.services.performance.definitions import RECORDED_FROM
from app.services.performance.periods import ShamsiMonth

DAY, WEEK, MONTH = "day", "week", "month"
PERIODS = (DAY, WEEK, MONTH)
#: Seven days that end on the date, and any days from one date to another.
LAST7, CUSTOM = "last7", "custom"
SATURDAY = 5  # date.weekday()


def recorded_start() -> date:
    """The first day UEP recorded these events (Mehr 1405)."""
    return ShamsiMonth(*RECORDED_FROM).start


def now_utc() -> datetime:
    """The clock (a seam for the tests)."""
    return datetime.now(timezone.utc)


def tehran_now() -> datetime:
    return now_utc().astimezone(jalali.TEHRAN)


@dataclass(frozen=True)
class Period:
    key: str
    start: date
    end: date  # exclusive
    label: str

    @property
    def counted_from(self) -> date:
        """The first day that counts: the week of 1 Mehr 1405 began before it."""
        return max(self.start, recorded_start())

    def holds(self, day: date) -> bool:
        return self.start <= day < self.end

    def as_dict(self, today: date) -> dict:
        return {
            "key": self.key, "from": self.start.isoformat(),
            "to": (self.end - timedelta(days=1)).isoformat(), "label": self.label,
            "today": today.isoformat(), "current": self.holds(today),
            "last": self.last(today).isoformat(), "first": recorded_start().isoformat(),
            "prev": _iso(self._previous()), "next": _iso(self._next(today)),
        }

    def last(self, today: date) -> date:
        """The last day of it that has come."""
        return min(self.end - timedelta(days=1), today)

    def _previous(self) -> date | None:
        """A day to ask for the period before: its first day."""
        first = recorded_start()
        if self.start <= first or self.key == CUSTOM:
            return None
        if self.key == LAST7:  # asked for by its last day
            return max(self.start - timedelta(days=1), first + timedelta(days=6))
        return max(resolve(self.key, self.start - timedelta(days=1)).start, first)

    def _next(self, today: date) -> date | None:
        """The same for the period after; today when that one holds it."""
        if self.end > today or self.key == CUSTOM:
            return None
        if self.key == LAST7:
            return min(self.end + timedelta(days=6), today)
        return today if resolve(self.key, self.end).holds(today) else self.end


def _iso(day: date | None) -> str | None:
    return day.isoformat() if day else None


def clamp(day: date, today: date) -> date:
    return min(max(day, recorded_start()), today)


def week_start(day: date) -> date:
    return day - timedelta(days=(day.weekday() - SATURDAY) % 7)


def _day_month(day: date) -> str:
    return f"{day.day} {day:%b}"


def _span(first: date, last: date) -> str:
    return f"{_day_month(first)} to {_day_month(last)} {last.year}"


def resolve(key: str, anchor: date, to: date | None = None) -> Period:
    """The period of ``key`` that holds ``anchor``; ``to`` is the last day of
    a custom one."""
    if key == DAY:
        return Period(key, anchor, anchor + timedelta(days=1), f"{anchor:%a}, {_day_month(anchor)} {anchor.year}")
    if key == WEEK:
        start = week_start(anchor)
        last = start + timedelta(days=6)
        return Period(key, start, start + timedelta(days=7),
                      _span(start, last))
    if key == LAST7:
        last = max(anchor, recorded_start() + timedelta(days=6))
        start = last - timedelta(days=6)
        return Period(key, start, last + timedelta(days=1), _span(start, last))
    if key == CUSTOM and to is not None:
        if to < anchor:
            raise ValueError("from must be on or before to")
        label = resolve(DAY, anchor).label if to == anchor else _span(anchor, to)
        return Period(key, anchor, to + timedelta(days=1), label)
    if key == MONTH:
        month = ShamsiMonth.of(anchor)
        return Period(key, month.start, month.end, f"{jalali.month_name_en(month.month)} {month.year}")
    raise ValueError(f"period must be one of {', '.join((*PERIODS, LAST7))}, or {CUSTOM} with from and to")
