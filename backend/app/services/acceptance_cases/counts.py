"""Every acceptance-case number, from one read (§5.2).

The inbox tabs, the Filing rail badge, Home's queues and the Baskets grid all
count :func:`open_cases` -- the same rows through the same predicates -- so
they cannot disagree (a consistency test holds them together).
"""
from __future__ import annotations

from collections.abc import Callable, Iterable

from sqlalchemy.orm import Session

from app.models.acceptance_case import BASKET_CONTRACTOR, STATE_REJECTED, STATE_WAITING
from app.models.reference import User
from app.services import sla_policy

from . import rules, scope, sync
from .scope import CaseRow

TAB_ALL = "all"
TAB_WAITING = "waiting"
TAB_REJECTED = "rejected"
TAB_NO_COMMENT = "no_comment"
TABS = (TAB_ALL, TAB_WAITING, TAB_REJECTED, TAB_NO_COMMENT)

_TAB_TEST: dict[str, Callable[[CaseRow], bool]] = {
    TAB_ALL: lambda r: True,
    TAB_WAITING: lambda r: r.state == STATE_WAITING,
    TAB_REJECTED: lambda r: r.state == STATE_REJECTED,
    TAB_NO_COMMENT: lambda r: r.stale,
}


def clock(db: Session) -> rules.Clock:
    """Today and the two SLA policy values (§5.5), read once per request."""
    return rules.Clock(
        today=rules.tehran_today(),
        sla_days=sla_policy.get_days(db, rules.SLA_BASKET),
        fresh_days=sla_policy.get_days(db, rules.SLA_FRESHNESS),
    )


def ensure_synced(db: Session) -> None:
    """Create any case a village is owed, and commit only if something moved.
    Cheap when nothing is owed: two id reads and one join (``sync``)."""
    created = sync.ensure_cases(db)
    if created or db.dirty:
        db.commit()


def open_cases(db: Session, user: User, c: rules.Clock, authority: str | None = None) -> list[CaseRow]:
    return scope.load_cases(db, user, c, authority=authority, open_only=True)


def in_inbox(row: CaseRow) -> bool:
    """A recovery that waits for approval is out of its owner's basket and of
    every results count; validation counts it (UEP-82)."""
    return not row.recovering


def in_tab(row: CaseRow, tab: str) -> bool:
    return _TAB_TEST[tab](row)


def tab_counts(rows: Iterable[CaseRow]) -> dict[str, int]:
    rows = list(rows)
    return {tab: sum(1 for r in rows if in_tab(r, tab)) for tab in TABS}


def summary(rows: Iterable[CaseRow]) -> dict[str, int]:
    """A queue's three figures: count, over SLA, no fresh comment."""
    rows = list(rows)
    return {
        "count": len(rows),
        "over_sla": sum(1 for r in rows if r.over_sla),
        "no_comment": sum(1 for r in rows if r.stale),
    }


# --------------------------------------------------------------------------
# Home's queues (§5.7): each a predicate over the same open cases.
# UEP-37: a filed village waits in ``{ict,cra}_to_validate``, so the filing
# side leaves it out, and so a recovery (UEP-82): Results + Validation = the
# authority's open cases.
# --------------------------------------------------------------------------
def _waiting(authority: str) -> Callable[[CaseRow], bool]:
    # UEP-40: a returned filing is the contractor's to correct, not a wait.
    return lambda r: (
        r.authority == authority and r.state == STATE_WAITING and not r.in_validation and not r.returned
    )


def _contractor_rejection(r: CaseRow) -> bool:
    return in_inbox(r) and r.state == STATE_REJECTED and r.basket_role == BASKET_CONTRACTOR


def _pending(authority: str) -> Callable[[CaseRow], bool]:
    return lambda r: r.authority == authority and not r.being_checked


def _in_validation_as_recovery(authority: str) -> Callable[[CaseRow], bool]:
    return lambda r: r.authority == authority and r.recovering


#: Home queue key -> which open cases it holds.
HOME_QUEUES: dict[str, Callable[[CaseRow], bool]] = {
    "ict_pending": _pending("ICT"),
    "cra_pending": _pending("CRA"),
    "ict_case_waiting": _waiting("ICT"),
    "cra_case_waiting": _waiting("CRA"),
    # A contractor's ICT/CRA filing rail badge: both of their baskets (waiting
    # and Rejected · Contractor), not yet filed.
    "ict_case_filing": _pending("ICT"),
    "cra_case_filing": _pending("CRA"),
    "case_rejected_contractor": _contractor_rejection,
    # UEP-40: filings the PM or a coordinator returned, to correct and file again.
    "case_returned": lambda r: r.returned and not r.in_validation,
    # A team role reads only its own basket, so every open case is in it.
    "case_team_basket": in_inbox,
    # The Filing rail badge: everything in the viewer's inbox, both sides.
    "acceptance_filing": in_inbox,
    # Recoveries to approve, added to ``{ict,cra}_to_validate``.
    "ict_recoveries": _in_validation_as_recovery("ICT"),
    "cra_recoveries": _in_validation_as_recovery("CRA"),
}


def queue_rows(db: Session, user: User, key: str, c: rules.Clock | None = None) -> list[CaseRow]:
    """The open cases one Home queue holds for this user (none for a role
    with no Filing scope)."""
    if scope.viewer_kind(user) is None:
        return []
    test = HOME_QUEUES[key]
    return [r for r in open_cases(db, user, c or clock(db)) if test(r)]
