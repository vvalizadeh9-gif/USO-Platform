"""Response models for the Acceptance dashboard (UEP-46).

Every count is a ``Count`` (villages and sites side by side) so the page's
Villages/Sites toggle never refetches, and every per-stream figure is keyed
``village`` (Fully accepted), ``ict`` and ``cra`` so a tab switch never
refetches either. Plans are not here: they stay in ``/acceptance/progress``.
"""
from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel

from app.schemas import ProvinceOption
from app.schemas.dt_dashboard import Count, DrillSection, Option, Today


class StreamTotals(BaseModel):
    dt_done: Count
    approved: Count
    remaining: Count
    waiting: Count
    rejected: Count


class Totals(BaseModel):
    on_air: Count
    # UEP-75: today's total also when a past year is shown, because waiting
    # and rejected are always today's.
    dt_done_today: Count
    streams: dict[str, StreamTotals]


class Period(BaseModel):
    """One chart column: a Shamsi month, or a whole year."""

    year: int
    month: int | None
    label: str
    future: bool
    is_open: bool
    dt_done: Count
    cum_dt_done: Count
    approved: dict[str, Count]
    cum_approved: dict[str, Count]


class RemainingRow(BaseModel):
    key: str
    label: str
    group: str  # wt | rj
    level: str  # grp | sub
    sites: int
    villages: int


class AgeRow(BaseModel):
    """One age band; ``counts`` is keyed by row key (wt, rj, a sub, reason:<x>,
    cat:<x> for the rejected categories and wt:<x> for the rows of ``waiting_by``)."""

    key: str
    label: str
    counts: dict[str, Count]


class WaitingRow(Count):
    key: str
    label: str


class WaitingBy(BaseModel):
    """Who or where an authority's open answers are: contractor, or province
    (ICT) or region (CRA) for one contractor (UEP-123)."""

    key: str
    rows: list[WaitingRow]


class Remaining(BaseModel):
    rows: list[RemainingRow]
    ages: list[AgeRow]
    # UEP-70: village stream only; ICT and CRA, each by that authority's category.
    by_authority: dict[str, list[RemainingRow]] | None = None
    waiting_by: WaitingBy | None = None


class AcceptanceDashboard(BaseModel):
    year: int | None
    as_of_today: bool
    status_today_only: bool
    today: Today
    totals: Totals
    periods: list[Period]
    remaining: dict[str, Remaining]
    plans_available: bool
    provinces: list[ProvinceOption]
    contractors: list[Option]
    cra_regions: list[str]
    #: When the last CPM workbook was imported.
    data_from: datetime | None
    province_id: int | None
    cra_region: str | None
    contractor_id: int | None


class AcceptanceDrill(BaseModel):
    root: str
    stream: str
    count: Count
    parent: Count
    sections: list[DrillSection]


class DashboardVillage(BaseModel):
    """One village behind a dashboard figure; dates are Shamsi (UEP-75)."""

    id: int
    village_code: str | None
    village_name: str | None
    site_code: str | None
    province: str | None
    contractor: str | None
    dt_date: str | None
    ict_status: str
    ict_reason: str | None
    ict_date: str | None
    cra_status: str
    cra_reason: str | None
    cra_date: str | None
    days_waiting: int | None


class DashboardVillages(BaseModel):
    total: int
    rows: list[DashboardVillage]
