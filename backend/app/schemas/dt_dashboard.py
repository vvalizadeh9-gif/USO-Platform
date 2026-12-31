"""Response models for the Drive Test dashboard (UEP-45).

Every count is a :class:`Count`, sites and villages (هدف only) side by side,
so the page's Sites/Villages toggle never needs a second request.
"""
from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel

from app.schemas import ProvinceOption


class Count(BaseModel):
    sites: int
    villages: int


class Option(BaseModel):
    id: int
    name: str


class Today(BaseModel):
    year: int
    month: int
    day: int
    days_in_month: int


class Totals(BaseModel):
    on_air: Count
    dt_done: Count
    pending: Count
    not_started: Count
    ongoing: Count
    problematic: Count


class Basket(BaseModel):
    """What one contractor held: ``start + new - tested - moved == end``."""

    start: Count  # held when the first day began
    new: Count  # assigned to them in the period
    tested: Count  # left because the drive test was done
    moved: Count  # given to another contractor
    end: Count  # held at the end, or today for the open period


class Period(BaseModel):
    """One column of the chart: a Shamsi month, or a whole year."""

    year: int
    month: int | None
    label: str
    future: bool
    is_open: bool
    on_air: Count
    dt_done: Count
    plan: int | None  # approved DT PIP, in sites
    cum_on_air: Count
    cum_dt_done: Count
    pending_start: Count
    pending_end: Count
    basket: Basket | None  # only when one contractor is in force


class Category(BaseModel):
    name: str
    sites: int
    villages: int


class Holder(Count):
    """A contractor and the ongoing sites it has; ``id`` is None for nobody."""

    id: int | None
    name: str


class AgeRow(BaseModel):
    """One age band. ``counts`` is keyed ns / og / pr, ``pr:<category>`` and
    ``og:<contractor id>`` (``og:`` for the sites nobody has)."""

    key: str
    label: str
    counts: dict[str, Count]


class PendingBreakdown(BaseModel):
    states: dict[str, Count]  # ns, og, pr
    categories: list[Category]
    contractors: list[Holder]
    ages: list[AgeRow]


class DriveTestDashboard(BaseModel):
    year: int | None  # None = all years
    as_of_today: bool
    status_today_only: bool
    #: What ``on_air`` counts by: a contractor account's sites count from their
    #: assignment.
    counted_from: Literal["on_air", "assignment"]
    today: Today
    totals: Totals
    periods: list[Period]
    unplaced: Count  # with no launch (or assignment) date: not in the chart
    pending: PendingBreakdown
    plan_available: bool
    #: When the last CPM workbook was imported.
    data_from: datetime | None
    provinces: list[ProvinceOption]
    contractors: list[Option]
    province_id: int | None
    contractor_id: int | None


class DrillRow(BaseModel):
    key: str
    label: str
    sites: int
    villages: int


class DrillSection(BaseModel):
    key: str
    title: str
    drillable: bool
    rows: list[DrillRow]


class DrillSite(BaseModel):
    """A site named in the panel. ``days``: how long a pending one has waited."""

    id: int
    site_code: str | None
    province: str | None
    state: str
    days: int | None
    tested_on: date | None


class DriveTestDrill(BaseModel):
    root: str
    status_today_only: bool
    count: Count
    parent: Count
    #: The first of them only; ``count`` has how many there are.
    sites: list[DrillSite]
    sections: list[DrillSection]
