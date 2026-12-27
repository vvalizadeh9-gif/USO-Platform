"""The notification feed (UEP-41), derived: nothing is written twice.

Grown out of UEP-37's ``acceptance_cases.updates``. Each source is one query,
bounded to the last 30 days and to the caller's scope -- the same scope as
their pages -- and gives items of one shape:

    key     stable, e.g. ``sub:123:returned`` (the read state is keyed on it)
    kind    returned | rejected | approved | comment | fixed | basket_changed |
            recovery_returned | recovery_to_check | dt_sent_back | dt_confirmed |
            filing_to_check | dt_submitted
    title, place (a village name, shown in Vazirmatn), sub, at
    target  where the row opens: ``{"page": "filing", "authority", "village_id"}``
            or ``{"page": "drive_test", "site_code", "work_item_id"}``

Who hears what (the PM-approved list):

* contractor -- case events on their villages (approved, rejected, comments,
  recovery approved or sent back, new owner), their filings returned in validation, and their drive
  tests sent back or confirmed;
* basket team -- case events on the rejections in their basket (as UEP-37);
* PM, coordinator -- contractor filings and recoveries waiting to be checked,
  and drive tests
  submitted or sent again;
* coordinator -- their PIPs waiting for an answer, again when the PM reminds;
* the Submissions owner -- a draft batch created (UEP-62), and a reminder when
  it has no MTN letter number after 3 days.

Never someone's own actions. Viewer and regional manager get nothing.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core import jalali
from app.core.deps import COORDINATOR, PM
from app.models.acceptance_case import (
    BASKET_CONTRACTOR,
    EVENT_APPROVED,
    EVENT_BASKET_CHANGED,
    EVENT_COMMENT,
    EVENT_CORRECTED,
    EVENT_FIXED,
    EVENT_RECOVERY_RETURNED,
    EVENT_REJECTED,
    STATE_REJECTED,
    AcceptanceCase,
    AcceptanceCaseEvent,
)
from app.models.acceptance_workflow import (
    REVIEW_PENDING,
    REVIEW_RETURNED,
    SOURCE_CONTRACTOR,
    AcceptanceSubmission,
)
from app.models.coordinator_pip import PIP_ASSIGNED, CoordinatorPip
from app.models.reference import User
from app.models.submission import BATCH_DRAFT, SubmissionBatch
from app.models.workitem import DriveTest, Village
from app.services.acceptance_cases import counts, history, recovery, scope
from app.services.activity import sources
from app.services.submissions import scope as submissions_scope
from app.services.visibility import visible_work_item_ids

DAYS = 30
LIMIT = 60
CASE_EVENTS = (EVENT_COMMENT, EVENT_APPROVED, EVENT_REJECTED, EVENT_FIXED, EVENT_BASKET_CHANGED,
               EVENT_RECOVERY_RETURNED, EVENT_CORRECTED)
SENT_BACK = ("Returned", "Rejected")
REMIND_AFTER = timedelta(days=3)

#: Roles that check filings and drive tests.
CHECKERS = (PM, COORDINATOR)


@dataclass
class Item:
    key: str
    kind: str
    title: str
    at: datetime
    place: str | None = None
    sub: str | None = None
    target: dict = field(default_factory=dict)

    @property
    def moment(self) -> datetime:
        """Aware, so items from different sources sort together."""
        return self.at if self.at.tzinfo else self.at.replace(tzinfo=timezone.utc)

    def out(self) -> dict:
        return {"key": self.key, "kind": self.kind, "title": self.title, "place": self.place,
                "sub": self.sub, "at": self.moment.isoformat(), "target": self.target}


def audience(user: User) -> str | None:
    """contractor | team | checker, or None for a role with no bell."""
    if user.role.name in CHECKERS:
        return "checker"
    kind = scope.viewer_kind(user)
    if kind in (scope.KIND_CONTRACTOR, scope.KIND_TEAM):
        return kind
    return None


def _join(*parts: str | None) -> str | None:
    return " · ".join(p for p in parts if p) or None


def _filing_target(authority: str, village_id: int) -> dict:
    return {"page": "filing", "authority": authority, "village_id": village_id}


def _validation_target(authority: str, village_id: int) -> dict:
    return {"page": "validation", "authority": authority, "village_id": village_id}


def _site_target(site_code: str | None, work_item_id: int) -> dict:
    return {"page": "drive_test", "site_code": site_code, "work_item_id": work_item_id}


def _techs(sub: AcceptanceSubmission) -> str:
    approved = [t.technology for t in sub.technologies if t.claimed_status == "Approved"]
    rejected = [t.technology for t in sub.technologies if t.claimed_status != "Approved"]
    return _join(f"{', '.join(sorted(approved))} approved" if approved else None,
                 f"{', '.join(sorted(rejected))} rejected" if rejected else None) or ""


# --------------------------------------------------------------------------
# Source 1: case events (contractor, basket team)
# --------------------------------------------------------------------------
def _is_filing_note(e: AcceptanceCaseEvent) -> bool:
    """A filing or a return rides on a comment; those have sources of their own."""
    meta = e.meta or {}
    return bool(meta.get("filing") or meta.get("returned_submission"))


def _case_title(e: AcceptanceCaseEvent, authority: str, label: str | None) -> tuple[str, str]:
    if e.kind == EVENT_APPROVED:
        return "approved", f"{authority} approved ·"
    if e.kind == EVENT_REJECTED:
        return "rejected", _join(f"{authority} rejected", label) + " ·"
    if e.kind == EVENT_FIXED:
        return "fixed", f"{authority} recovery approved ·" if (e.meta or {}).get("approved") else f"{authority} recovered ·"
    if e.kind == EVENT_RECOVERY_RETURNED:
        return "recovery_returned", f"{authority} recovery sent back ·"
    if e.kind == EVENT_BASKET_CHANGED:
        owner = (e.meta or {}).get("basket_owner")
        return "basket_changed", f"{authority} now with {owner} ·" if owner else f"{authority} owner changed ·"
    if e.kind == EVENT_CORRECTED:
        return "corrected", f"{authority} result corrected ·"
    return "comment", f"{authority} comment ·"


def _is_news(user: User, e: AcceptanceCaseEvent, row) -> bool:
    """Two events are news only to some: a recovery sent back, to the owner
    who must do it again; a change of reason, to nobody when the owner stays.
    A letter recorded without words is news to nobody."""
    if e.kind == EVENT_RECOVERY_RETURNED:
        return _own_basket(user, row)
    if e.kind == EVENT_BASKET_CHANGED:
        return (e.meta or {}).get("owner_changed", True)
    if e.kind == EVENT_COMMENT and not e.comment:
        return False
    return not _is_filing_note(e)


def _own_basket(user: User, row) -> bool:
    own = BASKET_CONTRACTOR if user.role.name not in scope.TEAM_BASKET_ROLES else user.role.name
    return row.state == STATE_REJECTED and row.basket_role == own


def case_items(db: Session, user: User, kind: str, since: datetime) -> list[Item]:
    clock = counts.clock(db)
    load_kind = scope.KIND_CONTRACTOR_READ if kind == scope.KIND_CONTRACTOR else scope.KIND_TEAM
    rows = {r.case_id: r for r in scope.load_cases(db, user, clock, open_only=False, kind=load_kind)}
    if not rows:
        return []
    events = [e for e in db.execute(
        select(AcceptanceCaseEvent).where(
            AcceptanceCaseEvent.case_id.in_(list(rows)),
            AcceptanceCaseEvent.kind.in_(CASE_EVENTS),
            AcceptanceCaseEvent.created_at >= since,
            or_(AcceptanceCaseEvent.actor_user_id.is_(None), AcceptanceCaseEvent.actor_user_id != user.id),
        ).order_by(AcceptanceCaseEvent.created_at.desc(), AcceptanceCaseEvent.id.desc()).limit(LIMIT * 2)
    ).scalars() if _is_news(user, e, rows[e.case_id])]
    names = history._names(db, [e.actor_user_id for e in events])
    labels = history._labels(db)
    out = []
    for e in events:
        r = rows[e.case_id]
        by = names.get(e.actor_user_id)
        item_kind, title = _case_title(e, r.authority, labels.get(e.category_id))
        if item_kind in ("rejected", "basket_changed"):
            sub = "Now in your basket" if _own_basket(user, r) else _join(f"by {by}" if by else None)
        elif item_kind == "approved":
            sub = f"Confirmed by {by}" if by else None
        elif item_kind in ("comment", "recovery_returned", "corrected"):
            sub = _join(e.comment, f"by {by}" if by else None)
        else:
            sub = f"by {by}" if by else None
        out.append(Item(f"evt:{e.id}", item_kind, title, e.created_at, r.village_name or r.village_code,
                        sub, _filing_target(r.authority, r.village_id)))
    return out


# --------------------------------------------------------------------------
# Source 2: filing rounds (returned to a contractor; to check for staff)
# --------------------------------------------------------------------------
def _rounds(db: Session, villages, *where) -> list[tuple[AcceptanceSubmission, Village]]:
    return sources.submission_rows(db, villages, *where, limit=LIMIT)


def returned_items(db: Session, user: User, since: datetime) -> list[Item]:
    villages = scope.case_select(db, user, AcceptanceCase.village_id, kind=scope.KIND_CONTRACTOR_READ)
    found = _rounds(db, villages, AcceptanceSubmission.review_status == REVIEW_RETURNED,
                    AcceptanceSubmission.reviewed_at >= since,
                    or_(AcceptanceSubmission.reviewed_by.is_(None), AcceptanceSubmission.reviewed_by != user.id))
    names = history._names(db, [s.reviewed_by for s, _v in found])
    return [
        Item(f"sub:{s.id}:returned", "returned", f"{s.authority} returned ·", s.reviewed_at,
             v.village_name or v.village_code,
             _join(s.review_comment, f"by {names[s.reviewed_by]}" if s.reviewed_by in names else None),
             _filing_target(s.authority, v.id))
        for s, v in found
    ]


def to_check_items(db: Session, user: User, since: datetime) -> list[Item]:
    villages = scope.case_select(db, user, AcceptanceCase.village_id, kind=scope.KIND_STAFF)
    found = _rounds(db, villages, AcceptanceSubmission.review_status == REVIEW_PENDING,
                    AcceptanceSubmission.source == SOURCE_CONTRACTOR,
                    AcceptanceSubmission.submitted_at >= since,
                    or_(AcceptanceSubmission.submitted_by.is_(None), AcceptanceSubmission.submitted_by != user.id))
    names = history._names(db, [s.submitted_by for s, _v in found])
    return [
        Item(f"sub:{s.id}:filed", "filing_to_check", f"{s.authority} letter to check ·", s.submitted_at,
             v.village_name or v.village_code,
             _join(_techs(s), f"by {names[s.submitted_by]}" if s.submitted_by in names else None),
             _filing_target(s.authority, v.id))
        for s, v in found
    ]


def recovery_items(db: Session, user: User, since: datetime) -> list[Item]:
    """UEP-82: recoveries this PM or coordinator has to check."""
    clock = counts.clock(db)
    rows = [r for a in ("ICT", "CRA") for r in recovery.waiting(db, user, a, clock)]
    details = recovery.of_cases(db, rows)
    out = []
    for r in rows:
        found = details.get(r.case_id)
        item = Item(f"case:{r.case_id}:recovered:{found['event_id'] if found else 0}", "recovery_to_check",
                    f"{r.authority} recovery to check ·", r.recovery_since, r.village_name or r.village_code,
                    f"by {r.basket_owner}" if r.basket_owner else None, _validation_target(r.authority, r.village_id))
        if item.moment >= since:
            out.append(item)
    return out[:LIMIT]


# --------------------------------------------------------------------------
# Source 3: drive tests
# --------------------------------------------------------------------------
_held_by = sources.held_by


def _rounds_of(db: Session, tests: list[DriveTest]) -> dict[int, int]:
    """Each drive test's round: its place among the site's in-app tests."""
    ids = {t.work_item_id for t in tests}
    if not ids:
        return {}
    by_site: dict[int, list[int]] = {}
    for dt_id, wi in db.execute(
        select(DriveTest.id, DriveTest.work_item_id)
        .where(DriveTest.work_item_id.in_(ids), DriveTest.source == "app", DriveTest.status != "Superseded")
        .order_by(DriveTest.id)
    ).all():
        by_site.setdefault(wi, []).append(dt_id)
    return {t.id: (by_site.get(t.work_item_id, []).index(t.id) + 1 if t.id in by_site.get(t.work_item_id, []) else 1)
            for t in tests}


def _tests(db: Session, *where) -> list[tuple[DriveTest, str | None, str | None]]:
    return sources.drive_test_rows(db, *where, limit=LIMIT)


def _started(db: Session, work_item_ids: set[int]) -> dict[int, int]:
    """Villages with an acceptance case, per site: "acceptance has started"."""
    if not work_item_ids:
        return {}
    return dict(db.execute(
        select(Village.work_item_id, func.count(func.distinct(AcceptanceCase.village_id)))
        .join(AcceptanceCase, AcceptanceCase.village_id == Village.id)
        .where(Village.work_item_id.in_(work_item_ids))
        .group_by(Village.work_item_id)
    ).all())


def dt_result_items(db: Session, user: User, since: datetime) -> list[Item]:
    found = _tests(db, DriveTest.status.in_(("Approved", *SENT_BACK)),
                   DriveTest.coordinator_reviewed_at >= since, _held_by(user.contractor_id),
                   or_(DriveTest.coordinator_reviewed_by.is_(None), DriveTest.coordinator_reviewed_by != user.id))
    rounds = _rounds_of(db, [t for t, _s, _c in found])
    started = _started(db, {t.work_item_id for t, _s, _c in found if t.status == "Approved"})
    out = []
    for t, site, _c in found:
        target = _site_target(site, t.work_item_id)
        if t.status == "Approved":
            n = started.get(t.work_item_id, 0)
            sub = f"Acceptance has started for {n} village{'s' if n != 1 else ''}" if n else None
            out.append(Item(f"dt:{t.id}:confirmed", "dt_confirmed", f"DT confirmed · {site}",
                            t.coordinator_reviewed_at, None, sub, target))
        else:
            out.append(Item(f"dt:{t.id}:sent_back", "dt_sent_back", f"Drive test sent back · {site}",
                            t.coordinator_reviewed_at, None,
                            _join(t.coordinator_comment, f"round {rounds.get(t.id, 1)}"), target))
    return out


def dt_submitted_items(db: Session, user: User, since: datetime) -> list[Item]:
    found = _tests(db, DriveTest.status == "Submitted", DriveTest.submitted_at >= since,
                   DriveTest.work_item_id.in_(visible_work_item_ids(user, db)))
    rounds = _rounds_of(db, [t for t, _s, _c in found])
    out = []
    for t, site, contractor in found:
        n = rounds.get(t.id, 1)
        if n > 1:
            title, sub = f"Drive test sent again · {site}", _join(
                f"Round {n}", f"“{t.contractor_comment}”" if t.contractor_comment else None)
        else:
            day = f"{t.execution_date.day} {t.execution_date:%b}" if t.execution_date else None
            title, sub = f"Drive test submitted · {site}", _join(contractor, f"DT date {day}" if day else None)
        out.append(Item(f"dt:{t.id}:submitted", "dt_submitted", title, t.submitted_at, None, sub,
                        _site_target(site, t.work_item_id)))
    return out


def batch_items(db: Session, user: User, since: datetime, now: datetime) -> list[Item]:
    """UEP-62: the owner hears of a new draft batch, and again after 3 days with no letter number."""
    if not submissions_scope.is_owner(db, user):
        return []
    drafts = db.execute(select(SubmissionBatch).where(
        SubmissionBatch.status == BATCH_DRAFT, SubmissionBatch.created_at >= since - REMIND_AFTER,
    )).scalars()
    out = []
    for b in drafts:
        target = {"page": "submission_batch", "number": b.number}
        at = Item("", "", "", b.created_at).moment
        if b.created_by != user.id and at >= since:
            out.append(Item(f"batch:{b.id}:created", "batch_created", f"Batch #{b.number} is ready to send to ICT",
                            at, None, "Download the package and issue the letter", target))
        if not b.mtn_letter_no and now - at >= REMIND_AFTER:
            out.append(Item(f"batch:{b.id}:remind", "batch_remind", f"Batch #{b.number} has no letter number",
                            at + REMIND_AFTER, None, "3 days since it was created", target))
    return out


def pip_items(db: Session, user: User, since: datetime) -> list[Item]:
    """The caller's PIPs waiting for an answer: one item a month, new again
    each time the PM reminds."""
    asked: dict[tuple[int, int], datetime] = {}
    for pip in db.execute(
        select(CoordinatorPip).where(
            CoordinatorPip.coordinator_id == user.id,
            CoordinatorPip.is_current.is_(True),
            CoordinatorPip.status == PIP_ASSIGNED,
        )
    ).scalars():
        at = Item("", "", "", pip.reminded_at or pip.set_at).moment
        month = (pip.shamsi_year, pip.shamsi_month)
        asked[month] = max(at, asked.get(month, at))
    return [
        Item(f"pip:{y}-{m}:{int(at.timestamp())}", "pip_to_answer", f"Your PIP for {jalali.month_name_en(m)} is ready",
             at, None, "Confirm it or ask for another number", {"page": "monthly_plan", "year": y, "month": m})
        for (y, m), at in asked.items() if at >= since
    ]


# --------------------------------------------------------------------------
# The feed
# --------------------------------------------------------------------------
def items(db: Session, user: User, now: datetime | None = None) -> list[Item]:
    """The caller's items of the last 30 days, newest first, at most 60."""
    who = audience(user)
    if who is None:
        return []
    now = now or datetime.now(timezone.utc)
    since = now - timedelta(days=DAYS)
    found: list[Item] = []
    if who == scope.KIND_CONTRACTOR:
        found += case_items(db, user, who, since)
        found += returned_items(db, user, since)
        found += dt_result_items(db, user, since)
    elif who == scope.KIND_TEAM:
        found += case_items(db, user, who, since)
    else:
        found += to_check_items(db, user, since)
        found += recovery_items(db, user, since)
        found += dt_submitted_items(db, user, since)
        found += batch_items(db, user, since, now)
        found += pip_items(db, user, since)
    # An imported verdict is stamped at noon (Tehran) on its day, so before
    # noon it lies ahead of now; it is news once its moment has come. Kept
    # back until then, it can never outrank "Mark all as read".
    found = [i for i in found if i.moment <= now]
    found.sort(key=lambda i: i.moment, reverse=True)
    return found[:LIMIT]

