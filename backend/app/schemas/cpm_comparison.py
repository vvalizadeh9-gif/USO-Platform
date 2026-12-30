"""What one CPM file changed against the file before it (UEP-113)."""
from __future__ import annotations

from datetime import datetime

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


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


class CpmLineOut(BaseModel):
    """One thing of a site: what, before and now."""

    model_config = ConfigDict(populate_by_name=True)

    what: str
    before: str | None = Field(alias="from")
    to: str | None


class CpmSiteVillageOut(BaseModel):
    code: str | None
    name: str | None
    status: Literal["new", "gone", "same"]
    ict: str | None
    cra: str | None


class CpmEffectOut(BaseModel):
    icon: str
    tone: str
    text: str


class CpmSiteOut(BaseModel):
    """One site a CPM file changed (UEP-117)."""

    id: str
    site_code: str
    site_type: str
    province: str | None
    contractor: str | None
    #: design | survey | digging | foundation | tower | on_air
    stage: str
    since: str | None
    #: A PM answers, or answered, for it; otherwise UEP took it over by itself.
    asks: bool
    answer: Literal["taken", "refused"] | None
    #: What the answer is about.
    requests: list[int]
    #: The removal that "Bring it back" takes back.
    restore_id: int | None
    lines: list[CpmLineOut]
    villages: list[CpmSiteVillageOut]
    villages_from: int
    villages_to: int
    also: list[CpmLineOut]
    short: str
    effects: list[CpmEffectOut]
    can_retest: bool
    retest_why: str | None


class CpmSiteAnswer(BaseModel):
    requests: list[int] = Field(min_length=1, max_length=50)
    take: bool
    #: Back to drive test, where something new was not tested yet.
    retest: bool = False


class CpmSiteAnswersRequest(BaseModel):
    answers: list[CpmSiteAnswer] = Field(min_length=1, max_length=5000)
