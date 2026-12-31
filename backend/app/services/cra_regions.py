"""The CRA region of each province, and the provinces of a region (UEP-123).

ICT works by province, CRA by region. The regions live in the KPI page's
province mapping, by the province's Persian name; this joins them to the
``provinces`` table once, for the dashboards that narrow to a region.
"""
from __future__ import annotations

from collections.abc import Iterable

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.reference import Province
from app.services import kpi_mapping


def region_by_province(db: Session) -> dict[int, str]:
    """Province id -> its current CRA region; a province without one is left out."""
    regions = {row.province_fa: row.cra_region for row in kpi_mapping.current_rows(db)}
    return {pid: regions[name] for pid, name in db.execute(select(Province.id, Province.name)) if name in regions}


def region_options(db: Session, province_ids: Iterable[int]) -> list[str]:
    """The regions of these provinces, by name."""
    regions = region_by_province(db)
    return sorted({regions[pid] for pid in province_ids if pid in regions})


def chosen_provinces(db: Session, province_id: int | None, cra_region: str | None) -> set[int] | None:
    """The provinces a page is narrowed to by one province or one CRA region;
    None for the whole country. The caller's own scope still applies on top."""
    if province_id is not None and cra_region:
        raise HTTPException(422, "Choose a province or a CRA region, not both")
    if cra_region:
        chosen = {pid for pid, region in region_by_province(db).items() if region == cra_region}
        if not chosen:
            raise HTTPException(422, f"Unknown CRA region: {cra_region}")
        return chosen
    return None if province_id is None else {province_id}
