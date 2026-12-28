"""The approval journey: one village's, one person's, and who took part.

Who may read what is the History tab's scope (``scope.readable_villages``).
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import Select, func, or_, select, union
from sqlalchemy.orm import Session

from app.models.acceptance_case import (
    EVENT_CREATED,
    STATE_APPROVED,
    STATE_REJECTED,
    AcceptanceCase,
    AcceptanceCaseEvent,
)
from app.models.reference import Province, User
from app.models.submission import SubmissionBatch, SubmissionItem
from app.models.workitem import DriveTest, Site, Village, WorkItem
from app.services.submissions.follow_up import is_sent

from . import rules, scope
from .filings import month_bounds
from .journey_steps import Step, people_of, steps_of
from .scope import CaseRow

#: The most steps one person's list shows.
LIMIT = 500
#: Case kinds that mean some result has been recorded.
_RESULT_KINDS = ("partial", "returned", "filed")


# --------------------------------------------------------------------------
# One village
# --------------------------------------------------------------------------
def _holder(row: CaseRow) -> tuple[str, str, str]:
    """(name, tone, who has it) of an open case."""
    if row.being_checked:
        return "In validation", "check", "With MTN"
    if row.state == STATE_REJECTED:
        return "Rejected", "bad", f"With {row.basket_owner}"
    return "No result yet", "none", f"With {row.contractor_name or 'MTN'}"


def _side(row: CaseRow, steps: list[Step], today) -> dict:
    """Where the village stands with one authority today, and who has it."""
    mine = [s for s in steps if s.authority == row.authority]
    if row.state == STATE_APPROVED:
        return {"authority": row.authority, "name": "Approved", "tone": "good", "holder": None,
                "days": 0, "since": row.state_since.isoformat()}
    name, tone, holder = _holder(row)
    if tone == "none" and any(s.kind in _RESULT_KINDS for s in mine):
        name, tone = "Waiting", "wait"
    days = row.days_in_basket
    if tone == "check" and mine:
        days = max((today - rules.local_date(mine[-1].at)).days, 0)
    return {"authority": row.authority, "name": name, "tone": tone, "holder": holder,
            "days": days, "since": row.state_since.isoformat()}


def of_village(db: Session, rows: list[CaseRow], clock: rules.Clock) -> dict:
    """Both authorities' steps and standing. ``rows``: the village's cases,
    already checked as readable."""
    village_id = rows[0].village_id
    steps = steps_of(db, [village_id]).get(village_id, [])
    people = people_of(db, [s.who_id for s in steps])
    ordered = sorted(rows, key=lambda r: r.authority != "ICT")
    return {
        "steps": [s.out(people) for s in steps],
        "sides": [_side(r, steps, clock.today) for r in ordered],
    }


# --------------------------------------------------------------------------
# One person, and everybody
# --------------------------------------------------------------------------
@dataclass(frozen=True)
class Ask:
    authority: str
    person: int
    #: None: every month.
    month: tuple[int, int] | None = None
    q: str | None = None


def _work(authority: str, readable: Select) -> list[tuple[Select, object, object]]:
    """The three places a person's work is kept, as (select, who, when)."""
    events = (
        select(AcceptanceCaseEvent.actor_user_id.label("who"), AcceptanceCase.village_id.label("village_id"),
               AcceptanceCaseEvent.created_at.label("at"))
        .join(AcceptanceCase, AcceptanceCaseEvent.case_id == AcceptanceCase.id)
        .where(AcceptanceCase.authority == authority, AcceptanceCaseEvent.kind != EVENT_CREATED,
               AcceptanceCase.village_id.in_(readable))
    )
    drive_tests = (
        select(DriveTest.coordinator_reviewed_by.label("who"), Village.id.label("village_id"),
               DriveTest.coordinator_reviewed_at.label("at"))
        .join(Village, Village.work_item_id == DriveTest.work_item_id)
        .where(DriveTest.status == "Approved", Village.id.in_(readable))
    )
    sends = (
        select(SubmissionBatch.created_by.label("who"), SubmissionItem.village_id.label("village_id"),
               SubmissionBatch.sent_at.label("at"))
        .join(SubmissionBatch, SubmissionItem.batch_id == SubmissionBatch.id)
        .where(is_sent(), SubmissionItem.village_id.in_(readable))
    )
    return [
        (events, AcceptanceCaseEvent.actor_user_id, AcceptanceCaseEvent.created_at),
        (drive_tests, DriveTest.coordinator_reviewed_by, DriveTest.coordinator_reviewed_at),
        (sends, SubmissionBatch.created_by, SubmissionBatch.sent_at),
    ]


def people(db: Session, user: User, authority: str) -> list[dict]:
    """Everybody who did something on this authority's villages."""
    readable = scope.readable_villages(db, user)
    parts = [stmt.with_only_columns(who.label("who")).where(who.isnot(None))
             for stmt, who, _at in _work(authority, readable)]
    ids = db.scalars(union(*parts)).all()
    found = people_of(db, ids)
    return sorted(({"id": i, "name": p.name} for i, p in found.items()), key=lambda p: p["name"].lower())


def _matching(stmt: Select, q: str | None, village_id) -> Select:
    needle = (q or "").strip().lower()
    if not needle:
        return stmt
    like = f"%{needle}%"
    found = (
        select(Village.id).join(WorkItem, Village.work_item_id == WorkItem.id)
        .join(Site, WorkItem.site_id == Site.id)
        .where(or_(func.lower(Village.village_name).like(like), func.lower(Village.village_code).like(like),
                   func.lower(Site.site_code).like(like)))
    )
    return stmt.where(village_id.in_(found))


def _latest_villages(db: Session, user: User, ask: Ask) -> list[int]:
    """The villages of the person's newest work, enough to fill the list."""
    readable = scope.readable_villages(db, user)
    seen: list[tuple[datetime, int]] = []
    for stmt, who, at in _work(ask.authority, readable):
        stmt = stmt.where(who == ask.person)
        if ask.month:
            start, end = month_bounds(ask.month)
            stmt = stmt.where(at >= start, at < end)
        village_id = stmt.selected_columns.village_id
        stmt = _matching(stmt, ask.q, village_id).order_by(at.desc()).limit(LIMIT)
        seen += [(row.at, row.village_id) for row in db.execute(stmt) if row.at]
    seen.sort(key=lambda s: s[0].replace(tzinfo=None), reverse=True)
    return list(dict.fromkeys(village_id for _at, village_id in seen[:LIMIT]))


def _in_month(step: Step, month: tuple[int, int] | None) -> bool:
    if month is None:
        return True
    start, end = month_bounds(month)
    return start <= step.at < end


def _villages(db: Session, ids: list[int]) -> dict[int, dict]:
    rows = db.execute(
        select(Village.id, Village.village_code, Village.village_name, Site.site_code, Province.name)
        .join(WorkItem, Village.work_item_id == WorkItem.id).join(Site, WorkItem.site_id == Site.id)
        .outerjoin(Province, Site.province_id == Province.id)
        .where(Village.id.in_(ids))
    ).all()
    return {vid: {"village_id": vid, "village_code": code, "village_name": name,
                  "site_code": site, "province": province}
            for vid, code, name, site, province in rows}


def of_person(db: Session, user: User, ask: Ask) -> dict:
    """What one person did, newest first."""
    ids = _latest_villages(db, user, ask)
    found = [s for steps in steps_of(db, ids, (ask.authority,)).values() for s in steps
             if s.who_id == ask.person and _in_month(s, ask.month)]
    found.sort(key=lambda s: (s.at, s.order), reverse=True)
    villages, everyone = _villages(db, ids), people_of(db, [ask.person])
    person = everyone.get(ask.person)
    return {
        "name": person.name if person else None,
        "role": person.role if person else None,
        "rows": [{**s.out(everyone), **villages[s.village_id]} for s in found[:LIMIT]],
        "more": len(found) > LIMIT,
    }
