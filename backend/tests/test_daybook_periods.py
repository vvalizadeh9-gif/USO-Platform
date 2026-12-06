"""Daybook's periods, gauge and "vs usual" (UEP-43b A4, A6): pure rules."""
import os
import sys
from datetime import date, datetime

import pytest

os.environ.setdefault("APP_ENV", "development")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.core import jalali  # noqa: E402
from app.services.activity import imports as imp  # noqa: E402
from app.services.activity import periods as P  # noqa: E402
from app.services.activity.feed import is_real_letter  # noqa: E402

WED = date(2026, 12, 2)       # 11 Azar 1405
FRI = date(2026, 12, 4)


def tehran(y, m, d, h=14, mi=58):
    return datetime(y, m, d, h, mi, tzinfo=jalali.TEHRAN)


# ----- delta ---------------------------------------------------------------------


@pytest.mark.parametrize("current, usual, text, worse", [
    (9, 5, "+4", False),            # usual under 8: the plain difference
    (2, 5, "−3", True),        # 60% below usual: red
    (5, 5, "±0", False),
    (10, 10, "±0%", False),
    (13, 10, "+30%", False),
    (8, 10, "−20%", True),     # exactly 20% below is red
    (9, 10, "−10%", False),
    (23, 10, "×2.3", False),   # +100% or more
    (20, 10, "×2.0", False),
    (3, 0.0, "+3", False),          # nothing usual: no division
])
def test_delta_formula(current, usual, text, worse):
    assert P.delta(current, usual) == {"text": text, "worse": worse}


def test_delta_without_a_usual_is_a_dash():
    assert P.delta(7, None) == {"text": "–", "worse": False}


# ----- usual windows ------------------------------------------------------------------


def test_day_usual_is_the_same_weekday_of_the_last_four_weeks():
    windows = P.usual_windows(P.resolve("day", WED), WED)
    assert [a for a, _b in windows] == [date(2026, 11, 25), date(2026, 11, 18), date(2026, 11, 11),
                                        date(2026, 11, 4)]


def test_friday_has_no_usual():
    assert P.usual_windows(P.resolve("day", FRI), FRI) == []
    assert P.delta(4, P.usual_value([])) == {"text": "–", "worse": False}


def test_week_usual_is_the_last_four_full_weeks_saturday_to_friday():
    week = P.resolve("week", WED)
    assert week.start == date(2026, 11, 28) and week.last == FRI
    windows = P.usual_windows(week, WED)
    assert windows[0] == (date(2026, 11, 21), date(2026, 11, 28))
    assert len(windows) == 4 and windows[-1][0] == date(2026, 10, 31)


def test_month_usual_is_the_previous_month_cut_at_the_same_day():
    month = P.resolve("month", WED)
    (start, end), = P.usual_windows(month, WED)
    assert start == jalali.from_shamsi_date(1405, 8, 1) and (end - start).days == 11


def test_a_year_has_no_usual_until_a_full_year_was_recorded():
    assert P.usual_windows(P.resolve("year", WED), WED) == []


def test_custom_usual_is_the_same_number_of_days_just_before():
    custom = P.resolve("custom", date(2026, 11, 20), date(2026, 11, 29))
    (start, end), = P.usual_windows(custom, WED)
    assert (start, end) == (date(2026, 11, 10), date(2026, 11, 20))


def test_windows_before_the_first_recorded_day_are_dropped():
    early = P.resolve("day", date(2026, 9, 30))
    assert all(a >= P.recorded_start() for a, _b in P.usual_windows(early, date(2026, 9, 30)))


# ----- the gauge ----------------------------------------------------------------------


def test_day_gauge_is_the_time_passed_in_the_working_day():
    g = P.gauge(P.resolve("day", WED), tehran(2026, 12, 2))
    assert g["title"] == "14:58" and g["pct"] == 77 and g["left"] == "2 h left in the working day"
    assert len(g["ticks"]) == 8


def test_friday_gauge_is_an_empty_weekend_bar():
    g = P.gauge(P.resolve("day", FRI), tehran(2026, 12, 4))
    assert g["title"] == "Friday · weekend" and g["fill"] == 0 and g["ticks"] == [] and g["weekend"]


def test_week_gauge():
    g = P.gauge(P.resolve("week", WED), tehran(2026, 12, 2))
    assert (g["title"], g["left"], len(g["ticks"])) == ("Day 5 of 7", "2 days left", 6)


def test_month_gauge_is_weekly():
    g = P.gauge(P.resolve("month", WED), tehran(2026, 12, 2))
    assert (g["title"], g["left"], g["pct"]) == ("Day 11 of 30", "19 days left", 37)
    assert len(g["ticks"]) == 4 and g["from"] == "1 Azar"


def test_year_gauge_is_monthly_in_shamsi():
    g = P.gauge(P.resolve("year", WED), tehran(2026, 12, 2))
    assert (g["title"], g["left"]) == ("Day 257 of 365", "108 days left")
    assert len(g["ticks"]) == 11 and (g["from"], g["to"]) == ("Farvardin", "Esfand")


def test_custom_gauge_states():
    now = tehran(2026, 12, 2)
    running = P.gauge(P.resolve("custom", date(2026, 11, 20), date(2026, 12, 10)), now)
    assert running["title"] == "Day 13 of 21" and running["left"] == "8 days left"
    future = P.gauge(P.resolve("custom", date(2026, 12, 5), date(2026, 12, 9)), now)
    assert (future["title"], future["left"]) == ("Not started", "starts in 3 days")
    past = P.gauge(P.resolve("custom", date(2026, 11, 1), date(2026, 11, 10)), now)
    assert (past["title"], past["left"]) == ("Completed · 10 days", "ended 22 days ago")
    assert len(past["ticks"]) == 1  # weekly marks while the range is 70 days or less


def test_labels_follow_the_date_rule():
    assert P.resolve("day", WED).label == "Wed, 2 Dec 2026"
    assert P.resolve("week", WED).label == "Sat 28 Nov – Fri 4 Dec"
    assert P.resolve("month", WED).label == "آذر ۱۴۰۵"
    assert P.resolve("year", WED).label == "سال ۱۴۰۵"


def test_a_custom_range_ending_before_it_starts_is_refused():
    with pytest.raises(ValueError, match="before the start"):
        P.resolve("custom", date(2026, 12, 5), date(2026, 12, 1))


def test_periods_before_mehr_1405_are_not_recorded():
    old = P.resolve("month", date(2026, 8, 1)).as_dict(WED)
    assert old["recorded"] is False
    assert P.resolve("month", WED).as_dict(WED)["recorded"] is True
    assert P.resolve("day", WED).as_dict(WED)["next"] is None  # "next" is disabled at today


# ----- letters ---------------------------------------------------------------------------


@pytest.mark.parametrize("text, real", [("A-100", True), ("1405/2310", True), ("-", False),
                                        ("—", False), ("", False), (None, False), ("N/A", False),
                                        ("  ", False)])
def test_what_is_a_real_letter_number(text, real):
    assert is_real_letter(text) is real


def test_one_helper_names_every_import_marker():
    assert imp.EVENT_IMPORT_MARKERS == ("import_batch", "backfill")
