"""UEP-110: corrected records, and the CPM values that a correction replaced.

    RecordCorrection   one save of "Correct record" on one site: who, when, why,
                       and every value that changed, old and new
    CpmKeptValue       a value UEP keeps instead of the CPM file's, with what
                       the newest CPM file says of it

Both name rows of the CPM hierarchy without a foreign key where such a row can
be deleted by a later import (a village), so the history outlives it.
"""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import JSON, DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

_JSON = JSON().with_variant(JSONB(), "postgresql")

ENTITY_SITE = "site"
ENTITY_WORK_ITEM = "work_item"
ENTITY_VILLAGE = "village"


class RecordCorrection(Base):
    __tablename__ = "record_corrections"
    __table_args__ = (Index("ix_record_corrections_work_item", "work_item_id", "corrected_at"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    work_item_id: Mapped[int] = mapped_column(ForeignKey("work_items.id"), nullable=False)
    corrected_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    corrected_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    #: [{"name": "DT contractor", "from": "Raad", "to": "Infinitel"}]
    changes: Mapped[list] = mapped_column(_JSON, nullable=False)
    #: The villages it is about; empty when it is about the site.
    village_ids: Mapped[list] = mapped_column(_JSON, nullable=False)


class CpmKeptValue(Base):
    __tablename__ = "cpm_kept_values"
    __table_args__ = (UniqueConstraint("entity", "entity_id", "field", name="uq_cpm_kept_value"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    entity: Mapped[str] = mapped_column(String(20), nullable=False)  # site|work_item|village
    entity_id: Mapped[int] = mapped_column(Integer, nullable=False)
    field: Mapped[str] = mapped_column(String(40), nullable=False)
    #: What the newest CPM file says, as the page shows it.
    cpm_value: Mapped[str | None] = mapped_column(Text)
