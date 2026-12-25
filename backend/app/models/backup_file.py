"""A backup file made in Admin > System > Backup, kept for a week (UEP-98).

UEP has no disk of its own on Kubernetes and runs as several pods, so the file
waits in the database, in parts, until it is downloaded. It is encrypted before
the first part is written. The backups leave the rows of both tables out:
otherwise each one would hold the ones before it.
"""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, Integer, LargeBinary, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

MAKING, READY, FAILED = "making", "ready", "failed"


class BackupFile(Base):
    __tablename__ = "backup_files"

    id: Mapped[int] = mapped_column(primary_key=True)
    filename: Mapped[str] = mapped_column(String(80), nullable=False)
    status: Mapped[str] = mapped_column(String(10), nullable=False, default=MAKING)
    size_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    made_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    made_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    downloaded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class BackupFilePart(Base):
    __tablename__ = "backup_file_parts"

    file_id: Mapped[int] = mapped_column(
        ForeignKey("backup_files.id", ondelete="CASCADE"), primary_key=True
    )
    number: Mapped[int] = mapped_column(Integer, primary_key=True)
    content: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
