"""Emails to the admins when something is wrong, and when it is over.

The hourly round (services/daily_jobs.py) reads the same verdict as Admin >
System. A new problem is one email; it is not repeated while the problem
lasts, and one more email says when it ended. A round in which no mail could
be sent changes nothing, so the next one tries again.

This cannot say that UEP itself is down. Something outside has to ask
/api/health/ready for that: RUNBOOK.md, "When UEP is down, who is told".
"""
from __future__ import annotations

import logging
from datetime import datetime, timedelta
from html import escape

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import user_status
from app.core.config import get_settings
from app.models.access import SystemAlert
from app.models.reference import Role, User
from app.services import backup_files, system_health
from app.services.mailer import MailNotConfigured, Mailer, Message, SmtpMailer

log = logging.getLogger("uep.alerts")

#: In one hour. A browser with a bad add-on is one error; ten is a pattern.
ERRORS_AN_HOUR = 10
SLOW_PAGES_AN_HOUR = 10


def problems(db: Session, now: datetime) -> dict[str, str]:
    """What is wrong now, by name."""
    fresh = system_health.freshness_block(db)
    verdict = system_health.verdict(
        db_ok=True, migrations=fresh["migrations"], backups=system_health.backups_block(db, now.date()),
        freshness=fresh, k8s=system_health.kubernetes(),
    )
    found = dict(verdict.keyed)
    if (copy := backup_files.waiting(db, now)) and copy["kind"] == "late":
        found["nightly_copy"] = "The nightly copy of UEP stopped"
    since = now - timedelta(hours=1)
    if (errors := system_health.errors_since(db, since)) >= ERRORS_AN_HOUR:
        found["errors"] = f"{errors} errors in the last hour"
    if (slow := system_health.slow_pages_since(db, since)) >= SLOW_PAGES_AN_HOUR:
        found["slow"] = f"{slow} pages took more than 10 seconds in the last hour"
    return found


def _render(started: list[str], ended: list[str]) -> tuple[str, str, str]:
    subject = f"UEP: {started[0]}" if started else "UEP: solved"
    if len(started) > 1:
        subject += f" and {len(started) - 1} more"
    address = f"{get_settings().app_base_url.rstrip('/')}/admin/system"
    blocks = [(title, lines) for title, lines in (("Needs you", started), ("Solved", ended)) if lines]
    text = "\n\n".join(f"{title}\n" + "\n".join(f"- {line}" for line in lines) for title, lines in blocks)
    html = "".join(
        f"<h3>{title}</h3><ul>{''.join(f'<li>{escape(line)}</li>' for line in lines)}</ul>" for title, lines in blocks
    )
    return subject, f"{text}\n\n{address}\n", f'{html}<p><a href="{escape(address)}">Open System in UEP</a></p>'


def check(db: Session, now: datetime, mailer: Mailer | None = None) -> dict | None:
    """Compare with the open alerts and send what changed. Returns the names
    that started and ended, or None when nobody could be told."""
    found = problems(db, now)
    open_alerts = {a.key: a for a in db.scalars(select(SystemAlert).where(SystemAlert.closed_at.is_(None)))}
    started = [key for key in found if key not in open_alerts]
    ended = [key for key in open_alerts if key not in found]
    if not started and not ended:
        return {"started": [], "ended": []}
    for key in started:
        # In the log as well, for whoever collects it.
        log.error("system problem: %s", found[key], extra={"problem": key})

    emails = db.scalars(
        select(User.email).join(Role, Role.id == User.role_id)
        .where(Role.name == "Admin", User.status == user_status.ACTIVE, User.email.is_not(None), User.email != "")
    ).all()
    subject, text, html = _render([found[k] for k in started], [open_alerts[k].message for k in ended])
    mailer = mailer or SmtpMailer()
    sent = 0
    for email in emails:
        try:
            mailer.send(Message(email, subject, text, html))
            sent += 1
        except MailNotConfigured:
            log.warning("system alert not emailed: SMTP_HOST is not set")
            break
        except Exception:  # noqa: BLE001 - one refused address must not stop the rest
            log.exception("system alert email failed")
    if not sent:
        return None
    for key in started:
        db.add(SystemAlert(key=key, message=found[key][:500], opened_at=now))
    for key in ended:
        open_alerts[key].closed_at = now
    db.flush()
    return {"started": started, "ended": ended}
