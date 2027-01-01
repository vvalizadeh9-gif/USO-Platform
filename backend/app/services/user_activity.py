"""Admin › User activity (UEP-48): who signed in, and what they did, by day.

Read from the audit log only:

* an **action** is an ``audit_logs`` row with a user, other than the session
  rows (:data:`activity_labels.SESSION_ACTIONS`);
* a **sign-in** is a ``LOGIN_SUCCESS`` row; the newest also stands in
  ``users.last_login_at``. ``login_attempts`` is not read: it holds only
  failed sign-ins and is pruned;
* every active account is listed; **quiet** is someone not in UEP for 7 days
  or more: no sign-in and no action (UEP-124).

Days are Tehran calendar days. The PM only (feature ``user_activity``). It
shows use, not performance: reading a page is not recorded.
"""
from __future__ import annotations

from collections import Counter, defaultdict
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.core import activity_labels as L
from app.core import audit_actions, jalali, user_status
from app.models.acceptance import AuditLog
from app.models.reference import User
from app.models.acceptance_case import AcceptanceCase
from app.models.acceptance_workflow import AcceptanceSubmission
from app.models.submission import SubmissionItem
from app.models.workitem import Site, Village, WorkItem

TEHRAN = ZoneInfo("Asia/Tehran")
MAX_DAYS = 92
QUIET_DAYS = 7
RANGES = ("7", "30", "custom")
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


def summary(db: Session, kind: str | None, frm: date | None, to: date | None) -> dict:
    """One row per active account: its actions and its sign-ins, day by day."""
    first, last = resolve_range(kind, frm, to)
    start, end = _utc_bounds(first, last)
    users = list(db.execute(
        select(User).options(joinedload(User.role)).where(User.status == user_status.ACTIVE)
        .order_by(User.first_name, User.family_name)
    ).unique().scalars())
    days = _days(first, last)
    index = {d: i for i, d in enumerate(days)}
    actions: dict[int, list[int]] = defaultdict(lambda: [0] * len(days))
    signins: dict[int, list[int]] = defaultdict(lambda: [0] * len(days))
    for uid, action, at in db.execute(
        select(AuditLog.user_id, AuditLog.action, AuditLog.created_at).where(
            AuditLog.created_at >= start, AuditLog.created_at < end, AuditLog.user_id.is_not(None),
        )
    ):
        day = index.get(_tehran_day(at))
        if day is None:
            continue
        if action == audit_actions.LOGIN_SUCCESS:
            signins[uid][day] += 1
        elif action not in L.SESSION_ACTIONS:
            actions[uid][day] += 1
    today = jalali.tehran_today()
    seen, none = _last_seen(db, today), [0] * len(days)
    return {
        "from": first.isoformat(), "to": last.isoformat(), "today": today.isoformat(),
        "max_days": MAX_DAYS, "quiet_days": QUIET_DAYS,
        "days": [_day_dict(d) for d in days],
        "rows": [{"user_id": u.id, "name": _name(u), "role": u.role.name,
                  "cells": actions.get(u.id, none), "signins": signins.get(u.id, none),
                  **_seen(u, seen.get(u.id), today)} for u in users],
    }


def _last_seen(db: Session, today: date) -> dict[int, datetime]:
    """The newest row of each user. A person can stay signed in for days, so
    the last sign-in alone would call someone quiet who worked today."""
    since, _ = _utc_bounds(today - timedelta(days=MAX_DAYS), today)
    return dict(db.execute(
        select(AuditLog.user_id, func.max(AuditLog.created_at))
        .where(AuditLog.created_at >= since, AuditLog.user_id.is_not(None),
               AuditLog.action != audit_actions.LOGIN_FAILED)
        .group_by(AuditLog.user_id)
    ).all())


def _seen(user: User, newest: datetime | None, today: date) -> dict:
    """When the person was last in UEP (None: never), and how many days ago."""
    moments = [_tehran(m) for m in (user.last_login_at, newest) if m is not None]
    if not moments:
        return {"last_seen": None, "ago": None}
    return {"last_seen": max(moments).isoformat(), "ago": max((today - max(moments).date()).days, 0)}


def feed(db: Session, user_id: int, frm: date, to: date) -> dict:
    """What one person did from one day to another: how much of each kind of
    work, and the newest actions in plain words."""
    who = db.get(User, user_id)
    if who is None:
        raise HTTPException(404, "No such user")
    first, last = resolve_range("custom", frm, to)
    start, end = _utc_bounds(first, last)
    theirs = (AuditLog.user_id == user_id, AuditLog.created_at >= start, AuditLog.created_at < end)
    worked = (*theirs, AuditLog.action.not_in(L.SESSION_ACTIONS))
    kinds: Counter = Counter()
    for action, entity_type, n in db.execute(
        select(AuditLog.action, AuditLog.entity_type, func.count()).where(*worked)
        .group_by(AuditLog.action, AuditLog.entity_type)
    ):
        kinds[L.work_of(action, entity_type)] += n
    came = db.execute(select(func.min(AuditLog.created_at)).where(
        *theirs, AuditLog.action == audit_actions.LOGIN_SUCCESS)).scalar()
    rows = list(db.execute(
        select(AuditLog.id, AuditLog.action, AuditLog.entity_type, AuditLog.entity_id, AuditLog.created_at)
        .where(*worked).order_by(AuditLog.created_at.desc(), AuditLog.id.desc()).limit(FEED_LIMIT)
    ))
    records = _records(db, rows)
    return {
        "user_id": user_id, "name": _name(who), "role": who.role.name,
        "from": first.isoformat(), "to": last.isoformat(),
        "came": _tehran_time(came) if came else None, "total": kinds.total(),
        "kinds": [{"key": key, "name": name, "count": kinds[key]} for key, name in L.WORKS],
        "items": [{"id": rid, "day": _tehran_day(at).isoformat(), "time": _tehran_time(at),
                   "action": L.label(action, entity_type)[0], "record": records.get((entity_type, entity_id))}
                  for rid, action, entity_type, entity_id, at in rows],
    }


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
