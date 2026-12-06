"""Daybook's periods, its time gauge and "vs usual" (UEP-43b A4, A6).

Pure functions of dates: no database, so every rule is unit-tested on its own.

* Weeks run Saturday to Friday; "today" is Tehran's.
* Friday is the weekend. UEP has no public-holiday calendar, so only Fridays
  are non-working.
* Day and week labels are English Gregorian; month and year labels are Shamsi
  in Persian digits (UEP date rule).
* Every window is half-open, ``[start, end)``, in Tehran calendar days.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone

from app.core import jalali
from app.core.digits import to_persian
from app.services.performance.definitions import RECORDED_FROM
from app.services.performance.periods import ShamsiMonth

DAY, WEEK, MONTH, YEAR, CUSTOM = "day", "week", "month", "year", "custom"
PERIODS = (DAY, WEEK, MONTH, YEAR, CUSTOM)
MAX_CUSTOM_DAYS = 800

WORK_START_MIN, WORK_END_MIN = 8 * 60, 17 * 60
FRIDAY = 4  # date.weekday()
SATURDAY = 5
MINUS = "−"
EN_MONTHS = ["Farvardin", "Ordibehesht", "Khordad", "Tir", "Mordad", "Shahrivar", "Mehr", "Aban",
             "Azar", "Dey", "Bahman", "Esfand"]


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
    rtl: bool
    prev: date | None
    next: date | None

    @property
    def days(self) -> int:
        return (self.end - self.start).days

    @property
    def last(self) -> date:
        return self.end - timedelta(days=1)

    def as_dict(self, today: date) -> dict:
        return {
            "key": self.key, "from": self.start.isoformat(), "to": self.last.isoformat(),
            "label": self.label, "rtl": self.rtl,
            "prev": self.prev.isoformat() if self.prev else None,
            "next": self.next.isoformat() if self.next and self.next <= today else None,
            "recorded": self.end > recorded_start(),
        }


# ----- Resolving a period -------------------------------------------------------


def week_start(day: date) -> date:
    return day - timedelta(days=(day.weekday() - SATURDAY) % 7)


def _en_day(day: date, *, weekday: bool = True, year: bool = False) -> str:
    text = f"{day:%a}, " if weekday else ""
    return text + f"{day.day} {day:%b}" + (f" {day.year}" if year else "")


def resolve(key: str, anchor: date, to: date | None = None) -> Period:
    """The period of ``key`` that holds ``anchor`` (for ``custom``: from
    ``anchor`` to ``to``, inclusive). ``ValueError`` on a bad range."""
    if key == DAY:
        return Period(key, anchor, anchor + timedelta(days=1), _en_day(anchor, year=True), False,
                      anchor - timedelta(days=1), anchor + timedelta(days=1))
    if key == WEEK:
        start = week_start(anchor)
        last = start + timedelta(days=6)
        label = f"{start:%a} {start.day} {start:%b} – {last:%a} {last.day} {last:%b}"
        return Period(key, start, start + timedelta(days=7), label, False,
                      start - timedelta(days=7), start + timedelta(days=7))
    if key == MONTH:
        month = ShamsiMonth.of(anchor)
        return Period(key, month.start, month.end, month.label_fa, True,
                      month.previous().start, month.end)
    if key == YEAR:
        year = jalali.to_shamsi(anchor)[0]
        start, end = jalali.from_shamsi_date(year, 1, 1), jalali.from_shamsi_date(year + 1, 1, 1)
        return Period(key, start, end, f"سال {to_persian(str(year))}", True,
                      jalali.from_shamsi_date(year - 1, 1, 1), end)
    if key == CUSTOM:
        if to is None or to < anchor:
            raise ValueError("End date is before the start date.")
        if (to - anchor).days + 1 > MAX_CUSTOM_DAYS:
            raise ValueError(f"A custom range is at most {MAX_CUSTOM_DAYS} days.")
        return Period(key, anchor, to + timedelta(days=1), "", False, None, None)
    raise ValueError(f"period must be one of {', '.join(PERIODS)}")


# ----- The gauge ---------------------------------------------------------------------


def _plural(n: int, one: str, many: str) -> str:
    return f"{n} {one if n == 1 else many}"


def _days(n: int) -> str:
    return _plural(n, "day", "days")


def _ticks(offsets: list[int], total: int) -> list[float]:
    return [round(x / total, 4) for x in offsets]


def _month_starts(period: Period) -> list[int]:
    return [(start - period.start).days
            for start in (ShamsiMonth(jalali.to_shamsi(period.start)[0], m).start for m in range(2, 13))]


def _day_gauge(now: datetime, period: Period) -> dict:
    today = now.date()
    if period.start.weekday() == FRIDAY:
        return _gauge("Friday · weekend", None, "", [], 0.0, "08:00", "17:00", weekend=True)
    if period.start < today:
        return _gauge("Completed", 1, f"ended {_days((today - period.start).days)} ago", [], 1.0,
                      "08:00", "17:00")
    minute = now.hour * 60 + now.minute
    span = WORK_END_MIN - WORK_START_MIN
    fill = min(max((minute - WORK_START_MIN) / span, 0.0), 1.0)
    if minute < WORK_START_MIN:
        left = "starts at 08:00"
    elif minute >= WORK_END_MIN:
        left = "working day over"
    else:
        remaining = WORK_END_MIN - minute
        left = f"{remaining // 60} h left in the working day" if remaining >= 60 else \
            f"{remaining} min left in the working day"
    return _gauge(f"{now:%H:%M}", round(fill * 100), left, _ticks(list(range(1, 9)), 9), fill,
                  "08:00", "17:00")


def _gauge(title, pct, left, ticks, fill, start, end, *, weekend: bool = False) -> dict:
    return {"title": title, "pct": pct, "left": left, "ticks": ticks, "fill": round(fill, 4),
            "from": start, "to": end, "weekend": weekend}


def gauge(period: Period, now: datetime) -> dict:
    """Time passed in the period, not work done. ``now`` is Tehran time."""
    today = now.date()
    if period.key == DAY:
        return _day_gauge(now, period)
    total = period.days
    done = min(max((today - period.start).days + 1, 0), total)
    ago = (today - period.last).days
    if period.key == CUSTOM and done == 0:
        title, left = "Not started", f"starts in {_days((period.start - today).days)}"
    elif period.key == CUSTOM and ago > 0:
        title, left = f"Completed · {_days(total)}", f"ended {_days(ago)} ago"
    else:
        title = f"Day {done} of {total}"
        left = "ends today" if done == total else f"{_days(total - done)} left"
    if period.key != CUSTOM and ago > 0:
        title, left = "Completed", f"ended {_days(ago)} ago"
    return _gauge(title, round(100 * done / total), left, _scale(period), done / total, *_ends(period))


def _scale(period: Period) -> list[float]:
    total = period.days
    if period.key == WEEK:
        offsets = list(range(1, 7))
    elif period.key == MONTH:
        offsets = [7, 14, 21, 28]
    elif period.key == YEAR:
        offsets = _month_starts(period)
    else:
        offsets = list(range(7, total, 7)) if total <= 70 else []
    return _ticks(offsets, total)


def _ends(period: Period) -> tuple[str, str]:
    if period.key == WEEK:
        return "Sat", "Fri"
    if period.key in (MONTH, YEAR):
        first, last = jalali.to_shamsi_date(period.start), jalali.to_shamsi_date(period.last)
        if period.key == YEAR:
            return EN_MONTHS[0], EN_MONTHS[11]
        return f"1 {EN_MONTHS[first[1] - 1]}", f"{last[2]} {EN_MONTHS[last[1] - 1]}"
    return _en_day(period.start, weekday=False), _en_day(period.last, weekday=False)


# ----- "vs usual" --------------------------------------------------------------------


def usual_windows(period: Period, today: date) -> list[tuple[date, date]]:
    """The windows whose average is "usual" for this period (A6). Empty when
    there is no usual: a Friday, or a year before a full year was recorded."""
    first = recorded_start()
    if period.key == DAY:
        if period.start.weekday() == FRIDAY:
            return []
        windows = [(period.start - timedelta(days=7 * k), period.start - timedelta(days=7 * k - 1))
                   for k in range(1, 5)]
    elif period.key == WEEK:
        windows = [(period.start - timedelta(days=7 * k), period.start - timedelta(days=7 * (k - 1)))
                   for k in range(1, 5)]
    elif period.key == CUSTOM:
        length = period.days
        windows = [(period.start - timedelta(days=length), period.start)]
    else:
        windows = [_previous_window(period, today)]
    if period.key == YEAR:
        return windows if windows[0][0] >= first else []
    return [w for w in windows if w[0] >= first]


def _previous_window(period: Period, today: date) -> tuple[date, date]:
    """Previous month (or year), as many days as this one has run: a running
    period is cut at today, a closed one is whole."""
    elapsed = min(max((today - period.start).days + 1, 1), period.days)
    start = period.prev
    previous = resolve(period.key, start)
    return start, start + timedelta(days=min(elapsed, previous.days))


def usual_value(counts: list[int]) -> float | None:
    """The average of the windows' counts; None when there are none."""
    return sum(counts) / len(counts) if counts else None


#: Plain differences below this many usual activities; percentages above.
SMALL_USUAL = 8
#: Red only when this far below usual (UEP rule: red only when worse).
WORSE_BY = 0.20


def delta(current: int, usual: float | None) -> dict:
    """``{"text", "worse"}``: how ``current`` compares with ``usual``."""
    if usual is None:
        return {"text": "–", "worse": False}
    worse = usual > 0 and (current - usual) / usual <= -WORSE_BY
    if usual < SMALL_USUAL:
        diff = round(current - usual)
        return {"text": "±0" if diff == 0 else f"{'+' if diff > 0 else MINUS}{abs(diff)}",
                "worse": worse}
    change = (current - usual) / usual
    if change >= 1:
        return {"text": f"×{current / usual:.1f}", "worse": False}
    pct = round(change * 100)
    return {"text": "±0%" if pct == 0 else f"{'+' if pct > 0 else MINUS}{abs(pct)}%", "worse": worse}
