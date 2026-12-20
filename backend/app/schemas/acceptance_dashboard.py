"""Response models for the Acceptance dashboard (UEP-46).

Every count is a ``Count`` (villages and sites side by side) so the page's
Villages/Sites toggle never refetches, and every per-stream figure is keyed
``village`` (Fully accepted), ``ict`` and ``cra`` so a tab switch never
refetches either. Plans are not here: they stay in ``/acceptance/progress``.
"""
from __future__ import annotations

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
    """One age band; ``counts`` is keyed by row key (wt, rj, a sub, reason:<x>)."""

    key: str
    label: str
    counts: dict[str, Count]


class Remaining(BaseModel):
    rows: list[RemainingRow]
    ages: list[AgeRow]
    # UEP-70: village stream only; ICT and CRA, each by that authority's category.
    by_authority: dict[str, list[RemainingRow]] | None = None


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
    province_id: int | None
    contractor_id: int | None


class AcceptanceDrill(BaseModel):
    root: str
    stream: str
    count: Count
    parent: Count
    sections: list[DrillSection]
