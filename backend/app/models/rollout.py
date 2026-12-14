"""Who gets Rollout today by email every Monday (UEP-55)."""
from __future__ import annotations

from datetime import date

from sqlalchemy import Date, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class RolloutSubscription(Base):
    __tablename__ = "rollout_subscriptions"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    #: The Monday last sent: at most one email a week.
    last_sent_on: Mapped[date | None] = mapped_column(Date)
