"""Admin > Today (UEP-84): what waits for an administrator.

Password requests, CPM changes and the backup are read where they live. This
module adds the two things nobody kept a list of: sign-ins with a name UEP does
not know, and accounts nobody has used for a month. Closing one of those writes
an audit entry, and that entry is what takes it off the list: no table of its
own.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core import audit_actions, user_status
from app.models.acceptance import AuditLog
from app.models.reference import User
from app.services.audit import record_audit

#: How far back a wrong name still matters.
UNKNOWN_NAME_DAYS = 7
#: An account is quiet after this many days, and "keep" holds as long.
QUIET_DAYS = 30


def _aware(at: datetime) -> datetime:
    return at if at.tzinfo else at.replace(tzinfo=timezone.utc)


def _key(name: str) -> str:
    return name.strip().casefold()


def unknown_names(db: Session, now: datetime | None = None) -> list[dict]:
    """Names of the last week that belong to nobody, the latest first."""
    since = (now or datetime.now(timezone.utc)) - timedelta(days=UNKNOWN_NAME_DAYS)
    rows = db.execute(
        select(AuditLog.id, AuditLog.action, AuditLog.new_value, AuditLog.created_at)
        .where(
            AuditLog.created_at >= since,
            or_(
                (AuditLog.action == audit_actions.LOGIN_FAILED) & AuditLog.user_id.is_(None),
                AuditLog.action == audit_actions.UNKNOWN_NAME_CLOSED,
            ),
        )
        .order_by(AuditLog.id)
    ).all()
    tries: dict[str, dict] = {}
    for row in rows:
        name = str((row.new_value or {}).get("username") or "").strip()
        if not name:
            continue
        if row.action == audit_actions.UNKNOWN_NAME_CLOSED:
            tries.pop(_key(name), None)
            continue
        entry = tries.setdefault(_key(name), {"username": name, "tries": 0})
        entry["tries"] += 1
        entry["last_at"] = _aware(row.created_at)
    if not tries:
        return []
    # Someone may have been added under that name since.
    known = {_key(u) for u in db.scalars(select(User.username).where(func.lower(User.username).in_(list(tries))))}
    return sorted((v for k, v in tries.items() if k not in known), key=lambda v: v["last_at"], reverse=True)


def close_unknown_name(db: Session, username: str, actor: User) -> None:
    record_audit(
        db, user_id=actor.id, action=audit_actions.UNKNOWN_NAME_CLOSED, module="Admin",
        entity_type="UnknownSignIn", entity_id=None, new_value={"username": username.strip()},
        reason=f"Closed the sign-ins as '{username.strip()}'",
    )


def quiet_accounts(db: Session, viewer: User, now: datetime | None = None) -> list[dict]:
    """Active accounts not used for a month, except those kept lately."""
    now = now or datetime.now(timezone.utc)
    since = now - timedelta(days=QUIET_DAYS)
    kept = set(db.scalars(
        select(AuditLog.entity_id).where(
            AuditLog.action == audit_actions.ACCOUNT_KEPT, AuditLog.created_at >= since)
    ))
    users = db.scalars(
        select(User)
        .where(
            User.status == user_status.ACTIVE,
            User.id != viewer.id,
            func.coalesce(User.last_login_at, User.created_at) < since,
        )
        .order_by(User.first_name, User.family_name)
    )
    return [
        {
            "id": u.id,
            "username": u.username,
            "full_name": u.full_name,
            "role": u.role.name if u.role else None,
            "days": (now - _aware(u.last_login_at)).days if u.last_login_at else None,
            "province_count": len(u.provinces),
        }
        for u in users if u.id not in kept
    ]


def keep_account(db: Session, user: User, actor: User) -> None:
    record_audit(
        db, user_id=actor.id, action=audit_actions.ACCOUNT_KEPT, module="Admin",
        entity_type="User", entity_id=user.id,
        reason=f"Kept the account of {user.full_name}, not used for {QUIET_DAYS} days",
    )
