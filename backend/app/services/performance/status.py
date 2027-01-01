"""The Status tab: where everything stands right now, and why the rest isn't
done, for drive test, ICT and CRA (UEP-43a).

A snapshot, never a history. Every figure is a fold of one list of
:class:`Entry` -- *one village sitting in one row* -- so the chain, the three
columns, the group totals, the drill list and its Excel file cannot disagree:
the drill filters the very entries the row counted.

Nothing is defined here that Roles Performance already defines:

* the universe is :func:`facts.load` (the target villages of every live work
  item), narrowed to a scope by :class:`ownership.Ownership` exactly as Area
  does, so "Total assigned" *is* Area's "Total villages";
* On air, DT done (``is_dt_done``: it includes CPM-imported Done sites) and
  the approvals are the same flags Area counts;
* the one new rule, "a site is approved only when all its target villages are",
  lives in :func:`definitions.site_approved`.

Drive test rows (staff) are read in the order below and the first match wins;
a state recorded in UEP always beats a CPM column::

    1 Waiting for review      active DriveTest, Submitted
    2 Handed back             active assignment with returned_at
    3 With contractor         active assignment, nothing handed in
    4 Health check            an open health-check task
    5 Awaiting triage         failed, no category yet
    6 <problem category>      Fix in progress: the category opened first (UEP-76;
                              the lists behind the row still name them all)
    7 Waiting for re-check    every fix closed: another health check is due
    8 Ready for drive test    Health check passed, no assignment
    9-11 from CPM             Ongoing / Problematic / Not started

The health-check state is :func:`health_check._state_of` (``_hc_state`` minus
the round and the "why is it back" line, which lazy-load every fix's category
one query at a time).
"""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import jalali
from app.core.deps import CONTRACTOR
from app.models.acceptance_case import (
    STATE_APPROVED,
    STATE_REJECTED,
    AcceptanceCase,
    AcceptanceRejectionCategory,
)
from app.models.acceptance_workflow import (
    AUTHORITY_CRA,
    AUTHORITY_ICT,
    REVIEW_PENDING,
    REVIEW_RETURNED,
    REVIEW_WITHDRAWN,
    AcceptanceSubmission,
)
from app.models.health_check import HcAssignment, HcRemediation, HcTask
from app.models.reference import ProblemCategory, Role
from app.models.submission import BATCH_SENT, SubmissionBatch, SubmissionItem
from app.models.workitem import DriveTest, Village
from app.services import dt_universe, kpi, sla_policy
from app.services.cpm_columns import cpm_label
from app.services import drive_test_analytics as dta
from app.services import health_check as hc
from app.services.acceptance_cases.rules import local_date
from app.services.performance import definitions as D
from app.services.performance import facts as F
from app.services.performance import groupings
from app.services.performance.common import scope_dict, scope_for
from app.services.performance import waiting
from app.services.performance.ownership import Ownership
from app.services.visibility import visible_work_item_ids

COLUMN_DT, COLUMN_ICT, COLUMN_CRA = "dt", "ict", "cra"
COLUMNS = (COLUMN_DT, COLUMN_ICT, COLUMN_CRA)
#: Chain steps a number can be clicked on, besides the three columns.
STAGE_NOT_ON_AIR, STAGE_NOT_BOTH = "on_air_pending", "both_pending"
#: The last two are the Map's (UEP-77): what is pending where Status has no
#: column. The chain does not show them.
STAGES = ("assigned", "on_air", "dt_done", "ict_approved", "cra_approved", "both_approved",
          STAGE_NOT_ON_AIR, STAGE_NOT_BOTH)
#: Counted in sites, as the card or layer that is clicked is.
SITE_STAGES = frozenset({COLUMN_DT, STAGE_NOT_ON_AIR})
DRILL_UNITS = ("villages", "sites")

#: The three states every count on Status is split by (UEP-76): moving or
#: waiting, a problem or a rejection, not started or not sent.
STATE_MOVING, STATE_PROBLEM, STATE_NOT_STARTED = "og", "pr", "ns"
STATES = (STATE_MOVING, STATE_PROBLEM, STATE_NOT_STARTED)

TONE_PROGRESS, TONE_WAITING, TONE_BAD = "progress", "waiting", "bad"
G_PROGRESS, G_PROBLEMATIC = "In progress", "Problematic"
G_WAITING, G_REJECTED = "Waiting", "Rejected"
G_YOURS, G_HANDED_IN = "Waiting for your drive test", "Handed in"
#: Groups in the order a column lists them.
GROUP_ORDER = (G_PROGRESS, G_PROBLEMATIC, G_YOURS, G_HANDED_IN, G_WAITING, G_REJECTED)

OWNER_STAFF = "PM / coordinator"
OWNER_CONTRACTOR = "Contractor"
ROLE_PM, ROLE_COORDINATOR = "PM", "Coordinator"
NOTE_CPM, NOTE_IMPORTED = "from CPM", "imported"
UNKNOWN_PROVINCE = "Unknown province"

R_REVIEW = "Waiting for review"
R_HANDED_BACK = "Handed back"
R_WITH_CONTRACTOR = "With contractor"
R_HEALTH_CHECK = "Health check"
R_TRIAGE = "Awaiting triage"
R_RECHECK = "Waiting for re-check"
R_READY = "Ready for drive test"
R_ONGOING = "Ongoing (from CPM)"
R_PROBLEMATIC_CPM = "Problematic (from CPM, no category)"
R_NOT_STARTED = "Not started"
R_HANDED_IN = "Handed in, waiting for review"
R_FEEDBACK = "Waiting for feedback"
R_VALIDATION = "In validation"
R_RETURNED = "Returned"
R_NO_CATEGORY = "Rejected · no category"
R_NOT_SENT = "Not sent to ICT yet"
R_SENT = "Sent, waiting for ICT"
OWNER_ICT = "ICT authority"
#: How :func:`cpm_columns.cpm_label` writes CPM's "Reject - Coverage".
REJECT_PREFIX = "Reject · "
#: Nothing has begun on these (or, handed in, nothing is left for the reader).
NOT_STARTED_REASONS = frozenset({R_NOT_STARTED, R_NOT_SENT, R_HANDED_IN})


@dataclass(frozen=True, slots=True)
class Place:
    """Where one village stands in a column, and since when."""

    group: str
    tone: str
    reason: str
    owner: str
    owner_role: str
    since: date | None = None
    note: str | None = None
    late: bool = False
    #: Other open problem categories of the same site, named in lists only.
    also: tuple[str, ...] = ()

    @property
    def state(self) -> str:
        if self.tone == TONE_BAD:
            return STATE_PROBLEM
        return STATE_NOT_STARTED if self.reason in NOT_STARTED_REASONS else STATE_MOVING

    @property
    def label(self) -> str:
        """The reason as Status shows it: the state is said by the colour (or
        the file's status), so "Reject · Coverage" is "Coverage", and a
        contractor's province has its English name."""
        if self.group == G_YOURS:
            return kpi.province_label(self.reason)
        if self.reason == R_HANDED_IN:
            return G_HANDED_IN
        return self.reason.removeprefix(REJECT_PREFIX)

    @property
    def labels(self) -> str:
        """Every reason of the village or site, the counted one first."""
        return " · ".join((self.label, *self.also))


@dataclass(frozen=True, slots=True)
class Entry:
    """One village in one row. A village has one entry per column (UEP-76)."""

    village: F.VillageNow
    place: Place


@dataclass
class Column:
    key: str
    pending: list[F.VillageNow]
    base_key: str
    entries: list[Entry]


@dataclass
class Status:
    today: date
    scope: kpi.Scope
    own: bool
    rows: dict[int, object]
    villages: list[F.VillageNow]
    stages: dict[str, list[F.VillageNow]]
    columns: dict[str, Column]
    #: The whole country's villages, for Against national. None for a
    #: contractor, who is shown no national figure (UEP-37).
    country: list[F.VillageNow] | None = None


def age_days(since: date | None, today: date) -> int | None:
    return None if since is None else max((today - since).days, 0)


def _day(moment: datetime | date | None) -> date | None:
    return local_date(moment)


# ----- Who and what ---------------------------------------------------------


def parse_scope(text: str | None) -> tuple[str | None, str | None]:
    """``"rm:Pirayesh"`` -> ``("rm", "Pirayesh")``; ``"country"`` or nothing
    -> ``("country", None)`` / ``(None, None)``."""
    if not text:
        return None, None
    lens, _, key = text.partition(":")
    return lens, key or None


def _members(db: Session, user, scope: kpi.Scope, narrow: str | None, facts: F.Facts):
    """The villages of this reader's scope.

    A contractor's are the work items their Drive test dashboard counts
    (UEP-40), as on Area. Anybody else's are the cells their scope owns. A
    coordinator or regional manager may narrow *within* that to one contractor
    working there (never to somebody else's).
    """
    if user.role.name == CONTRACTOR:
        ids = set(db.execute(visible_work_item_ids(user, db)).scalars())
        inside = [v for v in facts.villages if v.site.id in ids]
    else:
        in_scope = Ownership.load(db).in_scope(scope, dated=False)
        inside = [v for v in facts.villages if in_scope(v.site.province_fa, v.site.contractor)]
    if narrow is None:
        return inside
    wanted = narrow.casefold()
    present = {(v.site.contractor or "").casefold() for v in inside}
    if wanted not in present:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "That contractor is not in your scope")
    return [v for v in inside if (v.site.contractor or "").casefold() == wanted]


def contractors_in_scope(db: Session, user) -> list[str]:
    """The contractors working in a coordinator's or regional manager's
    scope: what their Scope picker offers besides "My regions"/"My provinces"."""
    facts = F.load(db)
    scope = scope_for(db, user, None, None)
    in_scope = Ownership.load(db).in_scope(scope, dated=False)
    return sorted({
        s.contractor for s in facts.sites
        if s.contractor and in_scope(s.province_fa, s.contractor)
    }, key=str.casefold)


# ----- Build ----------------------------------------------------------------


def build(db: Session, user, scope_text: str | None) -> Status:
    lens, key = parse_scope(scope_text)
    own = user.role.name == CONTRACTOR
    narrow = None
    if lens == kpi.LENS_CONTRACTOR and not own and not kpi.may_compare(user):
        lens, key, narrow = None, None, key
    scope = scope_for(db, user, lens, key)

    rows = dt_universe.load_all(db)
    facts = F.load(db, rows)
    villages = _members(db, user, scope, narrow, facts)
    today = jalali.tehran_today()
    ids = None if scope.is_country and not own else {v.id for v in villages}

    stages = _stages(villages, own)
    done = stages["dt_done"]
    dt_pending = [v for v in villages if (not v.site.dt_done if own else v.site.on_air and not v.site.dt_done)]
    by_id = {r.id: r for r in rows}
    columns = {
        COLUMN_DT: Column(COLUMN_DT, dt_pending, "assigned" if own else "on_air",
                          _dt_entries(db, dt_pending, by_id, own, today)),
        **_acceptance_columns(db, done, ids),
    }
    return Status(today, scope, own, by_id, villages, stages, columns,
                  None if own else facts.villages)


def _stages(villages: list[F.VillageNow], own: bool) -> dict[str, list[F.VillageNow]]:
    """Who is at each step of the chain. ``ict`` / ``cra`` / ``both`` are the
    villages approved: the Area flags, so the figures match Area's."""
    return {
        "assigned": villages,
        "on_air": [v for v in villages if v.site.on_air],
        "dt_done": [v for v in villages if v.site.dt_done],
        "ict_approved": [v for v in villages if v.ict],
        "cra_approved": [v for v in villages if v.cra],
        "both_approved": [v for v in villages if v.fully],
        STAGE_NOT_ON_AIR: [v for v in villages if not v.site.on_air],
        STAGE_NOT_BOTH: [v for v in villages if v.site.dt_done and not v.fully],
    }


# ----- Drive test -----------------------------------------------------------


@dataclass(frozen=True, slots=True)
class _Fix:
    """One open fix of a site's failed health check."""

    id: int
    task_id: int
    category: str
    role: str | None
    opened: datetime


@dataclass
class _DtFacts:
    submitted: dict[int, datetime]
    busy: set[int]
    checking_since: dict[int, datetime]
    latest: dict[int, HcTask]
    fixes: dict[int, list[_Fix]]
    sla_days: int


def _load_dt_facts(db: Session) -> _DtFacts:
    """Everything the drive-test rows need beyond the work-item columns, in a
    fixed handful of queries however many sites there are."""
    submitted = dict(db.execute(
        select(DriveTest.work_item_id, DriveTest.submitted_at).where(
            DriveTest.is_active.is_(True), DriveTest.status == "Submitted"
        )
    ).all())
    checking_since = dict(db.execute(
        select(HcTask.work_item_id, HcAssignment.assigned_at)
        .join(HcAssignment, HcAssignment.id == HcTask.hc_assignment_id)
        .where(HcTask.completed_at.is_(None))
    ).all())
    fixes: dict[int, list[_Fix]] = defaultdict(list)
    for wid, *fix in db.execute(
        select(HcRemediation.work_item_id, HcRemediation.id, HcRemediation.hc_task_id,
               ProblemCategory.name, Role.name, HcRemediation.opened_at)
        .join(ProblemCategory, ProblemCategory.id == HcRemediation.problem_category_id)
        .outerjoin(Role, Role.id == ProblemCategory.owner_role_id)
        .where(HcRemediation.closed_at.is_(None))
    ):
        fixes[wid].append(_Fix(*fix))
    return _DtFacts(
        submitted=submitted,
        busy=hc.work_item_ids_in_open_hc(db),
        checking_since=checking_since,
        latest=hc.latest_completed_tasks(db),
        fixes=fixes,
        sla_days=sla_policy.get_all(db)["dt_test"],
    )


def _dt_entries(db, pending, by_id, own: bool, today: date) -> list[Entry]:
    facts = _load_dt_facts(db)
    place_of = _contractor_place if own else _staff_place
    cache: dict[int, Place] = {}
    entries = []
    for village in pending:
        site_id = village.site.id
        if site_id not in cache:
            cache[site_id] = place_of(by_id[site_id], village.site, facts, today)
        entries.append(Entry(village, cache[site_id]))
    return entries


def _active(row):
    return next((a for a in row.assignments if a.is_active), None)


def _contractor_place(row, site: F.SiteNow, facts: _DtFacts, today: date) -> Place:
    """A contractor's column adds up with two rows, and never shows a health
    check, a problem or an on-air total (PM decision, UEP-43a 0.2)."""
    submitted = facts.submitted.get(row.id)
    if submitted is not None:
        return Place(G_HANDED_IN, TONE_WAITING, R_HANDED_IN, OWNER_STAFF, ROLE_PM, _day(submitted))
    active = _active(row)
    since = _day(active.assigned_at) if active is not None else None
    late = since is not None and age_days(since, today) > facts.sla_days
    return Place(G_YOURS, TONE_PROGRESS, site.province_fa or UNKNOWN_PROVINCE,
                  OWNER_CONTRACTOR, OWNER_CONTRACTOR, since, late=late)


def _staff(group: str, tone: str, reason: str, since, note=None) -> Place:
    return Place(group, tone, reason, OWNER_STAFF, ROLE_PM, since, note)


def _with_contractor(group: str, tone: str, reason: str, since, note=None) -> Place:
    return Place(group, tone, reason, OWNER_CONTRACTOR, OWNER_CONTRACTOR, since, note)


def _staff_place(row, site: F.SiteNow, facts: _DtFacts, today: date) -> Place:
    """The one row a pending site sits in. The first match wins."""
    submitted = facts.submitted.get(row.id)
    if submitted is not None:
        return _staff(G_PROGRESS, TONE_PROGRESS, R_REVIEW, _day(submitted))
    active = _active(row)
    if active is not None and active.returned_at is not None:
        return _staff(G_PROGRESS, TONE_PROGRESS, R_HANDED_BACK, _day(active.returned_at))
    if active is not None:
        return _with_contractor(G_PROGRESS, TONE_PROGRESS, R_WITH_CONTRACTOR, _day(active.assigned_at))

    task = facts.latest.get(row.id)
    state = hc.HC_STATE_IN_PROGRESS if row.id in facts.busy else hc._state_of(task)
    finished = _day(task.completed_at) if task is not None else None
    if state == hc.HC_STATE_IN_PROGRESS:
        return _with_contractor(G_PROGRESS, TONE_PROGRESS, R_HEALTH_CHECK,
                                 _day(facts.checking_since.get(row.id)))
    if state == hc.HC_STATE_AWAITING_TRIAGE:
        return _staff(G_PROGRESS, TONE_PROGRESS, R_TRIAGE, finished)
    if state == hc.HC_STATE_FIXING:
        place = _fix_place(row.id, task, facts)
        if place is not None:
            return place
    if state == hc.HC_STATE_READY_FOR_RECHECK:
        closed = [r.closed_at for r in task.remediations if r.closed_at is not None]
        return _staff(G_PROGRESS, TONE_PROGRESS, R_RECHECK, _day(max(closed)) if closed else finished)
    if state == hc.HC_STATE_PASSED:
        return _staff(G_PROGRESS, TONE_PROGRESS, R_READY, finished)
    return _cpm_place(row, site)


def _fix_place(work_item_id: int, task: HcTask, facts: _DtFacts) -> Place | None:
    """The open fix opened first is the site's reason, so the reasons add up
    to the sites; the others go along by name. Names and owners are the
    ``problem_categories`` table's, never a list in code."""
    fixes = sorted(
        (fix for fix in facts.fixes.get(work_item_id, ()) if fix.task_id == task.id),
        key=lambda fix: (fix.opened, fix.id),
    )
    if not fixes:
        return None
    first = fixes[0]
    others = dict.fromkeys(fix.category for fix in fixes[1:] if fix.category != first.category)
    return Place(G_PROBLEMATIC, TONE_BAD, first.category, first.role or OWNER_STAFF,
                 first.role or ROLE_PM, _day(first.opened), also=tuple(others))


def _cpm_place(row, site: F.SiteNow) -> Place:
    """Nothing recorded in UEP: read CPM's drive test column. CPM has no state
    date, so these age from the on-air date."""
    if dta.is_ongoing(row):
        return _with_contractor(G_PROGRESS, TONE_PROGRESS, R_ONGOING, site.on_air_day, NOTE_CPM)
    if dta.is_problematic(row):
        return _staff(G_PROBLEMATIC, TONE_BAD, _problem_category(row), site.on_air_day, NOTE_CPM)
    return _staff(G_PROGRESS, TONE_PROGRESS, R_NOT_STARTED, site.on_air_day, NOTE_CPM)


def _problem_category(row) -> str:
    """UEP-64: the category the Drive test dashboard's "Where the pending is"
    shows (CPM column AX unless a health check named one), so the two pages
    list the same reasons."""
    category = dta.effective_problem_category(row)
    return R_PROBLEMATIC_CPM if category == dta.UNCATEGORIZED else category


# ----- ICT and CRA ----------------------------------------------------------


@dataclass(frozen=True, slots=True)
class _Case:
    state: str
    since: date | None
    legacy: bool
    category: str | None
    basket: str | None


@dataclass(frozen=True, slots=True)
class _Filing:
    status: str
    submitted: date | None
    reviewed: date | None


@dataclass
class _AcceptanceFacts:
    cases: dict[tuple[int, str], _Case]
    filings: dict[tuple[int, str], _Filing]
    sent: dict[int, tuple[bool, date | None]]
    #: UEP-64: CPM's ICT Status / CRA Status text per village.
    cpm: dict[tuple[int, str], str]


def _only(stmt, column, ids: set[int] | None):
    return stmt if ids is None else stmt.where(column.in_(ids))


def _load_acceptance_facts(db: Session, ids: set[int] | None) -> _AcceptanceFacts:
    cases = {
        (vid, authority): _Case(state, since, bool(legacy), label, basket)
        for vid, authority, state, since, legacy, basket, label in db.execute(
            _only(
                select(AcceptanceCase.village_id, AcceptanceCase.authority, AcceptanceCase.state,
                       AcceptanceCase.state_since, AcceptanceCase.legacy, AcceptanceCase.basket_role,
                       AcceptanceRejectionCategory.label)
                .outerjoin(AcceptanceRejectionCategory,
                           AcceptanceRejectionCategory.id == AcceptanceCase.category_id)
                .where(AcceptanceCase.state != STATE_APPROVED),
                AcceptanceCase.village_id, ids)
        )
    }
    filings: dict[tuple[int, str], _Filing] = {}
    for vid, authority, state, submitted, reviewed in db.execute(
        _only(
            select(AcceptanceSubmission.village_id, AcceptanceSubmission.authority,
                   AcceptanceSubmission.review_status, AcceptanceSubmission.submitted_at,
                   AcceptanceSubmission.reviewed_at)
            .where(AcceptanceSubmission.review_status != REVIEW_WITHDRAWN)
            .order_by(AcceptanceSubmission.round_no, AcceptanceSubmission.id),
            AcceptanceSubmission.village_id, ids)
    ):
        # Ascending: the last filing of a village and authority wins.
        filings[(vid, authority)] = _Filing(state, _day(submitted), _day(reviewed))
    sent = {
        vid: (batch_status == BATCH_SENT or (batch_id is None and sent_at is not None), sent_at)
        for vid, batch_id, batch_status, sent_at in db.execute(
            _only(
                select(SubmissionItem.village_id, SubmissionItem.batch_id, SubmissionBatch.status,
                       SubmissionItem.sent_at)
                .outerjoin(SubmissionBatch, SubmissionBatch.id == SubmissionItem.batch_id)
                .where(SubmissionItem.superseded_at.is_(None)),
                SubmissionItem.village_id, ids)
        )
    }
    cpm: dict[tuple[int, str], str] = {}
    for vid, ict, cra in db.execute(
        _only(select(Village.id, Village.cpm_ict_status, Village.cpm_cra_status)
              .where((Village.cpm_ict_status.is_not(None)) | (Village.cpm_cra_status.is_not(None))),
              Village.id, ids)
    ):
        cpm.update({(vid, a): t for a, t in ((AUTHORITY_ICT, ict), (AUTHORITY_CRA, cra)) if t})
    return _AcceptanceFacts(cases, filings, sent, cpm)


def _acceptance_columns(db: Session, done: list[F.VillageNow], ids: set[int] | None) -> dict[str, Column]:
    facts = _load_acceptance_facts(db, ids)
    out = {}
    for key, authority, approved in ((COLUMN_ICT, AUTHORITY_ICT, lambda v: v.ict),
                                     (COLUMN_CRA, AUTHORITY_CRA, lambda v: v.cra)):
        pending = [v for v in done if not approved(v)]
        entries = [Entry(v, _acceptance_place(v, authority, facts)) for v in pending]
        out[key] = Column(key, pending, "dt_done", entries)
    return out


def _acceptance_place(village: F.VillageNow, authority: str, facts: _AcceptanceFacts) -> Place:
    """UEP-70: CPM's ICT / CRA Status cell is the category when there is one
    (Pending, Remain, Reject - X...); UEP's own reason (below) only where CPM
    is blank. The owner and the clock stay UEP's."""
    place = _uep_acceptance_place(village, authority, facts)
    cpm = facts.cpm.get((village.id, authority))
    if cpm is None:
        return place
    label = _cpm_acceptance_place(cpm, place.owner, place.owner_role, place.since)
    return Place(label.group, label.tone, label.reason, place.owner, place.owner_role,
                 place.since, NOTE_CPM)


def _uep_acceptance_place(village: F.VillageNow, authority: str, facts: _AcceptanceFacts) -> Place:
    """Read a village's position from its case and its latest filing. A
    village with no case yet waits from its drive test date."""
    case = facts.cases.get((village.id, authority))
    since = case.since if case else village.site.dt_day
    note = NOTE_IMPORTED if case and case.legacy else None
    cpm = facts.cpm.get((village.id, authority))
    if case is not None and case.state == STATE_REJECTED:
        if case.category is None:
            if cpm is not None:
                return _cpm_acceptance_place(cpm, OWNER_STAFF, ROLE_PM, since)
            return Place(G_REJECTED, TONE_BAD, R_NO_CATEGORY, OWNER_STAFF, ROLE_PM, since, note)
        owner = case.basket or OWNER_STAFF
        return Place(G_REJECTED, TONE_BAD, case.category, owner, owner, since, note)
    filing = facts.filings.get((village.id, authority))
    if filing is not None and filing.status == REVIEW_PENDING:
        return Place(G_WAITING, TONE_WAITING, R_VALIDATION, ROLE_COORDINATOR, ROLE_COORDINATOR,
                     filing.submitted or since, note)
    if filing is not None and filing.status == REVIEW_RETURNED:
        return Place(G_WAITING, TONE_WAITING, R_RETURNED, OWNER_CONTRACTOR, OWNER_CONTRACTOR,
                     filing.reviewed or since, note)
    if authority == AUTHORITY_ICT:
        place = _ict_waiting(village.id, facts, since, note)
        if place.reason == R_NOT_SENT and cpm is not None:
            return _cpm_acceptance_place(cpm, OWNER_STAFF, ROLE_PM, since)
        return place
    if cpm is not None:
        return _cpm_acceptance_place(cpm, OWNER_CONTRACTOR, OWNER_CONTRACTOR, since)
    return Place(G_WAITING, TONE_WAITING, R_FEEDBACK, OWNER_CONTRACTOR, OWNER_CONTRACTOR, since, note)


def _cpm_acceptance_place(text: str, owner: str, role: str, since: date | None) -> Place:
    """UEP-64: where UEP has no reason of its own, CPM's ICT / CRA Status cell
    is the reason (Reject, Pending, Remain, WF Letter...). A reject is
    Rejected; anything else is still Waiting. Only the label and group come
    from CPM: which villages are pending is unchanged."""
    label = cpm_label(text)
    if label.casefold().startswith("reject"):
        return Place(G_REJECTED, TONE_BAD, label, owner, role, since, NOTE_CPM)
    return Place(G_WAITING, TONE_WAITING, label, owner, role, since, NOTE_CPM)


def _ict_waiting(village_id: int, facts: _AcceptanceFacts, since: date | None, note: str | None) -> Place:
    """UEP-21 records what was sent to ICT HQ, so for ICT "waiting for
    feedback" splits into not sent yet and sent. CRA has no such record."""
    sent, sent_on = facts.sent.get(village_id, (False, None))
    if sent:
        return Place(G_WAITING, TONE_WAITING, R_SENT, OWNER_ICT, OWNER_ICT, sent_on or since, note)
    return Place(G_WAITING, TONE_WAITING, R_NOT_SENT, OWNER_STAFF, ROLE_PM, since, note)


# ----- Payload --------------------------------------------------------------


def count(villages) -> dict:
    """Villages and sites, each counted once however many rows list them."""
    return {
        "villages": len({v.id for v in villages}),
        "sites": len({v.site.id for v in villages}),
    }


def counted_id(stage: str, village: F.VillageNow) -> int:
    """What one village adds to a stage's count: its site for the stages
    counted in sites, itself everywhere else (UEP-56)."""
    return village.site.id if stage in SITE_STAGES else village.id


def _approved_sites(villages, test) -> int:
    by_site: dict[int, list[bool]] = defaultdict(list)
    for v in villages:
        by_site[v.site.id].append(test(v))
    return sum(D.site_approved(flags) for flags in by_site.values())


def stage_counts(villages: list[F.VillageNow], own: bool = False) -> dict[str, dict]:
    """Villages and sites at each chain step: Status's numbers (and Rollout
    today's, UEP-55)."""
    out = {}
    for key, members in _stages(villages, own).items():
        counts = count(members)
        if key in APPROVED_TESTS:
            counts["sites"] = _approved_sites(villages, APPROVED_TESTS[key])
        out[key] = counts
    return out


#: How a village counts as approved at each of the last three steps.
APPROVED_TESTS = {
    "ict_approved": lambda v: v.ict,
    "cra_approved": lambda v: v.cra,
    "both_approved": lambda v: v.fully,
}
CHAIN = (
    ("assigned", None, None), ("on_air", "assigned", None), ("dt_done", "on_air", None),
    ("ict_approved", "dt_done", "ICT"), ("cra_approved", "dt_done", "CRA"),
    ("both_approved", "dt_done", None),
)
OWN_CHAIN = tuple(
    (key, "assigned" if base == "on_air" else base, authority)
    for key, base, authority in CHAIN if key != "on_air"
)
LABELS = {
    "assigned": "Total assigned", "on_air": "On air", "dt_done": "Drive-tested",
    "ict_approved": "approved", "cra_approved": "approved", "both_approved": "Accepted",
}
#: How a card or column names the step it is a share of: "62% of on air".
BASE_LABELS = {"assigned": "assigned", "on_air": "on air", "dt_done": "drive-tested"}
#: UEP-63: a tile's On air and DT done are shares of work items (sites); the
#: approvals are shares of the DT-done villages.
WORK_ITEM_STEPS = ("on_air", "dt_done")


def share(counts: dict[str, dict], key: str, base: str) -> dict:
    """A step as its tile shows it: on air and drive test are shares of sites
    (UEP-63), the approvals of villages. Against national ranks on the same."""
    unit = "sites" if key in WORK_ITEM_STEPS else "villages"
    done, of = counts[key][unit], counts[base][unit]
    return {"unit": unit, "count": done, "of": of, "pct": D.pct(done, of)}


def chain_steps(own: bool) -> tuple:
    return OWN_CHAIN if own else CHAIN


def _chain(status_: Status) -> list[dict]:
    counts = stage_counts(status_.villages, status_.own)
    items = []
    for key, base, authority in chain_steps(status_.own):
        label = "Assigned to you" if key == "assigned" and status_.own else LABELS[key]
        tile = share(counts, key, base) if base else None
        items.append({
            "key": key, "label": label, "authority": authority, **counts[key],
            "base": base, "base_label": BASE_LABELS.get(base),
            "pct": D.pct(counts[key]["villages"], counts[base]["villages"]) if base else None,
            # What the tile shows (UEP-63). Rollout today keeps ``pct``.
            "tile_pct": tile["pct"] if tile else None,
            "tile": tile,
        })
    return items


def village_ages(entries: list[Entry], today: date) -> dict[int, int | None]:
    """Each village's wait in one column."""
    return {e.village.id: age_days(e.place.since, today) for e in entries}


def _summary(members: list[Entry], today: date) -> dict:
    """What every row (and every owner) shows: villages and sites counted once
    each, and how many sites are over their SLA."""
    return {
        **count([e.village for e in members]),
        "over_sla": len({e.village.site.id for e in members if e.place.late}),
    }


def _waits(column: str, entries: list[Entry], today: date) -> list[int | None]:
    """One wait per thing the column counts: drive test per site (its villages
    share one place), ICT and CRA per village."""
    return list({counted_id(column, e.village): age_days(e.place.since, today) for e in entries}.values())


def _rows(column: str, entries: list[Entry], today: date) -> list[dict]:
    """The column's rows. ``ages`` splits each row's own count over the age
    bands, so the page can show the wait of any reason or state."""
    grouped: dict[tuple, list[Entry]] = defaultdict(list)
    for e in entries:
        p = e.place
        grouped[(p.group, p.tone, p.reason, p.owner, p.owner_role)].append(e)
    rows = []
    for (group, tone, reason, owner, role), members in grouped.items():
        notes = {e.place.note for e in members}
        rows.append({
            "group": group, "tone": tone, "reason": reason, "owner": owner, "owner_role": role,
            "label": members[0].place.label, "state": members[0].place.state,
            **_summary(members, today),
            "note": notes.pop() if len(notes) == 1 else None,
            "ages": waiting.counts(_waits(column, members, today)),
        })
    rows.sort(key=lambda r: (GROUP_ORDER.index(r["group"]), -r["villages"], r["reason"]))
    return rows


def _owners(entries: list[Entry], today: date) -> list[dict]:
    """The same entries by owner, for the By owner view. Counted from the
    entries, not summed from the rows: a village in two rows of one owner is
    one village here."""
    grouped: dict[tuple, list[Entry]] = defaultdict(list)
    for e in entries:
        grouped[(e.place.owner, e.place.owner_role)].append(e)
    owners = []
    for (owner, role), members in grouped.items():
        by_reason: dict[str, set[int]] = defaultdict(set)
        by_tone: dict[str, set[int]] = defaultdict(set)
        for e in members:
            by_reason[e.place.reason].add(e.village.id)
            by_tone[e.place.tone].add(e.village.id)
        owners.append({
            "owner": owner, "owner_role": role, **_summary(members, today),
            "reasons": sorted(by_reason, key=lambda r: (-len(by_reason[r]), r)),
            "tones": {tone: len(ids) for tone, ids in by_tone.items()},
        })
    owners.sort(key=lambda o: (-o["villages"], o["owner"]))
    return owners


def _groups(entries: list[Entry]) -> list[dict]:
    """A group's villages, counted once each."""
    by_group: dict[str, set[int]] = defaultdict(set)
    for e in entries:
        by_group[e.place.group].add(e.village.id)
    return [{"group": g, "villages": len(by_group[g])} for g in GROUP_ORDER if g in by_group]


def only_missing(column: str, village: F.VillageNow) -> bool:
    """This approval is all that the village still needs (UEP-124)."""
    return {COLUMN_ICT: village.cra, COLUMN_CRA: village.ict}.get(column, False)


def _column(status_: Status, column: Column, counts: dict) -> dict:
    pending = count(column.pending)
    base = counts[column.base_key]
    return {
        "pending": pending,
        "only": sum(only_missing(column.key, e.village) for e in column.entries),
        "base": {"key": column.base_key, "label": BASE_LABELS[column.base_key], **base},
        "share": D.pct(pending["villages"], base["villages"]),
        "groups": _groups(column.entries),
        "rows": _rows(column.key, column.entries, status_.today),
        "owners": _owners(column.entries, status_.today),
        "ages": waiting.bands(_waits(column.key, column.entries, status_.today)),
    }


def payload(db: Session, user, scope_text: str | None) -> dict:
    s = build(db, user, scope_text)
    counts = stage_counts(s.villages, s.own)
    return {
        "as_of": s.today.isoformat(),
        "scope": scope_dict(s.scope),
        "own": s.own,
        # Who holds it and Against national may group by these.
        "groupings": groupings.offered(user),
        "chain": _chain(s),
        "columns": {key: _column(s, col, counts) for key, col in s.columns.items()},
    }


# ----- Drill ----------------------------------------------------------------


def _progress_state(village: F.VillageNow) -> str:
    if village.fully:
        return "Approved by both"
    if village.ict or village.cra:
        return "ICT approved" if village.ict else "CRA approved"
    if village.site.dt_done:
        return "Drive-tested"
    return "On air" if village.site.on_air else "Not on air"


def _state_text(place: Place) -> str:
    return " · ".join(filter(None, (place.reason, *place.also, place.note)))


def _selected(s: Status, column: str, reason: str | None, owner: str | None) -> list[tuple]:
    """``(village, state text, since)`` for the figure that was clicked, one
    entry per village."""
    if column in STAGES:
        return [(v, _progress_state(v), None) for v in s.stages[column]]
    return [
        (e.village, _state_text(e.place), e.place.since)
        for e in s.columns[column].entries
        if (reason is None or e.place.reason == reason) and (owner is None or e.place.owner == owner)
    ]


def village_names(db: Session, ids: list[int]) -> dict[int, tuple]:
    out: dict[int, tuple] = {}
    for start in range(0, len(ids), 1000):
        chunk = ids[start:start + 1000]
        out.update({
            vid: (code, name) for vid, code, name in db.execute(
                select(Village.id, Village.village_code, Village.village_name).where(Village.id.in_(chunk))
            )
        })
    return out


GROUP_LENSES = (*kpi.LENSES, kpi.LENS_PROVINCE)


def drill(db: Session, user, scope_text: str | None, column: str, reason: str | None,
          owner: str | None, unit: str = "villages", limit: int | None = None,
          group_by: str | None = None, group_key: str | None = None) -> dict:
    """The villages (or sites) behind one number. ``total`` is the number
    clicked; the Excel file is this same list without ``limit``.

    ``group_by`` (a lens) adds ``groups``: who holds these villages under that
    lens, most first, each group adding up to ``villages``. ``group_key`` keeps
    only that group's villages (the number clicked on a group's row)."""
    if column not in (*COLUMNS, *STAGES):
        raise HTTPException(422, f"column must be one of {', '.join((*COLUMNS, *STAGES))}")
    if unit not in DRILL_UNITS:
        raise HTTPException(422, f"unit must be one of {', '.join(DRILL_UNITS)}")
    if group_by is not None and group_by not in GROUP_LENSES:
        raise HTTPException(422, f"group_by must be one of {', '.join(GROUP_LENSES)}")
    s = build(db, user, scope_text)
    picked = _selected(s, column, reason, owner)
    groups = None
    if group_by is not None:
        who = Ownership.load(db)

        def holder(v: F.VillageNow) -> str:
            return who.owner(group_by, v.site.province_fa, v.site.contractor, None)

        groups = _holders([v for v, _, _ in picked], holder)
        if group_key is not None:
            picked = [p for p in picked if holder(p[0]).casefold() == group_key.casefold()]
    villages = count([v for v, _, _ in picked])
    items = _site_items(s, picked) if unit == "sites" else _village_items(db, s, picked, limit)
    if unit == "sites":
        total = villages["sites"]
        items = items if limit is None else items[:limit]
    else:
        total = villages["villages"]
    result = {"unit": unit, "total": total, **villages, "items": items}
    if groups is not None:
        result["groups"] = groups
    return result


def _holders(villages: list[F.VillageNow], holder) -> list[dict]:
    """``[{name, villages, sites}]`` by holder, most villages first."""
    by_name: dict[str, list[F.VillageNow]] = defaultdict(list)
    for v in villages:
        by_name[holder(v)].append(v)
    rows = [{"name": name, **count(members)} for name, members in by_name.items()]
    return sorted(rows, key=lambda r: (-r["villages"], r["name"].casefold()))


def _where(s: Status, village: F.VillageNow) -> dict:
    site = s.rows[village.site.id].site
    return {
        "site_id": site.site_code if site else None,
        "province": village.site.province_fa,
        "contractor": village.site.contractor,
    }


def _village_items(db, s: Status, picked: list[tuple], limit: int | None) -> list[dict]:
    ordered = sorted(picked, key=lambda p: (str(_where(s, p[0])["site_id"]), p[0].id, p[1]))
    if limit is not None:
        ordered = ordered[:limit]
    names = village_names(db, [v.id for v, _, _ in ordered])
    return [
        {**_where(s, v), "village_id": names.get(v.id, (None, None))[0],
         "village_name": names.get(v.id, (None, None))[1], "state": state, "days": age_days(since, s.today)}
        for v, state, since in ordered
    ]


def _site_items(s: Status, picked: list[tuple]) -> list[dict]:
    by_site: dict[int, dict] = {}
    for v, state, since in picked:
        item = by_site.setdefault(v.site.id, {**_where(s, v), "villages": 0, "states": [], "days": None})
        item["villages"] += 1
        if state not in item["states"]:
            item["states"].append(state)
        age = age_days(since, s.today)
        if age is not None:
            item["days"] = max(item["days"] or 0, age)
    items = [{**i, "state": " · ".join(i.pop("states"))} for i in by_site.values()]
    return sorted(items, key=lambda i: str(i["site_id"]))
