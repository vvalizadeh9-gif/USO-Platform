"""Daybook's events: one shape, one function per source (UEP-43b A1, A2).

Nothing is stored twice. Each source reads the domain records through
:mod:`sources` and gives :class:`Event` -- one per village at first (so every
count and every lens can credit each village to its own contractor and
province), then :func:`letters` folds the villages of one letter into the one
activity the list shows.

    DT done        a drive test confirmed in UEP         credit: the company
                   that held the site when it was handed in; recorded by the
                   reviewer
    filed          a filing submitted                    credit: the submitter's
                   company (a contractor), else the village's contractor
    approved /     a decision recorded on a case         credit: the village's
    rejected                                             contractor

Approvals count on the day they were recorded in UEP, not on the letter date.
Imports are never events (:mod:`imports`).
"""
from __future__ import annotations

import re
from collections import defaultdict
from dataclasses import dataclass, replace
from datetime import date, datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.acceptance_case import EVENT_APPROVED
from app.models.reference import Contractor, User
from app.services.activity import sources
from app.services.performance.ownership import Ownership
from app.services.performance.periods import tehran_day

T_DT, T_FILED, T_APPROVED, T_REJECTED = "dt", "filed", "approved", "rejected"
TYPES = (T_DT, T_FILED, T_APPROVED, T_REJECTED)
UNATTRIBUTED = "Unattributed"
_PLACEHOLDERS = {"n/a", "na", "none", "null"}


@dataclass(frozen=True)
class Event:
    key: str
    type: str
    authority: str | None
    at: datetime
    actor_user_id: int | None
    contractor_id: int | None
    province: str | None
    cra_region: str | None
    coordinator_user_id: int | None
    site_code: str | None
    village_ids: tuple[int, ...]
    letter_no: str | None
    #: The work item of a drive test: the site that is counted.
    work_item_id: int | None = None
    #: What makes two villages one letter (None: never grouped).
    group: tuple | None = None


class Directory:
    """The people and companies events point at, loaded once."""

    def __init__(self, db: Session) -> None:
        self.users = {u.id: (u.full_name, u.contractor_id)
                      for u in db.execute(select(User)).scalars()}
        self.contractors = dict(db.execute(select(Contractor.id, Contractor.name)).all())
        self.ownership = Ownership.load(db)

    def staff(self, user_id: int | None) -> int | None:
        """The person if they are staff (a contractor's user is not)."""
        entry = self.users.get(user_id)
        return user_id if entry is not None and entry[1] is None else None

    def company_of(self, user_id: int | None) -> int | None:
        entry = self.users.get(user_id)
        return entry[1] if entry else None

    def name(self, user_id: int | None) -> str | None:
        entry = self.users.get(user_id)
        return entry[0] if entry else None

    def contractor_name(self, contractor_id: int | None) -> str:
        return self.contractors.get(contractor_id) or UNATTRIBUTED

    def region(self, province: str | None, day: date | None) -> str | None:
        owners = self.ownership.at(province, day)
        return owners.region if owners else None


def aware(moment: datetime) -> datetime:
    return moment if moment.tzinfo else moment.replace(tzinfo=timezone.utc)


def key_of(source: str, row_id: int, moment: datetime) -> str:
    """Sorts by time: ``<epoch ms>:<source>:<id>``."""
    return f"{int(aware(moment).timestamp() * 1000):013d}:{source}:{row_id}"


def key_time(key: str) -> datetime:
    return datetime.fromtimestamp(int(key.split(":", 1)[0]) / 1000, timezone.utc)


def is_real_letter(text: str | None) -> bool:
    """A letter number someone could look up: not empty, not a dash or "N/A"."""
    cleaned = (text or "").strip().lower()
    return bool(re.search(r"\w", cleaned)) and cleaned not in _PLACEHOLDERS


def _minute(moment: datetime) -> str:
    return aware(moment).strftime("%Y-%m-%dT%H:%M")


def _event(people: Directory, *, key, type_, authority, at, actor, contractor, province, site_code,
           villages, letter=None, work_item_id=None, group=None, recorder=None) -> Event:
    staff = people.staff(recorder if recorder is not None else actor)
    return Event(key, type_, authority, aware(at), actor, contractor, province,
                 people.region(province, tehran_day(at)), staff, site_code, tuple(villages),
                 letter, work_item_id, group)


# ----- One function per source ----------------------------------------------------


def dt_events(db: Session, people: Directory, start: datetime, end: datetime) -> list[Event]:
    """A drive test confirmed in UEP, by the PM or a coordinator."""
    rows = sources.confirmed_drive_tests(db, start, end)
    held = sources.holders(db, [r[0] for r in rows])
    villages = sources.test_villages(db, [r[1] for r in rows])
    return [
        _event(people, key=key_of("dt", test_id, at), type_=T_DT, authority=None, at=at, actor=by,
               contractor=held.get(test_id), province=province, site_code=site,
               villages=villages.get(wid, ()), work_item_id=wid)
        for test_id, wid, at, by, site, province in rows
    ]


def filing_events(db: Session, people: Directory, start: datetime, end: datetime) -> list[Event]:
    """A filing submitted: a contractor's, or one a coordinator recorded."""
    out = []
    for sid, village, authority, letter, by, at, source, company, site, province, village_co in \
            sources.filings(db, start, end):
        contractor = (company if source == "Contractor" else None) or village_co
        group = (T_FILED, authority, letter.strip(), by, _minute(at)) if is_real_letter(letter) else None
        out.append(_event(people, key=key_of("fi", sid, at), type_=T_FILED, authority=authority, at=at,
                          actor=by, contractor=contractor, province=province, site_code=site,
                          villages=(village,), letter=letter, group=group))
    return out


def decision_events(db: Session, people: Directory, start: datetime, end: datetime) -> list[Event]:
    """An approval or a rejection recorded on a case, dated when recorded."""
    out = []
    for eid, kind, at, actor, authority, village, letter, request_id, site, province, contractor in \
            sources.decisions(db, start, end):
        type_ = T_APPROVED if kind == EVENT_APPROVED else T_REJECTED
        save = request_id or _minute(at)
        group = (type_, authority, letter.strip(), actor, save) if is_real_letter(letter) else None
        out.append(_event(people, key=key_of("ev", eid, at), type_=type_, authority=authority, at=at,
                          actor=actor, contractor=contractor, province=province, site_code=site,
                          villages=(village,), letter=letter, group=group))
    return out


def load(db: Session, people: Directory, start: datetime, end: datetime) -> list[Event]:
    """Every counted event in ``[start, end)``, one per village, newest first."""
    events = [*dt_events(db, people, start, end), *filing_events(db, people, start, end),
              *decision_events(db, people, start, end)]
    events.sort(key=lambda e: e.key, reverse=True)
    return events


# ----- One letter, one activity ---------------------------------------------------


def _same(values: list):
    return values[0] if len(set(values)) == 1 else None


def letters(events: list[Event]) -> list[Event]:
    """Fold the villages of one letter (same authority, letter number, person
    and save) into one event. A filing or decision without a real letter
    number is never folded: each village is its own activity. Newest first."""
    folded: dict[tuple, list[Event]] = defaultdict(list)
    loose: list[Event] = []
    for event in events:
        (folded[event.group] if event.group is not None else loose).append(event)
    out = list(loose)
    for members in folded.values():
        ordered = sorted(members, key=lambda e: e.key)
        out.append(replace(
            ordered[-1],
            village_ids=tuple(dict.fromkeys(v for m in ordered for v in m.village_ids)),
            contractor_id=_same([m.contractor_id for m in members]),
            province=_same([m.province for m in members]),
            cra_region=_same([m.cra_region for m in members]),
            site_code=_same([m.site_code for m in members]),
        ))
    out.sort(key=lambda e: e.key, reverse=True)
    return out
