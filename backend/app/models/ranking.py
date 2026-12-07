"""Roles Performance, Ranking (UEP-44): what each ranked item is worth.

One row per item, edited by PM and Admin and saved for everyone at once. The
items and their starting points live in ``services/performance/ranking_rules``;
a missing row reads as its starting points, so the table only ever holds what
somebody changed or the migration seeded.
"""
from __future__ import annotations

from sqlalchemy import Boolean, CheckConstraint, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class RankingPointRule(Base):
    __tablename__ = "ranking_point_rules"
    __table_args__ = (
        CheckConstraint("points >= -10 AND points <= 20", name="ck_ranking_point_rules_points"),
    )

    item_key: Mapped[str] = mapped_column(String(20), primary_key=True)
    points: Mapped[int] = mapped_column(Integer, nullable=False)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    updated_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    # ``updated_at`` comes from Base.
