"""What one CPM file changed against the file before it (UEP-113)."""
from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict


class CpmTypeTotalOut(BaseModel):
    type: str
    before: int
    added: int
    removed: int
    moved_in: int
    moved_out: int
    now: int


class CpmValueCountOut(BaseModel):
    entity: str
    field: str
    count: int


class CpmPreviousOut(BaseModel):
    filename: str


class CpmFileOut(BaseModel):
    id: int | None
    #: The import it belongs to; null once the CPM data was erased.
    import_id: int | None
    filename: str
    at: datetime
    by: str | None
    previous: CpmPreviousOut | None


class CpmComparisonOut(CpmFileOut):
    sites: list[CpmTypeTotalOut]
    villages: list[CpmTypeTotalOut]
    other: list[CpmValueCountOut]


class CpmChangeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    entity: str
    kind: str
    site_code: str
    site_type: str
    type: str
    province: str | None
    village_code: str | None
    village_name: str | None
    field: str | None
    old: str | None
    new: str | None
    note: str | None
    state: str


class CpmPlaceStoryOut(BaseModel):
    file: CpmFileOut
    changes: list[CpmChangeOut]
