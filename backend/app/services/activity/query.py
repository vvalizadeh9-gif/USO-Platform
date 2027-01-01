"""Who may ask Activity what, and the events a question selects (UEP-43b,
UEP-78).

No new visibility rule: the scope is the one every Roles Performance tab uses
(:func:`common.scope_for`), enforced here on the server.

=====================  =====================================================
Admin, PM, Viewer      everything (only Admin has the page, unless
                       Admin > Access gives it to somebody else)
Coordinator, Regional  their scope's provinces, with all the people in them
manager
Contractor             their own company only, by province (UEP-37). Their
                       drive test counts are the sites assigned to them:
                       credit follows the assignment.
Basket teams, others   no access
=====================  =====================================================
"""
from __future__ import annotations

from dataclasses import dataclass, field, replace
from datetime import date, datetime, time

from fastapi import HTTPException, status

from app.core import jalali
from app.core.deps import ADMIN, CONTRACTOR
from app.models.reference import Contractor, User
from app.services import kpi
from app.services.activity import feed as F
from app.services.activity import periods as P
from app.services.performance.common import scope_for
from app.services.performance.periods import tehran_day

LENS_CONTRACTOR, LENS_COORDINATOR, LENS_RM, LENS_PROVINCE = "contractor", "coordinator", "rm", "province"
LENSES = (LENS_CONTRACTOR, LENS_COORDINATOR, LENS_RM, LENS_PROVINCE)
#: What work without an owner is listed (and filtered) under.
NOBODY = {LENS_CONTRACTOR: "No contractor", LENS_COORDINATOR: "No coordinator",
          LENS_RM: "No regional manager", LENS_PROVINCE: "No province"}
FEED_TYPES = ("dt", "filed", "ict", "cra")
#: UEP-124: the page's tabs, and the numbers of a row. Unlike a ``type``, the
#: step ``ict`` is the approvals alone; ``rejected`` is a step of its own.
WORKS = ("all", "dt", "ict", "cra")
STEPS = ("dt", "filed", "ict", "cra", "rejected")


@dataclass(frozen=True)
class Query:
    period: P.Period
    #: None: the first lens the caller may see.
    lens: str | None = None
    filters: dict[str, str] = field(default_factory=dict)
    type: str | None = None
    work: str = "all"
    step: str | None = None


@dataclass(frozen=True)
class Access:
    """What the caller may see: ``provinces`` (None: all) and, for a
    contractor, their company."""

    provinces: frozenset[str] | None = None
    contractor_id: int | None = None
    own: bool = False

    @property
    def lenses(self) -> tuple[str, ...]:
        """A contractor is never compared: province only."""
        return (LENS_PROVINCE,) if self.own else LENSES


def parse(period: str, from_: date | None, lens: str | None, filters: dict[str, str | None],
          type_: str | None, today: date, to: date | None = None, work: str = "all",
          step: str | None = None) -> Query:
    if lens is not None and lens not in LENSES:
        raise HTTPException(422, f"lens must be one of {', '.join(LENSES)}")
    if type_ is not None and type_ not in FEED_TYPES:
        raise HTTPException(422, f"type must be one of {', '.join(FEED_TYPES)}")
    if work not in WORKS:
        raise HTTPException(422, f"work must be one of {', '.join(WORKS)}")
    if step is not None and step not in STEPS:
        raise HTTPException(422, f"step must be one of {', '.join(STEPS)}")
    if period == P.CUSTOM and (from_ is None or to is None):
        raise HTTPException(422, "A custom period needs from and to")
    try:
        resolved = P.resolve(period, P.clamp(from_ or today, today), P.clamp(to, today) if to else None)
    except ValueError as err:
        raise HTTPException(422, str(err)) from err
    return Query(resolved, lens, {k: v for k, v in filters.items() if v}, type_, work, step)


def allowed(db, user: User, query: Query) -> tuple[Access, Query]:
    """The caller's reach and the question with its lens; a 403 for a lens or
    a filter outside that reach."""
    access = _access(db, user, query)
    lens = query.lens or access.lenses[0]
    if lens not in access.lenses:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Contractors are not compared")
    return access, replace(query, lens=lens)


def _access(db, user: User, query: Query) -> Access:
    # The routes check insights_activity. It is Admin's; whoever else Admin >
    # Access gives it to keeps to their own.
    if user.role.name == CONTRACTOR:
        return _contractor_access(db, user, query)
    if user.role.name == ADMIN or kpi.may_compare(user):
        return Access()
    provinces = frozenset(scope_for(db, user, None, None).province_names_fa)
    if query.filters.get(LENS_PROVINCE, None) not in (None, *provinces):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "That is outside your scope")
    return Access(provinces)


def _contractor_access(db, user: User, query: Query) -> Access:
    name = db.get(Contractor, user.contractor_id).name if user.contractor_id else None
    if query.filters.get(LENS_CONTRACTOR) not in (None, name):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "That is another company's data")
    return Access(contractor_id=user.contractor_id, own=True)


# ----- Whose work it is ----------------------------------------------------------


def owner_of(event: F.Event, lens: str, people: F.Directory) -> str:
    """The one row of a lens an event belongs to. The coordinator and
    the regional manager are those who held the province on the day of the
    work, whoever recorded it."""
    if lens == LENS_CONTRACTOR:
        name = people.contractor_name(event.contractor_id)
    elif lens == LENS_COORDINATOR:
        held = people.ownership.at(event.province, tehran_day(event.at))
        name = held.coordinator if held else None
    elif lens == LENS_RM:
        held = people.ownership.at(event.province, tehran_day(event.at))
        name = held.rm if held else None
    else:
        name = event.province
    return name or NOBODY[lens]


def matches(event: F.Event, filters: dict[str, str], people: F.Directory) -> bool:
    return all(owner_of(event, lens, people) == name for lens, name in filters.items())


def _in_reach(event: F.Event, access: Access) -> bool:
    if access.own:
        return access.contractor_id is not None and event.contractor_id == access.contractor_id
    return access.provinces is None or event.province in access.provinces


def tehran_start(day: date) -> datetime:
    return datetime.combine(day, time.min, tzinfo=jalali.TEHRAN)


def events_in(db, people: F.Directory, access: Access, start: date, end: date) -> list[F.Event]:
    """Every counted event of the days the caller may see, newest first."""
    return [e for e in F.load(db, people, tehran_start(start), tehran_start(end)) if _in_reach(e, access)]


def period_events(db, people: F.Directory, access: Access, period: P.Period) -> list[F.Event]:
    return events_in(db, people, access, period.counted_from, period.end)
