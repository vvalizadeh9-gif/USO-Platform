"""Who may ask Daybook what, and the events a question selects (UEP-43b 0.2).

No new visibility rule: the scope is the one every Roles Performance tab uses
(:func:`common.scope_for`), enforced here on the server.

=====================  =====================================================
PM, Viewer             everything; any filter
Coordinator, Regional  their scope's provinces and CRA regions, with all the
manager                people in them
Contractor             their own company only; no contractor lens, no other
                       company (UEP-37). Their drive test counts are the
                       sites assigned to them: credit follows the assignment.
Basket teams, others   no access
=====================  =====================================================
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta

from fastapi import HTTPException, status

from app.core import jalali
from app.core.deps import CONTRACTOR
from app.models.reference import User
from app.services import kpi
from app.services.activity import feed as F
from app.services.activity import periods as P
from app.services.performance.common import scope_for
from app.services.performance.periods import tehran_day

LENS_CONTRACTOR, LENS_COORDINATOR, LENS_PROVINCE, LENS_REGION = "contractor", "coordinator", "province", "region"
LENSES = (LENS_CONTRACTOR, LENS_COORDINATOR, LENS_PROVINCE, LENS_REGION)
FILTERS = LENSES
FEED_TYPES = ("dt", "filed", "ict", "cra")


@dataclass(frozen=True)
class Query:
    period: P.Period
    #: None: the default for the caller (contractor lens; a contractor gets province).
    lens: str | None = None
    filters: dict[str, str] = field(default_factory=dict)
    type: str | None = None

    def without(self, lens: str) -> dict[str, str]:
        return {k: v for k, v in self.filters.items() if k != lens}


@dataclass(frozen=True)
class Access:
    """What the caller may see: ``provinces`` (None: all) and, for a
    contractor, their company."""

    provinces: frozenset[str] | None
    regions: frozenset[str] | None
    contractor_id: int | None
    contractor_name: str | None
    compare: bool


def parse(period: str, from_: date | None, to: date | None, lens: str | None, filters: dict[str, str | None],
          type_: str | None, today: date) -> Query:
    if lens is not None and lens not in LENSES:
        raise HTTPException(422, f"lens must be one of {', '.join(LENSES)}")
    if type_ is not None and type_ not in FEED_TYPES:
        raise HTTPException(422, f"type must be one of {', '.join(FEED_TYPES)}")
    try:
        resolved = P.resolve(period, from_ or today, to or from_ or today)
    except ValueError as err:
        raise HTTPException(422, str(err)) from err
    return Query(resolved, lens, {k: v for k, v in filters.items() if v}, type_)


def with_default_lens(query: Query, access: Access) -> Query:
    """A contractor is never compared with contractors: their default lens is
    the province."""
    if query.lens:
        return query
    return Query(query.period, LENS_PROVINCE if access.contractor_id else LENS_CONTRACTOR,
                 query.filters, query.type)


def access_for(db, user: User, query: Query) -> Access:
    """The caller's reach; a 403 for a lens or a filter outside it."""
    kpi.require_kpi_access(user)
    if user.role.name == CONTRACTOR:
        return _contractor_access(db, user, query)
    if kpi.may_compare(user):
        return Access(None, None, None, None, True)
    scope = scope_for(db, user, None, None)
    provinces, regions = frozenset(scope.province_names_fa), frozenset(scope.cra_regions)
    for key, allowed in (("province", provinces), ("region", regions)):
        if query.filters.get(key) and query.filters[key] not in allowed:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "That is outside your scope")
    return Access(provinces, regions, None, None, False)


def _contractor_access(db, user: User, query: Query) -> Access:
    from app.models.reference import Contractor

    name = db.get(Contractor, user.contractor_id).name if user.contractor_id else None
    if query.lens == LENS_CONTRACTOR:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Contractors are not compared")
    if query.filters.get("contractor") not in (None, name):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "That is another company's data")
    return Access(None, None, user.contractor_id, name, False)


# ----- Labels and filters --------------------------------------------------------


def label_of(event: F.Event, lens: str, people: F.Directory) -> str | None:
    """The name this event is listed under in a lens; None: not in it."""
    if lens == LENS_CONTRACTOR:
        return people.contractor_name(event.contractor_id)
    if lens == LENS_COORDINATOR:
        return people.name(event.coordinator_user_id)
    return event.province if lens == LENS_PROVINCE else event.cra_region


def in_access(event: F.Event, access: Access) -> bool:
    if access.contractor_id is not None:
        return event.contractor_id == access.contractor_id
    return access.provinces is None or event.province in access.provinces


def matches(event: F.Event, filters: dict[str, str], people: F.Directory) -> bool:
    return all(label_of(event, lens, people) == value for lens, value in filters.items())


def selected(events: list[F.Event], query: Query, access: Access, people: F.Directory,
             *, skip: str | None = None) -> list[F.Event]:
    """The events this question is about: in reach, and through every filter
    but the lens's own (``skip``), so a row's siblings stay visible."""
    filters = query.without(skip) if skip else query.filters
    return [e for e in events if in_access(e, access) and matches(e, filters, people)]


def type_match(event: F.Event, type_: str | None) -> bool:
    if type_ is None:
        return True
    if type_ == "dt":
        return event.type == F.T_DT
    if type_ == "filed":
        return event.type == F.T_FILED
    return event.type in (F.T_APPROVED, F.T_REJECTED) and event.authority == type_.upper()


# ----- Windows ---------------------------------------------------------------------


def tehran_start(day: date) -> datetime:
    return datetime.combine(day, time.min, tzinfo=jalali.TEHRAN)


def event_day(event: F.Event) -> date:
    return tehran_day(event.at)


def in_window(events: list[F.Event], start: date, end: date) -> list[F.Event]:
    return [e for e in events if start <= event_day(e) < end]


def history(db, people: F.Directory, today: date) -> list[F.Event]:
    """Every counted event since UEP began to record them, to the end of today."""
    return F.load(db, people, tehran_start(P.recorded_start()), tehran_start(today + timedelta(days=1)))
