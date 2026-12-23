"""Coordinator PIP: the number the PM gives one coordinator, per stream and month.

The Internal PIP of a month is the sum of these rows
(``services/pip_board.py`` keeps ``acceptance_monthly_targets`` equal to it).

Append-only: assigning, answering and deciding each add a version, so the
table is the history of every change -- who, when, the number before (the
previous version's) and after, and the comment.
"""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

#: The PM gave the number; the coordinator owes an answer.
PIP_ASSIGNED = "Assigned"
#: The coordinator accepted it.
PIP_CONFIRMED = "Confirmed"
#: The coordinator asked for ``asked_count`` instead; the PM owes a decision.
PIP_COMMENTED = "Commented"
#: The PM kept or changed the number after assigning it. Final by itself.
PIP_APPROVED = "Approved"


class CoordinatorPip(Base):
    """One version of one coordinator's PIP for one stream and Shamsi month."""

    __tablename__ = "coordinator_pips"
    __table_args__ = (
        UniqueConstraint(
            "coordinator_id", "stream", "shamsi_year", "shamsi_month", "version",
            name="uq_coordinator_pip_version",
        ),
        Index("ix_coordinator_pips_period", "shamsi_year", "shamsi_month"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    coordinator_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    #: DT, ICT or CRA (``pip_board.STREAMS``).
    stream: Mapped[str] = mapped_column(String(20), nullable=False)
    shamsi_year: Mapped[int] = mapped_column(Integer, nullable=False)
    shamsi_month: Mapped[int] = mapped_column(Integer, nullable=False)
    version: Mapped[int] = mapped_column(Integer, nullable=False)
    #: Exactly one row per coordinator, stream and month carries it; the
    #: service keeps that true, as for ``ContractorMonthlyPlan``.
    is_current: Mapped[bool] = mapped_column(Boolean, nullable=False)

    #: The PIP in force. A comment does not change it.
    count: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False)
    #: What the coordinator asked for and why. Kept on the PM's decision.
    asked_count: Mapped[int | None] = mapped_column(Integer)
    comment: Mapped[str | None] = mapped_column(Text)

    #: Who made this version, and when.
    set_by: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    set_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    #: When the PM last reminded a coordinator who has not answered.
    reminded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
