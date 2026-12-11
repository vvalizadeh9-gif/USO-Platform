"""Admin › User activity (UEP-48): who signed in, and what they did, by day.

Read from the audit log only:

* an **action** is an ``audit_logs`` row with a user, other than the session
  rows (:data:`activity_labels.SESSION_ACTIONS`);
* a **sign-in** is a ``LOGIN_SUCCESS`` row; days since the last sign-in come
  from ``users.last_login_at``. ``login_attempts`` is not read: it holds only
  failed sign-ins and is pruned;
* an **active user** signed in or did something in the range; the base is
  every active account; a **quiet user** has not signed in for 7 days or more.

Days are Tehran calendar days. PM and Viewer only (feature ``user_activity``).
"""
from __future__ import annotations

from collections import Counter, defaultdict
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core import activity_labels as L
from app.core import audit_actions, jalali, user_status
from app.models.acceptance import AuditLog
from app.models.reference import Role, User
from app.models.acceptance_case import AcceptanceCase
from app.models.acceptance_workflow import AcceptanceSubmission
from app.models.submission import SubmissionItem
from app.models.workitem import Site, Village, WorkItem

TEHRAN = ZoneInfo("Asia/Tehran")
MAX_DAYS = 92
QUIET_DAYS = 7
RANGES = ("today", "7", "30", "custom")
FEED_LIMIT = 200
#: Records shown by their code, not their number: entity_type -> how.
_SITE_TYPES = {"WorkItem"}
_VILLAGE_TYPES = {"AcceptanceCase", "AcceptanceSubmission", "SubmissionItem"}


def resolve_range(kind: str | None, frm: date | None, to: date | None,
                  today: date | None = None) -> tuple[date, date]:
    """``[from, to]`` in Tehran days. Custom: both days, at most 92 days."""
    today = today or jalali.tehran_today()
    kind = kind or "7"
    if kind not in RANGES:
        raise HTTPException(422, f"range must be one of {', '.join(RANGES)}")
    if kind == "today":
        return today, today
    if kind in ("7", "30"):
        return today - timedelta(days=int(kind) - 1), today
    if frm is None or to is None:
        raise HTTPException(422, "A custom range needs from and to")
    if to < frm:
        raise HTTPException(422, "from must be on or before to")
    if (to - frm).days + 1 > MAX_DAYS:
        raise HTTPException(422, f"A custom range may be at most {MAX_DAYS} days")
    if to > today:
        raise HTTPException(422, "to may not be after today")
    return frm, to


def _utc_bounds(frm: date, to: date) -> tuple[datetime, datetime]:
    start = datetime.combine(frm, time.min, TEHRAN).astimezone(timezone.utc)
    end = datetime.combine(to + timedelta(days=1), time.min, TEHRAN).astimezone(timezone.utc)
    return start, end


def _tehran(moment: datetime) -> datetime:
    # SQLite hands back naive datetimes; they were written in UTC.
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    return moment.astimezone(TEHRAN)


def _tehran_day(moment: datetime) -> date:
    return _tehran(moment).date()


def _tehran_time(moment: datetime) -> str:
    return _tehran(moment).strftime("%H:%M")


def _name(user: User) -> str:
    full = f"{user.first_name or ''} {user.family_name or ''}".strip()
    return full or user.username


def _days(frm: date, to: date) -> list[date]:
    return [frm + timedelta(days=i) for i in range((to - frm).days + 1)]


def _day_dict(day: date) -> dict:
    y, m, d = jalali.to_shamsi_date(day)
    return {"date": day.isoformat(), "shamsi": f"{d} {jalali.month_name_en(m)}",
            "label_fa": jalali.format_shamsi(day), "friday": day.weekday() == 4}


def summary(db: Session, kind: str | None, frm: date | None, to: date | None,
            role: str | None = None, user_id: int | None = None) -> dict:
    first, last = resolve_range(kind, frm, to)
    start, end = _utc_bounds(first, last)
    users = list(db.execute(
        select(User).options(joinedload(User.role)).where(User.status == user_status.ACTIVE)
        .order_by(User.first_name, User.family_name)
    ).unique().scalars())
    if role:
        users = [u for u in users if u.role.name == role]
    if user_id is not None:
        users = [u for u in users if u.id == user_id]
    ids = {u.id for u in users}
    days = _days(first, last)
    index = {d: i for i, d in enumerate(days)}
    actions: dict[int, list[int]] = defaultdict(lambda: [0] * len(days))
    signins: Counter = Counter()
    for uid, action, at in db.execute(
        select(AuditLog.user_id, AuditLog.action, AuditLog.created_at).where(
            AuditLog.created_at >= start, AuditLog.created_at < end, AuditLog.user_id.is_not(None),
        )
    ):
        if uid not in ids:
            continue
        if action == audit_actions.LOGIN_SUCCESS:
            signins[uid] += 1
        elif action not in L.SESSION_ACTIONS:
            day = _tehran_day(at)
            if day in index:
                actions[uid][index[day]] += 1
    today = jalali.tehran_today()
    rows = []
    for u in users:
        cells = actions.get(u.id, [0] * len(days))
        rows.append({"user_id": u.id, "name": _name(u), "role": u.role.name, "cells": cells,
                     "total": sum(cells), "signins": signins[u.id],
                     "last_signin_days": _since(u.last_login_at, today)})
    quiet = [r for r in rows if r["last_signin_days"] is None or r["last_signin_days"] >= QUIET_DAYS]
    quiet.sort(key=lambda r: -(r["last_signin_days"] if r["last_signin_days"] is not None else 10**6))
    active = [r for r in rows if r["total"] or r["signins"]]
    total_actions = sum(r["total"] for r in rows)
    return {
        "from": first.isoformat(), "to": last.isoformat(),
        "days": [_day_dict(d) for d in days],
        "tiles": {
            "active_users": len(active), "accounts": len(rows),
            "actions": total_actions, "actions_per_day": round(total_actions / len(days), 1),
            "signins": sum(r["signins"] for r in rows),
            "quiet_users": len(quiet),
        },
        "rows": rows,
        "quiet": [{k: r[k] for k in ("user_id", "name", "role", "last_signin_days")} for r in quiet],
        "roles": sorted({u.role.name for u in users}),
        "max_cell": max((c for r in rows for c in r["cells"]), default=0),
    }


def _since(moment: datetime | None, today: date) -> int | None:
    return None if moment is None else max((today - _tehran_day(moment)).days, 0)


def feed(db: Session, user_id: int, day: date) -> dict:
    """One user's actions on one Tehran day, newest first, in plain words."""
    who = db.get(User, user_id)
    if who is None:
        raise HTTPException(404, "No such user")
    start, end = _utc_bounds(day, day)
    rows = list(db.execute(
        select(AuditLog.id, AuditLog.action, AuditLog.entity_type, AuditLog.entity_id, AuditLog.created_at)
        .where(AuditLog.user_id == user_id, AuditLog.created_at >= start, AuditLog.created_at < end,
               AuditLog.action.not_in(L.SESSION_ACTIONS))
        .order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
        .limit(FEED_LIMIT)
    ))
    records = _records(db, rows)
    items = []
    for rid, action, entity_type, entity_id, at in rows:
        text, kind = L.label(action, entity_type)
        items.append({"id": rid, "time": _tehran_time(at), "action": text, "kind": kind,
                      "record": records.get((entity_type, entity_id))})
    return {"user_id": user_id, "name": _name(who), "day": _day_dict(day), "items": items,
            "truncated": len(rows) == FEED_LIMIT}


def _records(db: Session, rows) -> dict[tuple, str]:
    """Site IDs and village codes for the rows that point at one."""
    sites = {eid for _, _, et, eid, _ in rows if et in _SITE_TYPES and eid}
    villages = {eid for _, _, et, eid, _ in rows if et in _VILLAGE_TYPES and eid}
    out: dict[tuple, str] = {}
    if sites:
        for wid, code in db.execute(
            select(WorkItem.id, Site.site_code).join(Site, Site.id == WorkItem.site_id)
            .where(WorkItem.id.in_(sites))
        ):
            out[("WorkItem", wid)] = code
    if villages:
        for model, et in ((AcceptanceCase, "AcceptanceCase"),
                          (AcceptanceSubmission, "AcceptanceSubmission"),
                          (SubmissionItem, "SubmissionItem")):
            for rid, code in db.execute(
                select(model.id, Village.village_code).join(Village, Village.id == model.village_id)
                .where(model.id.in_(villages))
            ):
                out[(et, rid)] = code
    return out


def roles(db: Session) -> list[str]:
    return list(db.execute(select(Role.name).order_by(Role.name)).scalars())
