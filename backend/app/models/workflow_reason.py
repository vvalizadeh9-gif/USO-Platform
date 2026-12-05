"""The reasons people pick (UEP-40, Admin › Reasons).

``dt_send_back``: why a PM or coordinator sends a drive test back.
``validation_return``: why a filing goes back to the contractor in ICT / CRA
validation. The decision itself still stores the reason's text
(``drive_tests.coordinator_comment``, the submission's review comment), so an
old record keeps the wording it was given.

Never deleted: ``active`` hides a reason from the pickers. Rejection categories
have their own table (``acceptance_rejection_categories``).
"""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, DateTime, Index, Integer, String, func, sql
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

DT_SEND_BACK = "dt_send_back"
VALIDATION_RETURN = "validation_return"
REASON_KINDS = (DT_SEND_BACK, VALIDATION_RETURN)


class WorkflowReason(Base):
    __tablename__ = "workflow_reasons"
    __table_args__ = (
        CheckConstraint("kind IN ('dt_send_back', 'validation_return')", name="ck_workflow_reasons_kind"),
        Index("ix_workflow_reasons_kind_sort", "kind", "sort"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    kind: Mapped[str] = mapped_column(String(30), nullable=False)
    label: Mapped[str] = mapped_column(String(80), nullable=False)
    sort: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default=sql.true())
    needs_note: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default=sql.false())
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now()
    )
