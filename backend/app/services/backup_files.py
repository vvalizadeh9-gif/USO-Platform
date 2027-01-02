"""A copy of everything in UEP, every week, to keep outside UEP (UEP-98).

``pg_dump`` reads the whole database at one moment; the stream is sealed
(services/backup_seal.py) and waits in the database, in parts, for two weeks.
The uploaded documents are not copied then: they are already in the database and
never change. They follow the database part while the file is downloaded, so the
one file that reaches the Admin's computer holds everything.

The copy waits inside the database it is a copy of. It protects nothing until
somebody downloads it, so Admin > Today asks for that.

One copy is made at a time, in a thread of one pod. That pod holds a PostgreSQL
advisory lock meanwhile, so a copy that is "being made" with nobody holding the
lock belonged to a pod that stopped.
"""
from __future__ import annotations

import functools
import hashlib
import json
import logging
import os
import shutil
import subprocess
import tempfile
import threading
from collections.abc import Iterator
from datetime import datetime, timedelta, timezone
from html import escape

from sqlalchemy import Connection, delete, func, select, text, update
from sqlalchemy.engine import URL
from sqlalchemy.orm import Session

from app.core import audit_actions, jalali, user_status
from app.core.config import get_settings
from app.core.database import SessionLocal, engine
from app.models.backup_file import FAILED, MAKING, READY, BackupFile, BackupFileKey, BackupFilePart
from app.models.reference import Role, User
from app.models.stored_file import StoredFile
from app.services import backup_seal
from app.services.action_queues.sla import as_datetime
from app.services.audit import record_audit
from app.services.mailer import MailNotConfigured, Mailer, Message, SmtpMailer

log = logging.getLogger("uep.backup_files")

#: So a week's copy is still there when the next one is made, or fails.
KEEP_DAYS = 14
#: The two of two weeks, and those made by hand. Each is a copy of the data inside UEP.
MOST = 10
#: The week's copy is made in the first hourly round after Saturday 02:00, Tehran
#: time, so it is ready when the working week starts.
WEEKDAY, HOUR = 5, 2
EVERY = "Saturday after 02:00"
#: No copy for longer than this is a problem: a week and one more day of trying.
LATE_AFTER = timedelta(days=8)
PART_BYTES = 4 * 1024 * 1024
LOCK_KEY = int.from_bytes(hashlib.sha256(b"uep-backup-file").digest()[:8], "big", signed=True)
#: Where backend/Dockerfile puts PostgreSQL's own tools, with their libraries.
IMAGE_TOOLS = "/opt/pgtools"


class CannotMake(Exception):
    """Why no copy can be made now, for the person who asked."""


@functools.lru_cache(maxsize=1)
def _server_major() -> int:
    with engine.connect() as connection:
        return connection.dialect.server_version_info[0]


def _image_tools() -> str | None:
    """The image's set for this database: the oldest that is not older than the
    server. None where there is no such set (outside the image)."""
    if not os.path.isdir(IMAGE_TOOLS) or engine.dialect.name != "postgresql":
        return None
    fits = [int(v) for v in os.listdir(IMAGE_TOOLS) if v.isdigit() and int(v) >= _server_major()]
    return f"{IMAGE_TOOLS}/{min(fits)}" if fits else None


def tool(name: str) -> str | None:
    folder = _image_tools()
    return f"{folder}/{name}" if folder else shutil.which(name)


def environment(url: URL, options: str = "") -> dict[str, str]:
    """How PostgreSQL's tools find the database. The password never goes on a
    command line."""
    env = {**os.environ, "PGHOST": url.host or "", "PGPORT": str(url.port or 5432), "PGOPTIONS": options,
           "PGUSER": url.username or "", "PGPASSWORD": url.password or "", "PGDATABASE": url.database or ""}
    for option, name in (("sslmode", "PGSSLMODE"), ("sslrootcert", "PGSSLROOTCERT"),
                         ("connect_timeout", "PGCONNECT_TIMEOUT")):
        if option in url.query:
            env[name] = str(url.query[option])
    folder = _image_tools()
    if folder:
        env["LD_LIBRARY_PATH"] = f"{folder}/lib"
    fix = f"{IMAGE_TOOLS}/pg_version_fix.so"  # backend/pg_version_fix.c
    if os.path.exists(fix):
        env["LD_PRELOAD"] = fix
    return env


def available() -> bool:
    return engine.dialect.name == "postgresql" and all(tool(t) for t in ("pg_dump", "pg_restore", "psql"))


# --------------------------------------------------------------------------
# The password
# --------------------------------------------------------------------------
def key(db: Session) -> BackupFileKey | None:
    return db.scalar(select(BackupFileKey).order_by(BackupFileKey.id.desc()).limit(1))


def set_password(db: Session, user: User, password: str) -> None:
    """The copies made from now on open with this one; older ones keep theirs."""
    salt, public = backup_seal.new_key(password)
    db.add(BackupFileKey(salt=salt, public=public, set_by=user.full_name))
    record_audit(db, user_id=user.id, action=audit_actions.BACKUP_PASSWORD_SET, module="Admin",
                 entity_type="BackupFile", entity_id=None)


# --------------------------------------------------------------------------
# Making a copy
# --------------------------------------------------------------------------
def _dump() -> Iterator[bytes]:
    with tempfile.TemporaryFile() as said:
        # services/backup_restore.py leaves the same tables where they are.
        program = subprocess.Popen(
            [tool("pg_dump"), "-Fc", "--no-owner", "--no-privileges", "--lock-wait-timeout=30s",
             "--exclude-table=backup_file*", "--exclude-table=stored_files"],
            stdout=subprocess.PIPE, stderr=said, env=environment(get_settings().sqlalchemy_url))
        try:
            while piece := program.stdout.read(backup_seal.FRAME):
                yield piece
            if program.wait():
                said.seek(0)
                raise RuntimeError(said.read(2000).decode(errors="replace").strip() or "pg_dump stopped")
        finally:
            program.kill()  # nothing to a program that has finished
            program.wait()
            program.stdout.close()


def version(db: Session) -> str:
    return db.scalar(text("SELECT version_num FROM alembic_version"))


def _in_parts(pieces: Iterator[bytes]) -> Iterator[bytes]:
    held = bytearray()
    for piece in pieces:
        held += piece
        if len(held) >= PART_BYTES:
            yield bytes(held)
            held.clear()
    if held:
        yield bytes(held)


def _write(file_id: int, lock: Connection) -> bool:
    db = SessionLocal()
    try:
        row, lock_with = db.get(BackupFile, file_id), key(db)
        section = backup_seal.Section(lock_with.salt, lock_with.public, {
            "kind": "database", "made_at": row.made_at.isoformat(), "version": version(db)})
        db.commit()
        size = 0
        for number, part in enumerate(_in_parts(section.write(_dump()))):
            db.add(BackupFilePart(file_id=file_id, number=number, content=part))
            db.commit()
            db.expunge_all()  # the parts stay in memory otherwise
            size += len(part)
        # After the dump: a document uploaded in between is one too many, never
        # one missing.
        until = datetime.now(timezone.utc)
        count = db.scalar(select(func.count()).select_from(StoredFile).where(StoredFile.created_at <= until))
        db.execute(update(BackupFile).where(BackupFile.id == file_id).values(
            status=READY, size_bytes=size, documents_until=until, documents=count))
        db.commit()
        return True
    except Exception:  # noqa: BLE001 - told on the page; the log has the reason
        log.exception("copy of UEP failed", extra={"backup_file_id": file_id})
        db.rollback()
        _fail(db, [file_id])
        db.commit()
        return False
    finally:
        db.close()
        _unlock(lock)


def _unlock(lock: Connection) -> None:
    try:
        lock.execute(text("SELECT pg_advisory_unlock(:k)"), {"k": LOCK_KEY})
        lock.commit()
    except Exception:  # noqa: BLE001
        lock.invalidate()  # closing the connection releases it too
    finally:
        lock.close()


def _fail(db: Session, ids: list[int]) -> None:
    db.execute(delete(BackupFilePart).where(BackupFilePart.file_id.in_(ids)))
    db.execute(update(BackupFile).where(BackupFile.id.in_(ids)).values(status=FAILED, size_bytes=0))


def make(db: Session, user: User | None, *, wait: bool = False) -> BackupFile:
    """Start a copy and return its row, still being made. ``user`` is None for
    the one UEP makes by itself. ``wait``: return when it is finished."""
    if not available():
        raise CannotMake("This server has no backup program. Ask IT to deploy the newest backend image.")
    if key(db) is None:
        raise CannotMake("Choose a password for the copies first.")
    lock = engine.connect()
    try:
        got = lock.scalar(text("SELECT pg_try_advisory_lock(:k)"), {"k": LOCK_KEY})
        lock.commit()
    except Exception:
        lock.close()
        raise
    if not got:
        lock.close()
        raise CannotMake("A copy is being made right now. Wait until it is ready.")
    try:
        now = datetime.now(timezone.utc)
        # The lock is ours, so whatever still says "making" was left behind.
        db.execute(delete(BackupFile).where(BackupFile.status != READY))
        delete_expired(db, now)
        if user and (db.scalar(select(func.count()).select_from(BackupFile)) or 0) >= MOST:
            raise CannotMake(f"There are {MOST} copies already. Delete one first.")
        row = BackupFile(
            filename=f"uep-{now.astimezone(jalali.TEHRAN):%Y-%m-%d-%H%M}.uepcopy", status=MAKING, size_bytes=0,
            nightly=user is None, made_by=user.full_name if user else None, made_at=now, documents=0,
            expires_at=now + timedelta(days=KEEP_DAYS),
        )
        db.add(row)
        db.flush()
        if user:
            record_audit(db, user_id=user.id, action=audit_actions.BACKUP_FILE_MADE, module="Admin",
                         entity_type="BackupFile", entity_id=row.id, new_value={"filename": row.filename})
        db.commit()
    except BaseException:
        db.rollback()
        _unlock(lock)
        raise
    if wait:
        if not _write(row.id, lock):
            raise CannotMake("The copy could not be made. The reason is in the log of the backend.")
        db.refresh(row)
    else:
        threading.Thread(target=_write, args=(row.id, lock), name="uep-backup-file", daemon=True).start()
    return row


def make_weekly(db: Session, now: datetime | None = None, mailer: Mailer | None = None) -> BackupFile | None:
    """This week's copy, if there is none yet. Asked every hour
    (services/daily_jobs.py), so one that failed is tried again. The very first
    is made in the hour after the password is chosen, on any day."""
    now = (now or datetime.now(timezone.utc)).astimezone(jalali.TEHRAN)
    if not available() or key(db) is None:
        return None
    due = now.replace(hour=HOUR, minute=0, second=0, microsecond=0) - timedelta(days=(now.weekday() - WEEKDAY) % 7)
    if due > now:
        due -= timedelta(days=7)
    due = due.astimezone(timezone.utc)  # as the rows are written; SQLite compares the digits
    if db.scalar(select(BackupFile.id).where(
            BackupFile.nightly, BackupFile.status == READY, BackupFile.made_at >= due)):
        return None
    try:
        row = make(db, None, wait=True)
    except CannotMake as exc:
        log.warning("this week's copy was not made: %s", exc)
        return None
    _tell(db, row, mailer or SmtpMailer())
    return row


def _tell(db: Session, row: BackupFile, mailer: Mailer) -> None:
    """One short email to each Admin, with the page that has the download."""
    address = f"{get_settings().app_base_url.rstrip('/')}/admin/system?view=backup"
    words = (f"The copy of UEP from {row.made_at.astimezone(jalali.TEHRAN):%d %B %Y, %H:%M} is ready. "
             f"Download it to your computer: UEP deletes it after {KEEP_DAYS} days.")
    emails = db.scalars(select(User.email).join(Role, Role.id == User.role_id).where(
        Role.name == "Admin", User.status == user_status.ACTIVE, User.email.is_not(None), User.email != "")).all()
    for email in emails:
        try:
            mailer.send(Message(email, "UEP: this week's copy is ready", f"{words}\n\n{address}\n",
                                f'<p>{escape(words)}</p><p><a href="{escape(address)}">Open the download</a></p>'))
        except MailNotConfigured:
            log.info("nobody was emailed about this week's copy: SMTP_HOST is not set")
            return
        except Exception:  # noqa: BLE001 - one refused address must not stop the rest
            log.exception("email about this week's copy failed")


# --------------------------------------------------------------------------
# What there is
# --------------------------------------------------------------------------
def _settle(db: Session) -> None:
    """A copy whose pod stopped half way is not coming any more."""
    making = db.scalars(select(BackupFile.id).where(BackupFile.status == MAKING)).all()
    if not making or engine.dialect.name != "postgresql":
        return
    if db.scalar(text("SELECT pg_try_advisory_xact_lock(:k)"), {"k": LOCK_KEY}):
        # Read again: it may have become ready between the two questions.
        making = db.scalars(select(BackupFile.id).where(BackupFile.status == MAKING)).all()
        if making:
            _fail(db, list(making))
    db.commit()


def delete_expired(db: Session, now: datetime) -> None:
    old = select(BackupFile.id).where(BackupFile.expires_at <= now)
    db.execute(delete(BackupFilePart).where(BackupFilePart.file_id.in_(old)))
    db.execute(delete(BackupFile).where(BackupFile.expires_at <= now))


def page(db: Session) -> dict:
    """The copies of the last week, newest first."""
    _settle(db)
    rows = db.scalars(select(BackupFile).where(BackupFile.expires_at > datetime.now(timezone.utc))
                      .order_by(BackupFile.id.desc())).all()
    lock_with = key(db)
    files = []
    for f in rows:
        count, size = documents_of(db, f) if f.status == READY else (0, 0)
        files.append({
            "id": f.id, "filename": f.filename, "status": f.status, "nightly": f.nightly, "made_by": f.made_by,
            "size_bytes": f.size_bytes + size, "documents": count, "missing": max(0, f.documents - count),
            "made_at": f.made_at, "expires_at": f.expires_at, "downloaded_at": f.downloaded_at,
        })
    return {"available": available(), "keep_days": KEEP_DAYS, "every": EVERY, "files": files,
            "password": {"set_by": lock_with.set_by, "set_at": lock_with.created_at} if lock_with else None}


def waiting(db: Session, now: datetime | None = None) -> dict | None:
    """What Admin > Today asks about the weekly copy: to choose the password,
    that it stopped, or to download the newest. None: nothing to do."""
    if not available():
        return None
    now = now or datetime.now(timezone.utc)
    lock_with = key(db)
    if lock_with is None:
        return {"kind": "password"}
    last = db.scalar(select(BackupFile).where(BackupFile.status == READY, BackupFile.expires_at > now)
                     .order_by(BackupFile.id.desc()).limit(1))
    since = as_datetime(last.made_at if last else lock_with.created_at)
    if now - since > LATE_AFTER:
        return {"kind": "late", "since": since}
    if last and last.downloaded_at is None:
        return {"kind": "download", "id": last.id, "made_at": last.made_at}
    return None


def ready(db: Session, file_id: int) -> BackupFile | None:
    """A copy that can be downloaded now: finished, and not too old."""
    return db.scalar(select(BackupFile).where(
        BackupFile.id == file_id, BackupFile.status == READY, BackupFile.expires_at > datetime.now(timezone.utc)))


# --------------------------------------------------------------------------
# The file that is downloaded
# --------------------------------------------------------------------------
def documents_of(db: Session, row: BackupFile) -> tuple[int, int]:
    count, size = db.execute(select(func.count(), func.coalesce(func.sum(StoredFile.size_bytes), 0))
                             .where(StoredFile.created_at <= row.documents_until)).one()
    return count, int(size)


def _label(sha256, extension, size, retain, created, updated) -> bytes:
    """What stands before a document: 4 bytes length, then this."""
    words = json.dumps([sha256, extension, size, retain, created.isoformat(), updated.isoformat()]).encode()
    return len(words).to_bytes(4, "big") + words


class Download:
    """The whole file: the database part, then every document."""

    def __init__(self, db: Session, row: BackupFile) -> None:
        self.file_id, self.database_bytes = row.id, row.size_bytes
        self.labels = [(d.sha256, d.size_bytes, _label(*d)) for d in db.execute(
            select(StoredFile.sha256, StoredFile.extension, StoredFile.size_bytes, StoredFile.retain,
                   StoredFile.created_at, StoredFile.updated_at)
            .where(StoredFile.created_at <= row.documents_until).order_by(StoredFile.sha256))]
        # The key it was made with, not a newer one: one file, one password.
        first = db.scalar(select(BackupFilePart.content).where(
            BackupFilePart.file_id == row.id, BackupFilePart.number == 0))
        heading = json.loads(bytes(first[4:4 + int.from_bytes(first[:4], "big")]))
        self.section = backup_seal.Section(heading["salt"], heading["public"], {
            "kind": "documents", "count": len(self.labels)})
        plain = sum(len(label) + size for _, size, label in self.labels) + 4
        self.size = len(backup_seal.MAGIC) + self.database_bytes + backup_seal.sealed_size(self.section.heading, plain)

    def __iter__(self) -> Iterator[bytes]:
        """One piece in memory at a time, holding no database connection while
        the browser takes it."""
        yield backup_seal.MAGIC
        number = 0
        while (part := self._one(select(BackupFilePart.content).where(
                BackupFilePart.file_id == self.file_id, BackupFilePart.number == number))) is not None:
            yield part
            number += 1
        yield from self.section.write(self._documents())

    def _documents(self) -> Iterator[bytes]:
        for sha256, size, label in self.labels:
            content = self._one(select(StoredFile.content).where(StoredFile.sha256 == sha256))
            # The browser was told the size, so it reports a download that stops here.
            if content is None or len(content) != size:
                raise RuntimeError(f"document {sha256} went away during the download")
            yield label
            yield content
        yield bytes(4)

    @staticmethod
    def _one(query) -> bytes | None:
        with SessionLocal() as db:
            content = db.scalar(query)
        return None if content is None else bytes(content)


def remove(db: Session, row: BackupFile) -> None:
    db.execute(delete(BackupFilePart).where(BackupFilePart.file_id == row.id))
    db.delete(row)
