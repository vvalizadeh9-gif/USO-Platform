"""The weekly copy of everything in UEP, and putting one back (UEP-98).

UEP has no disk of its own on Kubernetes and runs as several pods, so a copy
waits in the database, in parts, until it is downloaded. It is sealed before the
first part is written. The uploaded documents are not copied a second time: they
are in ``stored_files`` and never change, so they join the file while it is
downloaded.

No table here has a foreign key to or from the rest of UEP. Every table whose
name starts with ``backup_file`` is left out of the copies and stays when one is
put back (services/backup_restore.py): a restore reads from these tables while
it replaces all others.
"""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import BigInteger, Boolean, DateTime, ForeignKey, Integer, LargeBinary, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

MAKING, READY, FAILED = "making", "ready", "failed"
RECEIVING, CHECKING, REPLACING, DONE = "receiving", "checking", "replacing", "done"


class BackupFileKey(Base):
    """What locks the copies. It can only lock: the password that opens them is
    not in UEP. The newest row counts."""

    __tablename__ = "backup_file_keys"

    id: Mapped[int] = mapped_column(primary_key=True)
    salt: Mapped[str] = mapped_column(String(64), nullable=False)
    public: Mapped[str] = mapped_column(String(64), nullable=False)
    set_by: Mapped[str | None] = mapped_column(String(255))


class BackupFile(Base):
    __tablename__ = "backup_files"

    id: Mapped[int] = mapped_column(primary_key=True)
    filename: Mapped[str] = mapped_column(String(80), nullable=False)
    status: Mapped[str] = mapped_column(String(10), nullable=False, default=MAKING)
    #: The database part, sealed. The documents come on top.
    size_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    #: Made by UEP itself, not by a person. (It was every night at first.)
    nightly: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    made_by: Mapped[str | None] = mapped_column(String(255))
    made_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    #: Every document uploaded until then belongs to this copy.
    documents_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    documents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    downloaded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class BackupFilePart(Base):
    __tablename__ = "backup_file_parts"

    file_id: Mapped[int] = mapped_column(ForeignKey("backup_files.id", ondelete="CASCADE"), primary_key=True)
    number: Mapped[int] = mapped_column(Integer, primary_key=True)
    content: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)


class BackupFileRestore(Base):
    """A copy sent back to UEP, and how far putting it back is."""

    __tablename__ = "backup_file_restores"

    id: Mapped[int] = mapped_column(primary_key=True)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    size_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False)
    received_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    parts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    status: Mapped[str] = mapped_column(String(10), nullable=False, default=RECEIVING)
    message: Mapped[str | None] = mapped_column(String(500))
    #: When the copy was made, once its heading was read.
    copy_of: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    started_by: Mapped[str] = mapped_column(String(255), nullable=False)


class BackupFileRestorePart(Base):
    __tablename__ = "backup_file_restore_parts"

    restore_id: Mapped[int] = mapped_column(
        ForeignKey("backup_file_restores.id", ondelete="CASCADE"), primary_key=True)
    number: Mapped[int] = mapped_column(Integer, primary_key=True)
    content: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
