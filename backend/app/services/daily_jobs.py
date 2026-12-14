"""The two UEP-25 daily jobs, run inside the backend (no CronJob: prd-uep has
no quota for one).

* Take the System health snapshot (yesterday's, final; today's, so far).
* Delete expired access exceptions, logging each (they already stopped
  working at their expiry: core/access.py ignores them).
* Expire Data import previews older than 24 hours (UEP-29).
* Recompute Explorer's cached lifecycle stage (UEP-28), in case a bulk write
  bypassed the listener that normally keeps it current.
* Freeze the Month book month that has just closed (UEP-48), once: a month
  that has a row is never touched again.
* Email Rollout today to its subscribers on Monday from 08:00 Tehran (UEP-55),
  once a week each.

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
    from app.services import access_admin, lifecycle_stage, rollout, system_health
    from app.services.data_import import batches as import_batches
    from app.services.month_book import store as month_book

    now = now or datetime.now(timezone.utc)
    if not _take_lock(db):
        db.rollback()
        return None
    expired = access_admin.expire_overrides(db, now)
    today = now.date()
    system_health.take_snapshot(db, today - timedelta(days=1))
    system_health.take_snapshot(db, today)
    # UEP-28's safety net: rows a bulk UPDATE changed around the listener.
    restaged = lifecycle_stage.refresh_all(db)
    # UEP-29: Data import previews not confirmed within 24 hours.
    expired_previews = import_batches.expire_stale(db, now)
    # UEP-48: after 23:59 Tehran time on a month's last day, freeze it.
    # Its own savepoint: a month that cannot be computed is logged and retried
    # next round, and never undoes the jobs above.
    try:
        with db.begin_nested():
            frozen = month_book.freeze_due(db)
    except Exception:  # noqa: BLE001
        frozen = None
        log.exception("month book freeze failed; will retry next round")
    # UEP-55: the Monday email, in its own savepoint for the same reason.
    try:
        with db.begin_nested():
            rollout_emails = rollout.send_due(db, now)
    except Exception:  # noqa: BLE001
        rollout_emails = None
        log.exception("rollout email failed; will retry next round")
    db.commit()  # Also releases the transaction-scoped lock.
    if expired:
        log.info("expired access exceptions removed", extra={"count": expired})
    return {"expired_exceptions": expired, "snapshot": today.isoformat(), "restaged": restaged,
            "expired_previews": expired_previews, "month_book_frozen": frozen, "rollout_emails": rollout_emails}


def _run_in_thread() -> None:
    from app.core.database import SessionLocal

    db = SessionLocal()
    try:
        run_once(db)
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
