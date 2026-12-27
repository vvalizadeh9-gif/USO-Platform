"""The conversions the dashboards repeat are remembered, and stay correct.

Remembering a result must not change it: a date that does not exist is refused
every time, and nobody can edit the list the next caller receives.
"""
from __future__ import annotations

from datetime import date

import pytest

from app.core import jalali
from app.services.tech_parser import parse_technologies


def test_a_shamsi_day_converts_the_same_way_twice() -> None:
    first = jalali.from_shamsi_date(1405, 1, 1)
    assert jalali.from_shamsi_date(1405, 1, 1) == first == date(2026, 3, 21)
    assert jalali.to_shamsi_date(first) == (1405, 1, 1)
    assert jalali.days_in_month(1405, 1) == 31


def test_a_day_that_does_not_exist_is_refused_every_time() -> None:
    for _ in range(2):
        with pytest.raises(ValueError):
            jalali.from_shamsi_date(1405, 12, 30)  # 1405 is not a leap year


def test_each_caller_gets_its_own_list_of_technologies() -> None:
    first = parse_technologies("2G3G4G")
    first.remove("2G")
    assert parse_technologies("2G3G4G") == ["2G", "3G", "4G"]
    assert parse_technologies(None) == []
