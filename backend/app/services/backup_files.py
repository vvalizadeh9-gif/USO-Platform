"""The backup file an Admin makes and downloads (UEP-98).

``pg_dump`` reads the whole database at one moment, ``openssl`` locks the
stream with the password the Admin chose, and the result is written to the
database in parts. The password is never stored or logged. After a week the
file is deleted.

It is the same kind of file scripts/backup.sh puts on the other machine, so
scripts/restore.sh opens it. The uploaded documents are not in it: they can be
tens of gigabytes, and the nightly backup copies them.

One file is made at a time, in a thread of the pod that was asked. That pod
holds a PostgreSQL advisory lock meanwhile, so a file that is "being made" with
nobody holding the lock belonged to a pod that stopped.
"""
from __future__ import annotations

import hashlib
import logging
import os
import shutil
import subprocess
import tempfile
import threading
from collections.abc import Iterator
from datetime import datetime, timedelta, timezone

from sqlalchemy import Connection, delete, func, select, text, update
from sqlalchemy.engine import URL
from sqlalchemy.orm import Session

from app.core import audit_actions, jalali
from app.core.config import get_settings
from app.core.database import SessionLocal, engine
from app.models.backup_file import FAILED, MAKING, READY, BackupFile, BackupFilePart
from app.models.reference import User
from app.models.stored_file import StoredFile
from app.services.audit import record_audit

log = logging.getLogger("uep.backup_files")

KEEP_DAYS = 7
#: Each one is a copy of UEP inside UEP's own database.
MOST = 3
PART_BYTES = 4 * 1024 * 1024
LOCK_KEY = int.from_bytes(hashlib.sha256(b"uep-backup-file").digest()[:8], "big", signed=True)
#: Where backend/Dockerfile puts PostgreSQL's own tool, with its libraries.
IMAGE_TOOLS = "/opt/pgdump"
#: The cipher of scripts/backup-lib.sh (seal_and_send, unseal).
SEAL = ["enc", "-aes-256-cbc", "-pbkdf2", "-iter", "600000", "-salt"]


class CannotMake(Exception):
    """Why no file can be made now, for the person who asked."""


def _pg_dump() -> str | None:
    path = f"{IMAGE_TOOLS}/pg_dump"
    return path if os.path.exists(path) else shutil.which("pg_dump")


def _environment(url: URL, tool: str) -> dict[str, str]:
    """How pg_dump finds the database. The password never goes on a command line."""
    env = {**os.environ, "PGHOST": url.host or "", "PGPORT": str(url.port or 5432),
           "PGUSER": url.username or "", "PGPASSWORD": url.password or "", "PGDATABASE": url.database or ""}
    for option, name in (("sslmode", "PGSSLMODE"), ("sslrootcert", "PGSSLROOTCERT"),
                         ("connect_timeout", "PGCONNECT_TIMEOUT")):
        if option in url.query:
            env[name] = str(url.query[option])
    if tool.startswith(IMAGE_TOOLS):
        env["LD_LIBRARY_PATH"] = f"{IMAGE_TOOLS}/lib"
    return env


def _sealed_dump(password: str) -> Iterator[bytes]:
    """The encrypted dump in parts. Raises when either program did not finish well."""
    tool = _pg_dump()
    key_out, key_in = os.pipe()
    os.write(key_in, password.encode() + b"\n")
    os.close(key_in)
    programs: list[subprocess.Popen] = []
    with tempfile.TemporaryFile() as said:
        try:
            try:
                dump = subprocess.Popen(
                    [tool, "-Fc", "--lock-wait-timeout=30s", "--exclude-table-data=stored_files",
                     "--exclude-table-data=backup_file*"],
                    stdout=subprocess.PIPE, stderr=said, env=_environment(get_settings().sqlalchemy_url, tool),
                )
                programs.append(dump)
                seal = subprocess.Popen(["openssl", *SEAL, "-pass", f"fd:{key_out}"], stdin=dump.stdout,
                                        stdout=subprocess.PIPE, stderr=said, pass_fds=(key_out,))
                programs.append(seal)
            finally:
                os.close(key_out)
            # openssl alone reads the dump now, so pg_dump notices if it stops.
            dump.stdout.close()
            while part := seal.stdout.read(PART_BYTES):
                yield part
            if seal.wait() or dump.wait():
                said.seek(0)
                raise RuntimeError(said.read(2000).decode(errors="replace").strip() or "pg_dump stopped")
        finally:
            for program in programs:
                program.kill()  # nothing to a program that has finished
                program.wait()
                program.stdout.close()


def _write(file_id: int, password: str, lock: Connection) -> None:
    db = SessionLocal()
    try:
        size = 0
        for number, part in enumerate(_sealed_dump(password)):
            db.add(BackupFilePart(file_id=file_id, number=number, content=part))
            db.commit()
            db.expunge_all()  # the parts stay in memory otherwise
            size += len(part)
        db.execute(update(BackupFile).where(BackupFile.id == file_id).values(status=READY, size_bytes=size))
        db.commit()
    except Exception:  # noqa: BLE001 - told on the page; the log has the reason
        log.exception("backup file failed", extra={"backup_file_id": file_id})
        db.rollback()
        _fail(db, [file_id])
        db.commit()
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


def available() -> bool:
    return engine.dialect.name == "postgresql" and bool(_pg_dump()) and bool(shutil.which("openssl"))


def make(db: Session, user: User, password: str) -> BackupFile:
    """Start a new file and return its row, still being made."""
    if not available():
        raise CannotMake("This server has no backup program. Ask IT to deploy the newest backend image.")
    lock = engine.connect()
    try:
        got = lock.scalar(text("SELECT pg_try_advisory_lock(:k)"), {"k": LOCK_KEY})
        lock.commit()
    except Exception:
        lock.close()
        raise
    if not got:
        lock.close()
        raise CannotMake("A backup file is being made right now. Wait until it is ready.")
    try:
        now = datetime.now(timezone.utc)
        # The lock is ours, so whatever still says "making" was left behind.
        db.execute(delete(BackupFile).where(BackupFile.status != READY))
        delete_expired(db, now)
        if (db.scalar(select(func.count()).select_from(BackupFile)) or 0) >= MOST:
            raise CannotMake(f"There are {MOST} backup files already. Delete one first.")
        row = BackupFile(
            filename=f"uep-export-{now.astimezone(jalali.TEHRAN):%Y-%m-%d_%H%M}.dump.enc", status=MAKING, size_bytes=0,
            made_by=user.id, made_at=now, expires_at=now + timedelta(days=KEEP_DAYS),
        )
        db.add(row)
        db.flush()
        record_audit(db, user_id=user.id, action=audit_actions.BACKUP_FILE_MADE, module="Admin",
                     entity_type="BackupFile", entity_id=row.id, new_value={"filename": row.filename})
        db.commit()
        threading.Thread(target=_write, args=(row.id, password, lock), name="uep-backup-file", daemon=True).start()
    except BaseException:
        db.rollback()
        _unlock(lock)
        raise
    return row


def _settle(db: Session) -> None:
    """A file whose pod stopped half way is not coming any more."""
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
    """The files of the last week, newest first, and what is not inside them."""
    _settle(db)
    rows = db.execute(
        select(BackupFile, User.full_name).outerjoin(User, User.id == BackupFile.made_by)
        .where(BackupFile.expires_at > datetime.now(timezone.utc)).order_by(BackupFile.id.desc())
    ).all()
    count, size = db.execute(select(func.count(), func.coalesce(func.sum(StoredFile.size_bytes), 0))).one()
    return {
        "available": available(), "keep_days": KEEP_DAYS, "most": MOST,
        "documents": {"count": count, "bytes": int(size)},
        "files": [
            {"id": f.id, "filename": f.filename, "status": f.status, "size_bytes": f.size_bytes, "made_by": name,
             "made_at": f.made_at, "expires_at": f.expires_at, "downloaded_at": f.downloaded_at}
            for f, name in rows
        ],
    }


def ready(db: Session, file_id: int) -> BackupFile | None:
    """A file that can be downloaded now: finished, and not older than a week."""
    return db.scalar(select(BackupFile).where(
        BackupFile.id == file_id, BackupFile.status == READY, BackupFile.expires_at > datetime.now(timezone.utc)))


def parts(file_id: int) -> Iterator[bytes]:
    """The file, one part in memory at a time, holding no database connection
    while the browser takes it."""
    number = 0
    while True:
        with SessionLocal() as db:
            content = db.scalar(select(BackupFilePart.content).where(
                BackupFilePart.file_id == file_id, BackupFilePart.number == number))
        if content is None:
            return
        yield bytes(content)
        number += 1


def remove(db: Session, row: BackupFile) -> None:
    db.execute(delete(BackupFilePart).where(BackupFilePart.file_id == row.id))
    db.delete(row)
