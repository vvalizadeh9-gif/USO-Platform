"""The calendar the browser draws (UEP-83) lies on the server's own.

``frontend/src/lib/shamsiMonths.json`` holds the month lengths of 1395 to 1410
and the Gregorian day they start on. The browser's arithmetic is tested
against that file (``shamsiCalendar.test.js``); this test holds the file to
``core/jalali``, day by day.
"""
from __future__ import annotations

import json
from datetime import date, timedelta
from pathlib import Path

import pytest

from app.core import jalali

VECTORS = Path(__file__).resolve().parents[2] / "frontend/src/lib/shamsiMonths.json"


def test_the_browsers_calendar_is_the_servers_for_every_day() -> None:
    if not VECTORS.exists():
        pytest.skip("frontend tree not present")
    vectors = json.loads(VECTORS.read_text(encoding="utf-8"))
    day = date.fromisoformat(vectors["first_day"])
    years = range(vectors["first_year"], 1411)
    assert len(vectors["days_in_month"]) == len(years)
    for year, months in zip(years, vectors["days_in_month"], strict=True):
        for month, length in enumerate(months, start=1):
            for number in range(1, length + 1):
                assert jalali.to_shamsi_date(day) == (year, month, number)
                day += timedelta(days=1)
