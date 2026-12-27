"""Jalali (Shamsi) calendar helpers.

Single place for Gregorian <-> Shamsi conversion so the rest of the code
never depends directly on the calendar library (easy to swap later).
"""
from __future__ import annotations

from datetime import date, datetime, time
from functools import lru_cache
from zoneinfo import ZoneInfo

import jdatetime

from app.core.digits import to_latin

#: The programme's clock. Day boundaries that carry a rule -- "revisions close
#: at the end of day 15" -- are Tehran's, whatever timezone the server runs in.
TEHRAN = ZoneInfo("Asia/Tehran")

# Shamsi month names in order (index 1..12).
SHAMSI_MONTHS = [
    "فروردین",
    "اردیبهشت",
    "خرداد",
    "تیر",
    "مرداد",
    "شهریور",
    "مهر",
    "آبان",
    "آذر",
    "دی",
    "بهمن",
    "اسفند",
]


def to_shamsi(gregorian: date) -> tuple[int, int]:
    """Convert a Gregorian date to a (shamsi_year, shamsi_month) tuple."""
    day = gregorian.date() if isinstance(gregorian, datetime) else gregorian
    return _shamsi_period_of(day)


@lru_cache(maxsize=8192)
def _shamsi_period_of(day: date) -> tuple[int, int]:
    # Cached: the dashboards convert tens of thousands of dates per request,
    # nearly all of them the same few hundred days, and jdatetime is slow.
    j = jdatetime.date.fromgregorian(date=day)
    return j.year, j.month


def current_shamsi_period() -> tuple[int, int]:
    """Return the current (shamsi_year, shamsi_month)."""
    j = jdatetime.date.today()
    return j.year, j.month


def previous_period(year: int, month: int) -> tuple[int, int]:
    """Return the (year, month) immediately before the given Shamsi period."""
    if month == 1:
        return year - 1, 12
    return year, month - 1


def next_period(year: int, month: int) -> tuple[int, int]:
    """Return the (year, month) immediately after the given Shamsi period."""
    if month == 12:
        return year + 1, 1
    return year, month + 1


@lru_cache(maxsize=1024)
def days_in_month(year: int, month: int) -> int:
    """How many days that Shamsi month has: 29, 30 or 31.

    Derived from the calendar rather than from a table, so اسفند in a leap
    year is right without anybody remembering the leap rule. It is here and
    not in a caller because the length of a Shamsi month is a fact about the
    calendar, and this module is the one place allowed to know those.
    """
    start = from_shamsi_date(year, month, 1)
    next_year, next_month = next_period(year, month)
    return (from_shamsi_date(next_year, next_month, 1) - start).days


def tehran_today() -> date:
    """Today's (Gregorian) date on the Tehran wall clock.

    Distinct from ``date.today()``, which is the server's: a container on UTC
    is still on the previous day for the first three and a half hours of
    every Tehran day, and a cutoff "at the end of day 15" has to mean the end
    of the day the people it binds are living in.
    """
    return datetime.now(TEHRAN).date()


#: English transliterations, for pages that show "Azar 1405" (UEP-46).
SHAMSI_MONTHS_EN = [
    "Farvardin", "Ordibehesht", "Khordad", "Tir", "Mordad", "Shahrivar",
    "Mehr", "Aban", "Azar", "Dey", "Bahman", "Esfand",
]


def start_of_day(day: date) -> datetime:
    """Midnight in Tehran, for a fact recorded by its day only."""
    return datetime.combine(day, time.min, tzinfo=TEHRAN)


def month_name_en(month: int) -> str:
    """The English Shamsi month name for 1..12."""
    return SHAMSI_MONTHS_EN[month - 1] if 1 <= month <= 12 else str(month)


def month_name(month: int) -> str:
    """Return the Shamsi month name for month number 1..12."""
    if 1 <= month <= 12:
        return SHAMSI_MONTHS[month - 1]
    return str(month)


@lru_cache(maxsize=8192)
def to_shamsi_date(gregorian: date) -> tuple[int, int, int]:
    """Convert a Gregorian date to a (year, month, day) Shamsi tuple."""
    j = jdatetime.date.fromgregorian(date=gregorian)
    return j.year, j.month, j.day


@lru_cache(maxsize=8192)
def from_shamsi_date(year: int, month: int, day: int) -> date:
    """Convert a Shamsi (year, month, day) to a Gregorian ``date``.

    Raises ``ValueError`` for a date that does not exist — 31 Esfand in a
    common year, for example. Letter dates are typed by hand, so the invalid
    ones have to fail loudly rather than be silently shifted.

    Cached, like the other conversions here: Ranking asks for the same month
    ends hundreds of thousands of times in one request. A date that does not
    exist raises every time, because an exception is never cached.
    """
    return jdatetime.date(year, month, day).togregorian()


def format_shamsi(gregorian: date | None) -> str | None:
    """Render a Gregorian date as a zero-padded Shamsi string, ``1404/05/29``."""
    if gregorian is None:
        return None
    y, m, d = to_shamsi_date(gregorian)
    return f"{y:04d}/{m:02d}/{d:02d}"


def parse_shamsi(text: str | None) -> date | None:
    """Parse ``1404/05/29`` (or ``1404-5-29``) into a Gregorian ``date``.

    Persian and Arabic-Indic digits are accepted, because a user typing on a
    Persian keyboard produces them and rejecting the input would be an
    unhelpful surprise.
    """
    if text is None:
        return None
    cleaned = to_latin(str(text)).strip()
    if not cleaned:
        return None
    parts = cleaned.replace("-", "/").replace(".", "/").split("/")
    if len(parts) != 3:
        raise ValueError("Date must be in the form 1404/05/29")
    try:
        year, month, day = (int(p) for p in parts)
    except ValueError:
        raise ValueError("Date must be in the form 1404/05/29") from None
    return from_shamsi_date(year, month, day)


def parse_day(text: str | None) -> date | None:
    """A day typed either as ISO Gregorian (``2026-11-19``) or as Shamsi
    (``1405/08/28``, any digits). The year tells them apart: an ISO year is
    four digits starting 19/20, a Shamsi one 13/14. Raises ``ValueError``."""
    if text is None or not str(text).strip():
        return None
    cleaned = to_latin(str(text)).strip()
    if cleaned[:2] in ("19", "20"):
        return date.fromisoformat(cleaned)
    return parse_shamsi(cleaned)
