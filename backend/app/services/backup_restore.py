"""Putting a copy of UEP back (UEP-98). Replaces everything.

The file comes back in parts and waits in the database. Then, in a thread of one
pod:

1. **The whole file is read and checked.** Every byte is authenticated, and
   every uploaded document is compared with its SHA-256. Documents UEP does not
   have are added now: that changes nothing anybody sees.
2. **A copy of UEP as it is now** is made, kept for two weeks like any other.
3. **The data is replaced in one transaction.** Until its last moment everyone
   sees the old UEP, and if anything fails the old UEP simply stays.
4. A copy from an older version of UEP is brought to this version.

What stays: the tables of this feature (``backup_file*``), and the documents.
A later migration that changes one of those tables must cope with finding its
change already there, because a restore of an older copy runs it again.
"""
from __future__ import annotations

import hashlib
import json
import logging
import subprocess
import tempfile
import threading
import time
from collections.abc import Iterator
from datetime import datetime

from alembic.script import ScriptDirectory
from sqlalchemy import Connection, delete, select, text, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core import audit_actions
from app.core.config import get_settings
from app.core.database import SessionLocal, engine
from app.models.backup_file import (
    CHECKING,
    DONE,
    FAILED,
    RECEIVING,
    REPLACING,
    BackupFileRestore,
    BackupFileRestorePart,
)
from app.models.reference import User
from app.models.stored_file import StoredFile
from app.services import backup_files, backup_seal
from app.services.audit import record_audit
from app.services.system_health import _ALEMBIC_DIR

log = logging.getLogger("uep.backup_restore")

PHRASE = "REPLACE EVERYTHING"
#: One part of the upload. Well under every proxy's limit.
PART_BYTES = 8 * 1024 * 1024
LOCK_KEY = int.from_bytes(hashlib.sha256(b"uep-restore").digest()[:8], "big", signed=True)
TRIES = 3
LONGEST_DOCUMENT = 1024 * 1024 * 1024

#: Everything of UEP goes, except what this module reads from.
CLEAR = r"""
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tableowner = current_user
           AND tablename NOT LIKE 'backup\_file%' AND tablename <> 'stored_files' LOOP
    EXECUTE format('DROP TABLE public.%I CASCADE', r.tablename);
  END LOOP;
  FOR r IN SELECT sequencename FROM pg_sequences WHERE schemaname = 'public' AND sequenceowner = current_user
           AND sequencename NOT LIKE 'backup\_file%' LOOP
    EXECUTE format('DROP SEQUENCE IF EXISTS public.%I CASCADE', r.sequencename);
  END LOOP;
  FOR r IN SELECT t.typname FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
           WHERE n.nspname = 'public' AND t.typtype = 'e' AND pg_get_userbyid(t.typowner) = current_user LOOP
    EXECUTE format('DROP TYPE public.%I CASCADE', r.typname);
  END LOOP;
END $$;
"""


class CannotRestore(Exception):
    """Why this copy cannot be put back, for the person who asked."""


# --------------------------------------------------------------------------
# Receiving the file
# --------------------------------------------------------------------------
def begin(db: Session, user: User, filename: str, size: int) -> BackupFileRestore:
    if not backup_files.available():
        raise CannotRestore("This server has no backup program. Ask IT to deploy the newest backend image.")
    if _running(db):
        raise CannotRestore("A copy is being put back right now.")
    db.execute(delete(BackupFileRestorePart))
    db.execute(delete(BackupFileRestore))
    row = BackupFileRestore(filename=filename[:255], size_bytes=size, started_by=user.full_name)
    db.add(row)
    db.flush()
    return row


def receive(db: Session, restore_id: int, number: int, content: bytes) -> BackupFileRestore:
    row = db.get(BackupFileRestore, restore_id, with_for_update=True)
    if row is None or row.status != RECEIVING:
        raise CannotRestore("This upload was stopped. Start again.")
    if number == row.parts - 1:
        return row  # the answer to this part got lost, and the browser sent it again
    if number != row.parts or not content or row.received_bytes + len(content) > row.size_bytes:
        raise CannotRestore("The upload went wrong. Start again.")
    db.add(BackupFileRestorePart(restore_id=row.id, number=number, content=content))
    row.parts += 1
    row.received_bytes += len(content)
    return row


def cancel(db: Session) -> None:
    if _running(db):
        raise CannotRestore("It is too late to stop.")
    db.execute(delete(BackupFileRestorePart))
    db.execute(delete(BackupFileRestore))


def _running(db: Session) -> bool:
    """Whether a pod is putting a copy back. One that says so with nobody
    holding the lock belonged to a pod that stopped."""
    row = db.scalar(select(BackupFileRestore).where(BackupFileRestore.status.in_((CHECKING, REPLACING))))
    if row is None:
        return False
    if db.scalar(text("SELECT pg_try_advisory_xact_lock(:k)"), {"k": LOCK_KEY}):
        db.refresh(row)
        if row.status in (CHECKING, REPLACING):
            row.status, row.message = FAILED, "UEP was restarted meanwhile. Nothing was changed. Start again."
            db.commit()
        return False
    return True


def state(db: Session) -> dict | None:
    if engine.dialect.name == "postgresql":
        _running(db)
    row = db.scalar(select(BackupFileRestore).order_by(BackupFileRestore.id.desc()).limit(1))
    return row and {"id": row.id, "filename": row.filename, "status": row.status, "message": row.message,
                    "size_bytes": row.size_bytes, "received_bytes": row.received_bytes, "copy_of": row.copy_of,
                    "started_by": row.started_by, "at": row.updated_at}


# --------------------------------------------------------------------------
# Reading it
# --------------------------------------------------------------------------
def _parts(restore_id: int) -> Iterator[bytes]:
    number = 0
    while True:
        with SessionLocal() as db:
            content = db.scalar(select(BackupFileRestorePart.content).where(
                BackupFileRestorePart.restore_id == restore_id, BackupFileRestorePart.number == number))
        if content is None:
            return
        yield bytes(content)
        number += 1


def _open(restore_id: int, password: str) -> tuple[backup_seal.Source, dict, Iterator[bytes]]:
    source = backup_seal.Source(_parts(restore_id))
    backup_seal.read_magic(source)
    heading, content = backup_seal.read_section(source, password)
    return source, heading, content


def _versions() -> tuple[str, set[str]]:
    scripts = ScriptDirectory(_ALEMBIC_DIR)
    return scripts.get_current_head(), {s.revision for s in scripts.walk_revisions()}


def start(db: Session, restore_id: int, password: str, user: User) -> None:
    """Checks what can be checked at once, then works in a thread."""
    row = db.get(BackupFileRestore, restore_id)
    if row is None or row.status not in (RECEIVING, FAILED) or row.received_bytes != row.size_bytes:
        raise CannotRestore("The file is not here completely. Start again.")
    try:
        _, heading, _ = _open(restore_id, password)
    except backup_seal.WrongPassword:
        raise CannotRestore("This is not the password of this copy. Use the one that was set when it was made.") from None
    except backup_seal.NotACopy as exc:
        raise CannotRestore(str(exc)) from None
    if heading["version"] not in _versions()[1]:
        raise CannotRestore("This copy was made by a newer version of UEP. Update UEP first, then put it back.")
    lock = engine.connect()
    got = lock.scalar(text("SELECT pg_try_advisory_lock(:k)"), {"k": LOCK_KEY})
    lock.commit()
    if not got:
        lock.close()
        raise CannotRestore("A copy is being put back right now.")
    try:
        row.status, row.message, row.copy_of = CHECKING, None, datetime.fromisoformat(heading["made_at"])
        db.commit()
        threading.Thread(target=_work, args=(row.id, password, user.id, lock), name="uep-restore", daemon=True).start()
    except BaseException:
        db.rollback()
        lock.close()
        raise


# --------------------------------------------------------------------------
# Putting it back
# --------------------------------------------------------------------------
def _say(restore_id: int, **values) -> None:
    with SessionLocal() as db:
        db.execute(update(BackupFileRestore).where(BackupFileRestore.id == restore_id).values(**values))
        db.commit()


def _work(restore_id: int, password: str, user_id: int, lock: Connection) -> None:
    try:
        _check(restore_id, password)
        with SessionLocal() as db:
            user = db.get(User, user_id)
            if backup_files.key(db) is not None:
                backup_files.make(db, user, wait=True)
            filename = db.get(BackupFileRestore, restore_id).filename
            who = user.username, user.full_name
        _say(restore_id, status=REPLACING)
        keeper = lock.scalar(text("SELECT pg_backend_pid()"))
        lock.commit()
        for turn in range(1, TRIES + 1):
            try:
                _, heading, dump = _open(restore_id, password)
                _replace(dump, keeper)
                break
            except RuntimeError:
                # Somebody's work held a table for too long. Nothing was changed.
                if turn == TRIES:
                    raise
                log.warning("restore: try %d did not get through", turn, exc_info=True)
                time.sleep(5)
        _after(filename, heading, who, keeper)
        with SessionLocal() as db:
            db.execute(delete(BackupFileRestorePart))
            db.execute(update(BackupFileRestore).values(status=DONE, message=None))
            db.commit()
        log.warning("UEP was replaced by the copy %s", filename)
    except Exception as exc:  # noqa: BLE001 - told on the page; the log has the reason
        log.exception("restore failed")
        said = str(exc) if isinstance(exc, (backup_seal.NotACopy, CannotRestore, backup_files.CannotMake)) \
            else "It did not work. The reason is in the log of the backend."
        _say(restore_id, status=FAILED, message=f"{said} Check UEP before you try again." if _replaced(exc)
             else f"{said} Nothing was changed.")
    finally:
        try:
            lock.execute(text("SELECT pg_advisory_unlock(:k)"), {"k": LOCK_KEY})
            lock.commit()
        except Exception:  # noqa: BLE001
            lock.invalidate()
        lock.close()


class _AfterReplacing(Exception):
    """Something failed when the data was already replaced."""


def _replaced(exc: Exception) -> bool:
    return isinstance(exc, _AfterReplacing)


def _check(restore_id: int, password: str) -> None:
    """Read the file to its end. Adds the documents UEP does not have."""
    source, _, dump = _open(restore_id, password)
    for _ in dump:
        pass
    heading, content = backup_seal.read_section(source, password)
    inside = backup_seal.Source(content)
    count = 0
    while length := int.from_bytes(inside.take(4), "big"):
        sha256, extension, size, retain, created, updated = json.loads(inside.take(length))
        if size > LONGEST_DOCUMENT:
            raise backup_seal.NotACopy(backup_seal.DAMAGED)
        document = inside.take(size)
        if hashlib.sha256(document).hexdigest() != sha256:
            raise backup_seal.NotACopy(backup_seal.DAMAGED)
        with SessionLocal() as db:
            db.execute(insert(StoredFile).values(
                sha256=sha256, extension=extension, size_bytes=size, retain=retain, content=document,
                created_at=datetime.fromisoformat(created), updated_at=datetime.fromisoformat(updated),
            ).on_conflict_do_nothing())
            db.commit()
        count += 1
    if count != heading["count"]:
        raise backup_seal.NotACopy(backup_seal.DAMAGED)


def _replace(dump: Iterator[bytes], keeper: int) -> None:
    """Old tables out, the copy's in, in one transaction. ``COMMIT`` is sent
    only after the last byte was good, so a half copy is never kept."""
    url = get_settings().sqlalchemy_url
    with tempfile.TemporaryFile() as said:
        write = subprocess.Popen(
            [backup_files.tool("psql"), "-X", "-q", "-v", "ON_ERROR_STOP=1"], stdin=subprocess.PIPE,
            stdout=subprocess.DEVNULL, stderr=said,
            env=backup_files.environment(url, "-c lock_timeout=60s -c statement_timeout=0 -c client_min_messages=error"))
        read = None
        try:
            # Requests already running would hold the tables. They end with an
            # error; the new ones wait until the copy is in place.
            write.stdin.write((
                "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE usename = current_user AND "
                f"datname = current_database() AND pid NOT IN (pg_backend_pid(), {int(keeper)});\n"
                f"BEGIN;\n{CLEAR}\n").encode())
            write.stdin.flush()
            read = subprocess.Popen(
                [backup_files.tool("pg_restore"), "--no-owner", "--no-privileges", "-f", "-"],
                stdin=subprocess.PIPE, stdout=write.stdin, stderr=said, env=backup_files.environment(url))
            for piece in dump:
                read.stdin.write(piece)
            read.stdin.close()
            if read.wait():
                raise BrokenPipeError
            write.stdin.write(b"\nCOMMIT;\n")
            write.stdin.close()
            if write.wait():
                raise BrokenPipeError
        except BrokenPipeError:
            for program in (read, write):
                if program:
                    program.kill()
                    program.wait()
            said.seek(0)
            raise RuntimeError(said.read(2000).decode(errors="replace").strip() or "psql stopped") from None
        finally:
            for program in (read, write):
                if program:
                    program.kill()
                    program.wait()


def _after(filename: str, heading: dict, who: tuple[str, str], keeper: int) -> None:
    """In the restored UEP: this version's tables, who did it, and that everyone's
    access is read again."""
    try:
        if heading["version"] != _versions()[0]:
            from app.scripts.migrate_with_lock import apply_migrations
            apply_migrations()
        with SessionLocal() as db:
            username, name = who
            user_id = db.scalar(select(User.id).where(User.username == username))
            db.execute(text("UPDATE access_version SET version = version + 1000"))
            record_audit(db, user_id=user_id, action=audit_actions.BACKUP_RESTORED, module="Admin",
                         entity_type="BackupFile", entity_id=None,
                         new_value={"filename": filename, "copy_of": heading["made_at"], "by": name},
                         reason=f"UEP was replaced by the copy {filename}, by {name}")
            db.commit()
            # Other processes may still hold connections that remember the old
            # tables; they open new ones.
            db.execute(text("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE usename = current_user "
                            "AND datname = current_database() AND pid NOT IN (pg_backend_pid(), :keeper)"),
                       {"keeper": keeper})
            db.commit()
    except Exception as exc:
        raise _AfterReplacing(str(exc)) from exc


