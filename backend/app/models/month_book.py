"""Month book (UEP-48): every Shamsi month, frozen at its end.

``month_book_snapshots`` holds one row per month and scope with exactly what
the page shows, as JSON (``payload``), so a frozen month never changes when
the data under it does. The PM note is the only column a frozen month lets
anyone edit. ``month_book_snapshot_history`` keeps each payload a reopen
replaced. The DT-only ``monthly_snapshots`` table is a different thing and
stays as it is.
"""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import JSON, Boolean, CheckConstraint, DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

#: JSONB on PostgreSQL, plain JSON on SQLite (the test database).
JSON_DOC = JSON().with_variant(JSONB(), "postgresql")

SCOPE_COUNTRY = "country"


class MonthBookSnapshot(Base):
    __tablename__ = "month_book_snapshots"
    __table_args__ = (
        UniqueConstraint("shamsi_year", "shamsi_month", "scope_kind", "scope_key",
                         name="uq_month_book_month_scope"),
        CheckConstraint("shamsi_month BETWEEN 1 AND 12", name="ck_month_book_month"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    shamsi_year: Mapped[int] = mapped_column(Integer, nullable=False)
    shamsi_month: Mapped[int] = mapped_column(Integer, nullable=False)
    scope_kind: Mapped[str] = mapped_column(String(20), nullable=False, default=SCOPE_COUNTRY)
    #: Null for the whole country. (A unique constraint treats two NULLs as
    #: different, so the freeze job also checks before it writes.)
    scope_key: Mapped[str | None] = mapped_column(String(120))
    frozen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    payload: Mapped[dict] = mapped_column(JSON_DOC, nullable=False)
    schema_version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    #: Rebuilt from later data by the one-off backfill, not frozen on the day.
    backfilled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    note: Mapped[str | None] = mapped_column(Text)
    note_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    note_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class MonthBookSnapshotHistory(Base):
    """A payload a reopen replaced, with who reopened it and why."""

    __tablename__ = "month_book_snapshot_history"
    __table_args__ = (Index("ix_month_book_history_snapshot", "snapshot_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    snapshot_id: Mapped[int] = mapped_column(
        ForeignKey("month_book_snapshots.id", ondelete="CASCADE"), nullable=False
    )
    frozen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    payload: Mapped[dict] = mapped_column(JSON_DOC, nullable=False)
    schema_version: Mapped[int] = mapped_column(Integer, nullable=False)
    backfilled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    reopened_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    reopened_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
