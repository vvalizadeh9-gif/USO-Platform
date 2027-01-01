"""Activity's periods (UEP-43b, UEP-78): pure rules."""
import os
import sys
from datetime import date

import pytest

os.environ.setdefault("APP_ENV", "development")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.core import jalali  # noqa: E402
from app.services.activity import imports as imp  # noqa: E402
from app.services.activity import periods as P  # noqa: E402
from app.services.activity.feed import is_real_letter  # noqa: E402

WED = date(2026, 12, 2)       # 11 Azar 1405
FIRST = date(2026, 9, 23)     # 1 Mehr 1405


# ----- the window ------------------------------------------------------------------


def test_a_week_runs_saturday_to_friday_and_a_month_is_shamsi():
    week, month = P.resolve("week", WED), P.resolve("month", WED)
    assert (week.start, week.end) == (date(2026, 11, 28), date(2026, 12, 5))
    assert (month.start, month.end) == (jalali.from_shamsi_date(1405, 9, 1), jalali.from_shamsi_date(1405, 10, 1))


def test_labels_name_the_period():
    assert P.resolve("day", WED).label == "Wed, 2 Dec 2026"
    assert P.resolve("week", WED).label == "28 Nov to 4 Dec 2026"
    assert P.resolve("month", WED).label == "Azar 1405"


@pytest.mark.parametrize("key", ["year", "custom", "fortnight"])
def test_there_is_no_other_period(key):
    with pytest.raises(ValueError):
        P.resolve(key, WED)


# ----- the arrows ------------------------------------------------------------------


@pytest.mark.parametrize("key, prev", [("day", "2026-12-01"), ("week", "2026-11-21"), ("month", "2026-10-23")])
def test_the_period_that_holds_today_has_no_next(key, prev):
    shown = P.resolve(key, WED).as_dict(WED)
    assert (shown["current"], shown["prev"], shown["next"]) == (True, prev, None)


@pytest.mark.parametrize("key, anchor", [("day", date(2026, 12, 1)), ("week", date(2026, 11, 25)),
                                         ("month", date(2026, 11, 1))])
def test_the_step_into_the_open_period_stands_on_today(key, anchor):
    shown = P.resolve(key, anchor).as_dict(WED)
    assert (shown["current"], shown["next"]) == (False, WED.isoformat())


@pytest.mark.parametrize("key", P.PERIODS)
def test_nothing_before_mehr_1405(key):
    first = P.resolve(key, FIRST)
    assert first.as_dict(WED)["prev"] is None
    assert first.counted_from == FIRST  # its week began on 19 Sep


def test_a_date_outside_moves_to_the_nearest_one_inside():
    assert P.clamp(date(2026, 8, 1), WED) == FIRST
    assert P.clamp(date(2027, 1, 1), WED) == WED
    assert P.clamp(date(2026, 11, 1), WED) == date(2026, 11, 1)


# ----- letters ---------------------------------------------------------------------------


@pytest.mark.parametrize("text, real", [("A-100", True), ("1405/2310", True), ("-", False),
                                        ("—", False), ("", False), (None, False), ("N/A", False),
                                        ("  ", False)])
def test_what_is_a_real_letter_number(text, real):
    assert is_real_letter(text) is real


def test_one_helper_names_every_import_marker():
    assert imp.EVENT_IMPORT_MARKERS == ("import_batch", "backfill")


# ----- the days the page asks for (UEP-124) ------------------------------------------


def test_seven_days_end_on_the_date_and_never_start_before_mehr():
    week = P.resolve(P.LAST7, WED)
    assert (week.start, week.last(WED), week.label) == (date(2026, 11, 26), WED, "26 Nov to 2 Dec 2026")
    shown = week.as_dict(WED)
    assert (shown["prev"], shown["next"]) == ("2026-11-25", None)
    assert P.resolve(P.LAST7, date(2026, 11, 28)).as_dict(WED)["next"] == WED.isoformat()
    first = P.resolve(P.LAST7, FIRST)
    assert first.start == FIRST and first.as_dict(WED)["prev"] is None


def test_any_days_have_no_arrows_of_their_own():
    days = P.resolve(P.CUSTOM, date(2026, 11, 1), date(2026, 11, 20))
    shown = days.as_dict(WED)
    assert (days.label, shown["prev"], shown["next"]) == ("1 Nov to 20 Nov 2026", None, None)
    assert P.resolve(P.CUSTOM, WED, WED).label == "Wed, 2 Dec 2026"
