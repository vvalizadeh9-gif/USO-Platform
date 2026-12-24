"""Budget source files (UEP-92).

Four Excel files feed the Budget page: the allocated budget, the price book,
the extra costs and ICT's depreciated list. Each upload is the full list of its
source. The file in use is the newest one that was not taken out, so taking one
out brings the one before it back.
"""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import JSON, DateTime, ForeignKey, Index, Integer, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

_JSON = JSON().with_variant(JSONB(), "postgresql")


class BudgetFile(Base):
    __tablename__ = "budget_files"
    __table_args__ = (Index("ix_budget_files_source", "source", "id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    #: allocated | prices | extra | depreciated (services/budget/sources.py).
    source: Mapped[str] = mapped_column(String(20), nullable=False)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    #: The original upload, in ``stored_files`` (retained).
    file_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    row_count: Mapped[int] = mapped_column(Integer, nullable=False)
    #: The file in one line ("10 years, 124.2 T").
    summary: Mapped[str] = mapped_column(String(200), nullable=False)
    #: The rows as read, by column key. Money is a whole number of rial.
    rows: Mapped[list] = mapped_column(_JSON, nullable=False, deferred=True)

    uploaded_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    uploaded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    taken_out_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    taken_out_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
