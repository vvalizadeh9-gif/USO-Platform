"""What the CPM files said about ICT and CRA, over time (UEP-104)."""
from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import JSON, Boolean, Date, DateTime, ForeignKey, Index, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class CpmAcceptanceRecord(Base):
    """One village's ICT or CRA answer as a CPM file gave it.

    A row is written only when a file says something else than the file before
    it, so the rows of a village are its CPM history. ``fingerprint`` is what
    the file said, word for word; the other columns are how UEP reads it, and
    a PM or coordinator may correct those (``acceptance_cases.correction``).
    """

    __tablename__ = "cpm_acceptance_records"
    __table_args__ = (
        Index("ix_cpm_acc_village_authority", "village_id", "authority", "recorded_at"),
        Index("ix_cpm_acc_authority_recorded", "authority", "recorded_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    village_id: Mapped[int] = mapped_column(ForeignKey("villages.id"), nullable=False)
    authority: Mapped[str] = mapped_column(String(10), nullable=False)  # ICT|CRA
    import_batch_id: Mapped[int | None] = mapped_column(ForeignKey("cpm_import_batches.id"), index=True)
    #: When the file that first said this was imported.
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    #: CPM's ICT Status / CRA Status, as typed.
    status_text: Mapped[str | None] = mapped_column(String(60))
    #: {"2G": "Approved" | "Rejected" | "Pending"}
    techs: Mapped[dict] = mapped_column(JSON().with_variant(JSONB(), "postgresql"), nullable=False)
    #: Whether any technology is approved or rejected: History lists only these.
    decided: Mapped[bool] = mapped_column(Boolean, nullable=False)
    letter_number: Mapped[str | None] = mapped_column(String(120))
    letter_date: Mapped[date | None] = mapped_column(Date)
    comment: Mapped[str | None] = mapped_column(Text)
    fingerprint: Mapped[str] = mapped_column(String(64), nullable=False)

    village = relationship("Village")
