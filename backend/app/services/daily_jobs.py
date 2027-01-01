"""The two UEP-25 daily jobs, run inside the backend (no CronJob: prd-uep has
no quota for one).

* Take the System health snapshot (yesterday's, final; today's, so far).
* Delete expired access exceptions, logging each (they already stopped
  working at their expiry: core/access.py ignores them).
* Make the night's copy of UEP, and delete the ones older than a week (UEP-98).
* Expire Data import previews older than 24 hours (UEP-29).
* Recompute Explorer's cached lifecycle stage (UEP-28), in case a bulk write
  bypassed the listener that normally keeps it current.
* Email Rollout today to its subscribers on Monday from 08:00 Tehran (UEP-55),
  once a week each.
* Read the CPM workbooks imported before UEP-104 into the CPM history of ICT
  and CRA, each once (services/cpm_acceptance_history.py).
* Compare the CPM workbooks imported before UEP-113 with the one before each,
  once (services/cpm_comparison/store.py).
* Email the admins about a new problem on System health, and when it is over
  (services/system_alerts.py).

Every backend pod runs the loop, hourly. A PostgreSQL advisory lock, taken
for the transaction, lets only one pod do the work at a time; the others skip
that round. Both jobs are idempotent, so running hourly rather than once a
day only keeps today's snapshot fresh.

Turned off with ``UEP_DAILY_JOBS=off`` (the test suite, one-off scripts).
"""
from __future__ import annotations

import asyncio
import hashlib
import logging
import os
from datetime import datetime, timedelta, timezone

from sqlalchemy import text
from sqlalchemy.orm import Session

log = logging.getLogger("uep.daily_jobs")

LOCK_KEY = int.from_bytes(hashlib.sha256(b"uep-daily-jobs").digest()[:8], "big", signed=True)
INTERVAL_SECONDS = 3600
FIRST_RUN_AFTER_SECONDS = 90


def enabled() -> bool:
    return os.environ.get("UEP_DAILY_JOBS", "on").lower() not in ("off", "0", "false", "no")


def _take_lock(db: Session) -> bool:
    if db.get_bind().dialect.name != "postgresql":
        return True  # SQLite: one process, nothing to coordinate.
    return bool(db.execute(text("SELECT pg_try_advisory_xact_lock(:k)"), {"k": LOCK_KEY}).scalar())


def run_once(db: Session, now: datetime | None = None) -> dict | None:
    """Run both jobs if this pod gets the lock. Returns what was done, or None
    when another pod holds the lock."""
    from app.services import access_admin, backup_files, lifecycle_stage, rollout, system_alerts, system_health
    from app.services.data_import import batches as import_batches

    now = now or datetime.now(timezone.utc)
    if not _take_lock(db):
        db.rollback()
        return None
    expired = access_admin.expire_overrides(db, now)
    backup_files.delete_expired(db, now)
    today = now.date()
    system_health.take_snapshot(db, today - timedelta(days=1))
    system_health.take_snapshot(db, today)
    # UEP-28's safety net: rows a bulk UPDATE changed around the listener.
    restaged = lifecycle_stage.refresh_all(db)
    # UEP-29: Data import previews not confirmed within 24 hours.
    expired_previews = import_batches.expire_stale(db, now)
    # UEP-55: the Monday email, in its own savepoint for the same reason.
    try:
        with db.begin_nested():
            rollout_emails = rollout.send_due(db, now)
    except Exception:  # noqa: BLE001
        rollout_emails = None
        log.exception("rollout email failed; will retry next round")
    try:
        with db.begin_nested():
            alerts = system_alerts.check(db, now)
    except Exception:  # noqa: BLE001
        alerts = None
        log.exception("system alerts failed; will retry next round")
    db.commit()  # Also releases the transaction-scoped lock.
    if expired:
        log.info("expired access exceptions removed", extra={"count": expired})
    return {"expired_exceptions": expired, "snapshot": today.isoformat(), "restaged": restaged,
            "expired_previews": expired_previews, "rollout_emails": rollout_emails, "alerts": alerts}


def read_kept_cpm_files(db: Session) -> int:
    """Every kept CPM workbook that is not in the ICT and CRA history yet, one
    transaction each. After the first round there is nothing left to read."""
    from app.services import cpm_acceptance_history

    read = 0
    while _take_lock(db) and (batch := cpm_acceptance_history.next_unread(db)) is not None:
        changed = cpm_acceptance_history.read_kept_file(db, batch)
        db.commit()
        read += 1
        log.info("a kept CPM file was read into the history",
                 extra={"batch_id": batch.id, "count": changed})
    db.rollback()
    return read


def settle_cpm_changes(db: Session) -> int:
    """CPM changes of sites before on air that a release before UEP-117 left
    waiting for a PM. After the first round there is nothing left."""
    from app.services import cpm_auto

    settled = cpm_auto.settle_waiting(db) if _take_lock(db) else 0
    db.commit()
    if settled:
        log.info("CPM changes before on air were taken over", extra={"count": settled})
    return settled


def compare_kept_cpm_files(db: Session) -> int:
    """Every kept CPM workbook that was never compared with the one before it,
    one transaction each. One that fails is logged and tried again next round."""
    from app.services.cpm_comparison import store

    done = 0
    for batch_id in store.not_compared(db):
        if not _take_lock(db):
            break
        try:
            done += store.compare_kept(db, batch_id) is not None
            db.commit()
        except Exception:  # noqa: BLE001 -- one bad old file must not stop the rest
            db.rollback()
            log.exception("a kept CPM file could not be compared", extra={"batch_id": batch_id})
    db.rollback()
    return done


def _run_in_thread() -> None:
    from app.core.database import SessionLocal
    from app.services import backup_files

    db = SessionLocal()
    try:
        run_once(db)
        read_kept_cpm_files(db)
        compare_kept_cpm_files(db)
        settle_cpm_changes(db)
        backup_files.make_nightly(db)
    except Exception:  # noqa: BLE001 - one bad round must not stop the loop
        db.rollback()
        log.exception("daily jobs failed; will retry next round")
    finally:
        db.close()


async def loop() -> None:
    await asyncio.sleep(FIRST_RUN_AFTER_SECONDS)
    while True:
        await asyncio.to_thread(_run_in_thread)
        await asyncio.sleep(INTERVAL_SECONDS)
