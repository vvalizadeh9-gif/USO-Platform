"""Read state of the header notification center (UEP-41).

The feed itself is derived (``services/notifications/feed.py``): nothing is
written when something happens. What is stored is only what a person has
read, so it follows them from one computer to another:

* ``users.notifications_read_all_at`` -- "Mark all as read": every item at or
  before it is read;
* ``notification_reads`` -- one row per item opened since, keyed by the item's
  stable key (``sub:123:returned``). Rows older than the feed's 30 days are
  pruned on write.

The older ``notifications`` table (``audit.notify``) is not this feed.
"""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class NotificationRead(Base):
    __tablename__ = "notification_reads"
    __table_args__ = (UniqueConstraint("user_id", "item_key", name="uq_notification_reads_user_item"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    item_key: Mapped[str] = mapped_column(String(80), nullable=False)
    read_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
