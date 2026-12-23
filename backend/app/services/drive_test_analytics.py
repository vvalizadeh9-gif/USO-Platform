"""Drive Test Project analytics.

Computes the KPIs and chart datasets for the Drive Test dashboard. All
queries are province-scoped through ``apply_work_item_scope`` so the same
row-level security used everywhere else applies here too (no duplication).

Definitions (agreed with the business):
* On-air     : work item whose ``last_stage`` is temporary or permanent launch.
* DT Done    : on-air work item with ``dt_status == 'Done'``.
* Problematic: on-air work item with ``dt_status == 'Problematic'`` (CPM-
               imported) OR whose in-app Health Check workflow has flagged it
               Problematic (``current_stage == 'Problematic'``). A site can
               become problematic entirely inside the app, before the next
               CPM import ever sees it — this KPI must reflect that.
* Ongoing    : on-air work item with ``dt_status == 'Ongoing'`` — a drive
               test actually under way — and not Problematic by either
               signal. A blank DT status is *not* ongoing; it is Not started.
* Not started: on-air, and none of the three above — in practice a blank DT
               status, a site nobody has begun a drive test on.
* Remaining  : on-air minus DT done  ( == ongoing + problematic + not
               started, which is what the cards under it now add up to ).
* PIP        : the approved current-version monthly plans for a Shamsi month.
* Assigned   : work items handed to a contractor during that month.
* Actual     : DT-done work dated into that month by the rule the dashboard
               has always used, which this module does not change.

Contractor attribution prefers the live in-app assignment over the
CPM-seeded drive-test subcontractor: a site reassigned inside the app after
the last CPM import must show under its *current* contractor, not a stale
Excel value — see ``_effective_contractor_id``.
Counts are of unique work items (Site + Site Type), never de-duplicated
across site types.
"""
from __future__ import annotations

from collections import Counter, defaultdict
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import jalali
from app.core.deps import CONTRACTOR
from app.models.monthly_plan import STREAM_DT, ContractorMonthlyPlan
from app.models.reference import Contractor, Province
from app.models.workitem import WorkItem
from app.services import cpm_columns as C
from app.services import dt_universe
from app.services.monthly_plan import approved_pip_in_force, is_dt_contractor
from app.services.workflow import (
    STAGE_ASSIGNED,
    STAGE_DT_SUBMITTED,
    STAGE_HC_IN_PROGRESS,
    STAGE_HC_REVIEW,
    STAGE_HEALTH_PROBLEM,
    STAGE_NEW,
    STAGE_READY,
    STAGE_RETURNED,
    latest_problem_category_name,
)

#: The stages an *ongoing* site can be sitting in, in workflow order.
#:
#: Ongoing excludes Problematic by definition, and a site whose drive test is
#: approved is DT-Done rather than ongoing, so neither of those stages appears
#: here. Every other stage a work item can hold does, which is what makes the
#: stage tab a partition rather than a selection: read in order it says how far
#: each ongoing site has got — never health-checked, out with a checker,
#: waiting on a reviewer's decision, ready but unassigned, with a contractor,
#: handed back, or waiting on approval.
ONGOING_STAGE_ORDER = (
    STAGE_NEW,
    STAGE_HC_IN_PROGRESS,
    STAGE_HC_REVIEW,
    STAGE_READY,
    STAGE_ASSIGNED,
    STAGE_RETURNED,
    STAGE_DT_SUBMITTED,
)

#: Catch-all bucket for an ongoing site whose stage is not in the list above.
#:
#: Nothing should land here, and it exists precisely because "should" is not a
#: guarantee: a stage added to the workflow without being added to the tuple
#: above, or a row written by an older build, would otherwise be dropped
#: silently and the buckets would quietly stop summing to the total. Better a
#: visible bucket nobody can explain than a total that is wrong by a number
#: nobody can see. It is emitted only when it is non-zero.
STAGE_OTHER = "Other"

#: The label a contractor account sees in place of every other company's name.
#: See :meth:`DriveTestAnalytics._label_own_or_all`.
OTHER_CONTRACTORS = "Other contractors"

#: Stands in for a name that cannot be resolved — a work item whose site
#: carries no province, or a contractor row whose company has since been
#: deleted. An em dash rather than "Unknown" or "None" because it reads as an
#: absent value in both the Farsi and English column layouts on this page, and
#: matches what the existing province table already renders.
NO_LABEL = "\u2014"

#: The label the contractor scorecard gives on-air sites no company holds.
UNATTRIBUTED = "Unattributed"

#: Age bands for ongoing sites, as ``(upper bound in days, label)`` read in
#: order, with the final ``None`` bound catching everything above the last.
#:
#: The clock is the day the site was assigned to a contractor — the day
#: somebody took the drive test on. That is the date the programme is actually
#: chasing: an on-air site nobody has been given yet is a queue item, not late
#: work, and aging it from launch would file a brand-new assignment on a
#: two-year-old site under "over a year" and make the contractor look idle for
#: a period they did not own it.
#:
#: The bounds are weekly for the first three weeks and then monthly, because
#: that is the cadence the work runs at: a drive test is a matter of days, so
#: a site in its second week is a normal one and a site past a month is a
#: question. An ongoing site with no assignment has no clock and is counted
#: apart — see :meth:`DriveTestAnalytics.breakdowns`.
#:
#: The tail is two bands rather than one. A single "more than a month"
#: bucket was the coarsest thing on the page and it hid the only distinction
#: that matters at that end: a site that slipped by a fortnight and a site
#: nobody has touched since last quarter arrived in the same bar, so the bar
#: could not be acted on. Splitting at 60 days separates "late" from
#: "abandoned", which are two different conversations with two different
#: people.
AGE_BANDS: tuple[tuple[int | None, str], ...] = (
    (7, "Up to 1 week"),
    (14, "1–2 weeks"),
    (21, "2–3 weeks"),
    (30, "3 weeks – 1 month"),
    (60, "1–2 months"),
    (None, "More than 2 months"),
)

#: A stable key per age band, in the same order as :data:`AGE_BANDS`.
#:
#: The labels above are display text \u2014 they carry an en dash, they are
#: wordings somebody may improve, and they are the wrong thing to put in a URL
#: or compare a query parameter against. These keys are what a drill-through
#: link travels with, so re-wording a band cannot silently break every saved
#: link to it. Positional rather than a dict literal so that a band added to
#: AGE_BANDS without a key here fails loudly at import.
AGE_BAND_KEYS: tuple[str, ...] = ("lte_1w", "w1_2", "w2_3", "w3_1m", "m1_2", "gt_2m")

assert len(AGE_BAND_KEYS) == len(AGE_BANDS), "every age band needs a key"

#: label -> key and key -> label, derived so the two can never disagree.
AGE_BAND_KEY_BY_LABEL: dict[str, str] = {
    label: key for (_, label), key in zip(AGE_BANDS, AGE_BAND_KEYS, strict=True)
}
AGE_BAND_LABEL_BY_KEY: dict[str, str] = {
    key: label for label, key in AGE_BAND_KEY_BY_LABEL.items()
}

#: How long a contractor took from assignment to drive test (UEP-38): upper
#: bound in days, key, label. Separate from :data:`AGE_BANDS`, which age work
#: still open.
DURATION_BANDS: tuple[tuple[int | None, str, str], ...] = (
    (7, "d_1w", "1W"),
    (14, "d_2w", "2W"),
    (21, "d_3w", "3W"),
    (30, "d_1m", "1M"),
    (60, "d_2m", "2M"),
    (90, "d_3m", "3M"),
    (None, "d_gt3m", "> 3M"),
)

#: The key for an ongoing site with no live assignment, so no clock has
#: started on it. Not a band \u2014 see :func:`age_band` \u2014 but the breakdown
#: reports those sites beside the bands, so a drill-through needs a way to
#: name them.
NO_ASSIGNMENT_DATE = "no_assignment_date"

#: The key for a problematic site whose spell carries no date, so no clock
#: has started on it. The counterpart of :data:`NO_ASSIGNMENT_DATE` on the
#: other breakdown, and it exists for the same reason: the breakdown reports
#: those sites beside the bands, and a reader needs to be able to open them.
NO_PROBLEM_DATE = "no_problem_date"

#: Band keys that no longer exist, mapped to the bands that replaced them.
#:
#: A drill-through URL is something people paste into a message and open
#: again next week, so re-cutting the bands must not turn yesterday's link
#: into an error page. ``gt_1m`` was everything past a month, which is now
#: two bands, so it resolves to both rather than to whichever one happens to
#: be nearer: the union is what that link actually meant, and answering with
#: half of it would be a quietly wrong list rather than a loud failure.
LEGACY_AGE_BANDS: dict[str, tuple[str, ...]] = {
    "gt_1m": ("m1_2", "gt_2m"),
}


def resolve_age_band(key: str) -> tuple[str, ...]:
    """The concrete band keys a requested key stands for.

    One key for a live band, several for a retired one, and an empty tuple
    for a key that names nothing -- which is the caller's cue to reject it.
    """
    if key in AGE_BAND_LABEL_BY_KEY or key in (NO_ASSIGNMENT_DATE, NO_PROBLEM_DATE):
        return (key,)
    return LEGACY_AGE_BANDS.get(key, ())


# ---------- the predicates, shared ----------
#
# These say what the dashboard *means* by on-air, problematic, ongoing, whose
# a site is, why it is problematic, how old it is and which month its drive
# test lands in. They are module level rather than private methods for one
# reason: the drill-through site list must count exactly what the dashboard
# counted, and the only way to guarantee that is for both to call the same
# function. Their behaviour is unchanged from when they were methods on
# :class:`DriveTestAnalytics`, which still exposes them under their original
# names.


def own_contractor_id(user) -> int | None:
    """The contractor this caller *is*, or None for a staff account.

    The one place the drive-test figures ask "who is asking". Everything that
    could name a contractor goes through it — the dashboard's plan section,
    the scorecard and now the site list — so the rule that a contractor sees
    only their own work has a single point of enforcement rather than one per
    figure.
    """
    role = getattr(user, "role", None)
    if getattr(role, "name", None) != CONTRACTOR:
        return None
    return getattr(user, "contractor_id", None)


def is_onair(wi: WorkItem) -> bool:
    """The last completed stage is a temporary or permanent launch."""
    return C.normalize_stage(wi.last_stage) in C.ONAIR_STAGES


def dt_status(wi: WorkItem) -> str | None:
    """The site's drive-test status, canonicalised.

    Every figure on this dashboard reads the column through here rather than
    comparing it to a literal. The import normalises what it writes
    (``cpm_import``), but seeded and hand-edited rows do not go through it,
    and ``"done"`` counted as not-done is the kind of wrong a dashboard never
    announces.
    """
    return C.normalize_dt_status(wi.dt_status)


def is_dt_done(wi: WorkItem) -> bool:
    """The drive test is finished: DT status Done."""
    return dt_status(wi) == C.DT_STATUS_DONE


def is_problematic(wi: WorkItem) -> bool:
    """CPM-imported Problematic status OR an in-app HC Problematic flag."""
    return (
        dt_status(wi) == C.DT_STATUS_PROBLEMATIC
        or wi.current_stage == STAGE_HEALTH_PROBLEM
    )


def is_ongoing(wi: WorkItem) -> bool:
    """The drive test is under way: DT status Ongoing.

    Read together with :func:`is_onair`, which every caller applies first.

    This used to be "not Done and not Problematic", which is a different
    claim: it swept in every on-air site whose DT status was *blank*, and a
    blank column is a drive test nobody has started, not one in flight.
    ``Ongoing`` arrives from CPM column AW and, since UEP-24 F7, from an
    in-app DT assignment -- so the negation counted the whole untouched backlog as
    work in progress, on the KPI card, in the contractor scorecard and in
    every ongoing breakdown under it.

    Problematic still wins where both are true: a site flagged Problematic by
    the in-app health check carries a stale ``Ongoing`` in a column the next
    import will overwrite, and the two cards stay mutually exclusive so the
    states remain a partition of on-air.
    """
    return dt_status(wi) == C.DT_STATUS_ONGOING and not is_problematic(wi)


def is_not_started(wi: WorkItem) -> bool:
    """On-air, and no drive test has begun: Done, Ongoing and Problematic all
    false -- in practice a blank DT status.

    The fourth state, and the one the dashboard never had. It is what the
    old ``is_ongoing`` was quietly adding to Ongoing; naming it keeps the
    four states a partition of on-air, so Remaining still equals the cards
    under it.
    """
    return not (is_dt_done(wi) or is_ongoing(wi) or is_problematic(wi))


def effective_contractor_id(wi: WorkItem) -> int | None:
    """Prefer the live in-app assignment's contractor over the CPM-seeded
    drive-test subcontractor, which goes stale the moment a site is
    reassigned inside the app after the last CPM import."""
    active = next((a for a in wi.assignments if a.is_active), None)
    if active is not None:
        return active.contractor_id
    return wi.dt_sc_contractor_id


#: The problem category of a problematic site nobody named (UEP-64).
UNCATEGORIZED = "Uncategorized"


def effective_problem_category(wi: WorkItem) -> str:
    """Prefer the Admin/PM/Coordinator-selected category over CPM free
    text — the dropdown value is validated and app-controlled; the CPM
    column is whatever the field team typed into Excel."""
    return (
        latest_problem_category_name(wi)
        or wi.dt_problem_category
        or UNCATEGORIZED
    )


def assignment_date(wi: WorkItem) -> date | None:
    """The day this site's live assignment was made, or ``None``.

    The clock the ongoing aging bands run on. Only the *active* assignment
    counts: a site handed from one contractor to another starts a new clock,
    because the question the bands answer is how long the company that holds
    it now has held it.

    ``None`` where there is no in-app assignment at all. A CPM-seeded
    ``dt_sc_contractor_id`` is a name with no date behind it, so it cannot
    start a clock; those sites are counted apart rather than aged from some
    other date that happens to be present.
    """
    active = next((a for a in wi.assignments if a.is_active), None)
    if active is None or active.assigned_at is None:
        return None
    return active.assigned_at.date()


def age_band(started: date | None, today: date) -> str | None:
    """Which age band a site falls in, or ``None`` with no start date.

    ``None`` rather than a "0 days" bucket: a site nobody has been assigned
    has no clock running on it, not a clock reading zero, and quietly filing
    it under the newest band would make the backlog look fresher than it is
    and would credit a contractor with a site they were never given.
    """
    if started is None:
        return None
    days = (today - started).days
    for bound, label in AGE_BANDS:
        if bound is None or days <= bound:
            return label
    return AGE_BANDS[-1][1]


def duration_band(wi: WorkItem) -> str | None:
    """The band from assignment to DT date, or None when either is missing."""
    started = assignment_date(wi)
    if started is None or wi.dt_date_gregorian is None:
        return None
    days = (wi.dt_date_gregorian - started).days
    return next(key for bound, key, _ in DURATION_BANDS if bound is None or days <= bound)


def assignment_month(wi: WorkItem) -> tuple[int, int] | None:
    """Which Shamsi (year, month) the live assignment was made in."""
    assigned = assignment_date(wi)
    return None if assigned is None else jalali.to_shamsi(assigned)


def problem_events(wi: WorkItem) -> list[tuple[date, int, bool]]:
    """This site's dated Problematic-state changes, oldest first.

    Each entry is ``(date, tie-break, is_problematic_after)``. The
    tie-break orders events that share a date in the order the workflow
    would apply them: a legacy health check first, the HC workflow's
    verdict over it, and an approved drive test last, because approval is
    terminal.

    The three sources mirror :func:`app.services.workflow.derive_stage`
    exactly, so a replay ends in the state that function would report:

    * ``hc_tasks`` -- a Not-Ready result only reads as Problematic once a
      Coordinator or PM has validated it, so ``reviewed_at`` (not
      ``completed_at``) is when the state actually changed.
    * ``health_checks`` -- the superseded single-flag table, still
      replayed so pre-migration history is not silently dropped.
    * an approved drive test, which writes ``dt_status = 'Done'`` and ends
      any Problematic state. Dated by ``dt_date_gregorian``, the same
      column every other DT date in this module is read from.
    """
    events: list[tuple[date, int, bool]] = []
    for hc in wi.health_checks:
        if hc.checked_at is not None:
            events.append((hc.checked_at.date(), 0, hc.status == "Problematic"))
    for task in wi.hc_tasks:
        if task.completed_at is not None and task.reviewed_at is not None:
            events.append(
                (task.reviewed_at.date(), 1, task.overall_result == "NotReady")
            )
    if is_dt_done(wi) and wi.dt_date_gregorian is not None:
        events.append((wi.dt_date_gregorian, 2, False))
    events.sort(key=lambda e: (e[0], e[1]))
    return events


def problematic_since(wi: WorkItem) -> date | None:
    """The day this site last *became* Problematic, or ``None``.

    Replayed from the dated transitions above, so the clock measures the
    spell the site is in now rather than the first one it was ever in. A site
    flagged in spring, fixed, and flagged again a fortnight ago has been a
    problem for a fortnight; ageing it from the spring flag would put a team
    on the hook for something they already solved, and it is the sort of
    figure that gets quoted in a meeting before anybody checks it.

    ``None`` where nothing dated put the site in the state it is in. A
    Problematic status that arrived in a CPM workbook is a bare column --
    the import overwrites ``dt_status`` and records no date -- so there is no
    honest clock to start. Those sites are counted apart rather than aged
    from whatever other date happens to be on the row, which is exactly the
    rule :func:`age_band` applies to an ongoing site nobody has been given.
    """
    since: date | None = None
    problematic = False
    for event_date, _, now_problematic in problem_events(wi):
        if now_problematic == problematic:
            continue
        problematic = now_problematic
        # Cleared on the way out, so a later flag starts its own clock and a
        # site that is not problematic now carries no start date at all.
        since = event_date if now_problematic else None
    return since if problematic else None


def dated_into(wi: WorkItem, year: int, month: int) -> bool:
    """Whether this work item's drive test falls in a given Shamsi month.

    This is the platform's one rule for dating a drive test into a month,
    and it is unchanged: the DT date column converted to Shamsi, compared on
    year and month, with an item that carries no DT date counting into no
    month at all.
    """
    if not wi.dt_date_gregorian:
        return False
    y, m = jalali.to_shamsi(wi.dt_date_gregorian)
    return y == year and m == month


#: The first Shamsi month the flow chart reports a month of its own for.
#: Everything dated before this is folded into the opening balance instead.
FLOW_START_PERIOD = (1404, 1)


def onair_date(wi: WorkItem) -> date | None:
    """The day this work item went on-air, if placeable.

    ``launch_date_gregorian`` (CPM column "تاریخ راه اندازی (میلادی)") is
    tried first: it comes from a real date cell, so it is either a well-formed
    date or blank -- never a typo. ``launch_date_shamsi`` is the fallback, for
    rows the CPM file only carries a hand-typed Shamsi date for; that text is
    not always present or well-formed, so a blank or unparseable value is
    skipped rather than raising.
    """
    if wi.launch_date_gregorian is not None:
        return wi.launch_date_gregorian
    if wi.launch_date_shamsi:
        try:
            return jalali.parse_shamsi(wi.launch_date_shamsi)
        except ValueError:
            return None
    return None


def onair_month(wi: WorkItem) -> tuple[int, int] | None:
    """Which Shamsi (year, month) this work item went on-air in, if placeable.

    The month of :func:`onair_date`.
    """
    day = onair_date(wi)
    return None if day is None else jalali.to_shamsi(day)


def dt_done_month(wi: WorkItem) -> tuple[int, int] | None:
    """Which Shamsi (year, month) this work item's drive test was done in.

    Same underlying date :func:`dated_into` compares against
    (``dt_date_gregorian``), just returned as a period instead of tested
    against one. A work item with no DT date is not placeable.
    """
    if not wi.dt_date_gregorian:
        return None
    return jalali.to_shamsi(wi.dt_date_gregorian)


def holdings(wi: WorkItem) -> list[tuple[int, date, date | None]]:
    """When each contractor held this work item, as ``(id, from, until)``.

    A contractor holds a site from the moment it is assigned to them until
    one of two things happens: the drive test is done, or the site is
    assigned to somebody else. Reassignment is what ends the first
    company's holding, which is why this is derived from the assignment
    list in order rather than from ``is_active`` -- the flag says which
    assignment is live *now*, and the scorecard and the dashboard's basket
    (``dt_basket``) are asked about فروردین.

    ``until`` is None for a holding that has not ended. Dates, not
    datetimes: every boundary asked about is a Shamsi month, and the
    drive-test date the platform dates work by is itself a date.
    """
    ordered = sorted(
        (a for a in wi.assignments if a.assigned_at is not None),
        key=lambda a: a.assigned_at,
    )
    done_on = wi.dt_date_gregorian if is_dt_done(wi) else None

    spans: list[tuple[int, date, date | None]] = []
    for i, a in enumerate(ordered):
        start = a.assigned_at.date()
        # Whichever comes first: the next company taking it, or the drive
        # test being finished. A site finished before it was handed on is
        # not still in the first company's hands.
        end = ordered[i + 1].assigned_at.date() if i + 1 < len(ordered) else None
        if done_on is not None and (end is None or done_on < end):
            end = done_on if done_on >= start else start
        spans.append((a.contractor_id, start, end))
    return spans


def _held_at(wi: WorkItem, contractor_id: int, day: date) -> bool:
    """Whether the contractor held the site when ``day`` began. A site with no
    assignment since has not changed hands: CPM's contractor has no date."""
    dated = sorted(
        (a for a in wi.assignments if a.assigned_at is not None), key=lambda a: a.assigned_at
    )
    before = [a for a in dated if a.assigned_at.date() < day]
    if len(before) == len(dated):
        return effective_contractor_id(wi) == contractor_id
    return bool(before) and before[-1].contractor_id == contractor_id


def _ledger_moves(wi: WorkItem, contractor_id: int | None, start: date) -> list[str]:
    """The rows of :meth:`DriveTestAnalytics.assignment_ledger` one site is in."""
    done = is_dt_done(wi)
    done_on = wi.dt_date_gregorian
    if contractor_id is None or (done and (done_on is None or done_on < start)):
        return []
    opening = _held_at(wi, contractor_id, start)
    mine = effective_contractor_id(wi) == contractor_id
    given = any(
        a.contractor_id == contractor_id and a.assigned_at and a.assigned_at.date() >= start
        for a in wi.assignments
    )
    if not (opening or mine or given):
        return []
    moves = ["opening"] if opening else ["new"]
    if not mine:
        return [*moves, "moved"]
    return [*moves, "done" if done else "closing"]


class DriveTestAnalytics:
    """Encapsulates all Drive Test dashboard computations for one user."""

    def __init__(self, db: Session, user, province_id: int | None = None) -> None:
        self._db = db
        self._user = user
        self._province_id = province_id
        self._work_items: list[WorkItem] | None = None
        self._onair: list[WorkItem] | None = None

    # ---------- data loading ----------
    def _load(self) -> list[WorkItem]:
        """Load the user's visible work items once and cache them.

        Each work item carries ``site`` (needed by
        ``chart_progress_by_province``), ``assignments`` (needed for live
        contractor attribution), and the HC workflow relations (needed to
        detect in-app Problematic status and its category) — read as plain
        columns by ``dt_universe``, in a handful of queries.

        A ``province_id`` narrows the result *after* ``apply_work_item_scope``
        has run, and is applied as an additional ``WHERE`` on the same
        statement. Order is the whole point: the province filter can only ever
        remove rows the scope already allowed, so a caller cannot reach a
        province they were not granted by asking for it by id. The filter is a
        view control, never an access one.
        """
        if self._work_items is None:
            # Plain columns, not ORM objects: see ``dt_universe`` for why.
            self._work_items = dt_universe.load(
                self._db, self._user, self._province_id
            )
        return self._work_items

    # ---------- KPI helpers ----------
    #
    # These are the module-level predicates, bound here under their original
    # names. They moved out of the class unchanged so the drill-through site
    # list can ask the same questions through the same code
    # (``services/dt_site_list.py``) rather than through a second copy of
    # them: a list whose definition of "problematic" has drifted from the
    # dashboard's is worse than no list, because it looks right.
    _is_onair = staticmethod(is_onair)
    _is_problematic = staticmethod(is_problematic)
    _is_ongoing = staticmethod(is_ongoing)
    _is_not_started = staticmethod(is_not_started)
    _effective_contractor_id = staticmethod(effective_contractor_id)
    _effective_problem_category = staticmethod(effective_problem_category)
    _assignment_date = staticmethod(assignment_date)

    def _onair_items(self) -> list[WorkItem]:
        # Asked for by nearly every figure on the page; filtered once.
        if self._onair is None:
            self._onair = [w for w in self._load() if is_onair(w)]
        return self._onair

    def onair_items(self) -> list[WorkItem]:
        """The scoped on-air work items, for a caller outside this class.

        The drill-through site list builds from exactly this set rather than
        from a query of its own: same ``apply_work_item_scope``, same province
        narrowing, same on-air predicate. Anything it does afterwards can only
        remove rows, never reach one the dashboard did not count.
        """
        return self._onair_items()

    def compute_kpis(self) -> dict:
        """Return the KPI counts for the user's scope.

        Four states, one visit each, and they partition on-air: Done,
        Ongoing, Problematic and Not started. Remaining stays what it has
        always been -- on-air minus done -- and is now the sum of the other
        three rather than of two of them.
        """
        onair = self._onair_items()
        done = [w for w in onair if is_dt_done(w)]
        problematic = [w for w in onair if self._is_problematic(w)]
        ongoing = [w for w in onair if self._is_ongoing(w)]
        not_started = [w for w in onair if self._is_not_started(w)]
        total_onair = len(onair)
        total_done = len(done)
        return {
            "total_onair": total_onair,
            "total_dt_done": total_done,
            "total_remaining": total_onair - total_done,
            "total_ongoing": len(ongoing),
            "total_problematic": len(problematic),
            "total_not_started": len(not_started),
            "current_month_dt_done": self._current_month_done_count(done),
        }

    _dated_into = staticmethod(dated_into)

    def _current_month_done_count(self, done_items: list) -> int:
        """Count DT-done work items whose DT date falls in the current Shamsi month."""
        cur_year, cur_month = jalali.current_shamsi_period()
        return sum(1 for w in done_items if self._dated_into(w, cur_year, cur_month))

    # ---------- monthly movement (see services/snapshots.py) ----------
    #
    # The KPIs above are balances: where the project stands. These are flows:
    # what moved during a given month. Both are asked of the same loaded set
    # through the same rules -- ``_dated_into`` decides which month a drive
    # test lands in here exactly as it does for ``current_month_dt_done``, so
    # the movement figures and the dashboard can never disagree about it.

    def month_dt_completed(self, year: int, month: int) -> int:
        """Drive tests completed in a Shamsi month, by the existing date rule."""
        return sum(
            1
            for w in self._onair_items()
            if is_dt_done(w) and self._dated_into(w, year, month)
        )

    def month_dt_completed_by_contractor(
        self, year: int, month: int
    ) -> dict[int | None, int]:
        """The same count, split by the contractor it is attributable to.

        Keyed by contractor id, with ``None`` for work no contractor can be
        attributed to. That key is kept rather than dropped -- unlike
        :meth:`chart_dt_done_by_contractor`, which drops it because an
        unassigned site is not a workload data point -- so that the values sum
        to :meth:`month_dt_completed`. A ledger whose parts do not add up to
        its total cannot be checked against anything.
        """
        counts: dict[int | None, int] = defaultdict(int)
        for w in self._onair_items():
            if is_dt_done(w) and self._dated_into(w, year, month):
                counts[self._effective_contractor_id(w)] += 1
        return dict(counts)

    def month_problematic_transitions(self, year: int, month: int) -> tuple[int, int]:
        """``(flagged, resolved)`` for a Shamsi month, from dated evidence.

        Counts the times a site crossed into or out of Problematic during the
        month, by replaying the dated events the platform records against it.
        A site flagged, fixed and flagged again inside one month counts twice
        on each side, which is the point: net movement is what hides that.

        Only transitions the platform *dates* are visible here. A site whose
        Problematic status arrives in a CPM workbook carries no transition
        date -- the import overwrites ``dt_status`` and there is nothing to
        say when the change happened -- so that movement is not counted here.
        The caller reconciles it against the balances; see
        :func:`app.services.snapshots.reconcile`.
        """
        flagged = 0
        resolved = 0
        for wi in self._onair_items():
            problematic = False
            for event_date, _, now_problematic in self._problem_events(wi):
                if now_problematic == problematic:
                    continue
                problematic = now_problematic
                if jalali.to_shamsi(event_date) == (year, month):
                    if now_problematic:
                        flagged += 1
                    else:
                        resolved += 1
        return flagged, resolved

    _problem_events = staticmethod(problem_events)

    _onair_month = staticmethod(onair_month)
    _dt_done_month = staticmethod(dt_done_month)

    def monthly_flow(self, *, assigned: bool = False) -> dict:
        """On-air and DT-done counts by Shamsi month, from Farvardin 1404 to
        the current month, plus a pre-1404 opening balance and a not-placed
        bucket for whatever carries no usable date.

        Feeds the flow chart on ``GET /drive-test/flow``. Built from exactly
        the same scoped on-air set and the same ``is_dt_done``/date rules as
        :meth:`compute_kpis`, so ``opening + months + not_placed`` always
        reconciles to ``total_onair`` and ``total_dt_done`` for the same
        caller -- that reconciliation is asserted in
        ``tests/test_dt_flow.py``.

        With ``assigned`` (a contractor's chart, UEP-38) the set is every
        work item in scope, placed by its assignment month, so the buckets
        reconcile to :meth:`assigned_figures`.

        A work item's on-air month and its DT-done month are placed
        independently: a site on air for months before its drive test lands
        can have one in an early month and the other much later, or one
        placed and the other not.
        """
        current_period = jalali.current_shamsi_period()

        periods: list[tuple[int, int]] = []
        year, month = FLOW_START_PERIOD
        while (year, month) <= current_period:
            periods.append((year, month))
            year, month = jalali.next_period(year, month)

        onair_by_period: dict[tuple[int, int], int] = defaultdict(int)
        done_by_period: dict[tuple[int, int], int] = defaultdict(int)
        opening_onair = 0
        opening_done = 0
        not_placed_onair = 0
        not_placed_done = 0

        def _place(period: tuple[int, int] | None) -> str:
            """``"opening"``, ``"not_placed"``, or the period itself."""
            if period is None or period > current_period:
                return "not_placed"
            if period < FLOW_START_PERIOD:
                return "opening"
            return "period"

        items = self._load() if assigned else self._onair_items()
        month_of = assignment_month if assigned else self._onair_month
        for wi in items:
            period = month_of(wi)
            bucket = _place(period)
            if bucket == "opening":
                opening_onair += 1
            elif bucket == "not_placed":
                not_placed_onair += 1
            else:
                onair_by_period[period] += 1

            if is_dt_done(wi):
                period = self._dt_done_month(wi)
                bucket = _place(period)
                if bucket == "opening":
                    opening_done += 1
                elif bucket == "not_placed":
                    not_placed_done += 1
                else:
                    done_by_period[period] += 1

        months = [
            {
                "year": y,
                "month": m,
                "on_aired": onair_by_period[(y, m)],
                "dt_done": done_by_period[(y, m)],
                "is_open": (y, m) == current_period,
            }
            for (y, m) in periods
        ]

        return {
            "opening": {"on_air": opening_onair, "dt_done": opening_done},
            "months": months,
            "not_placed": {"on_air": not_placed_onair, "dt_done": not_placed_done},
        }

    # ---------- a contractor's dashboard (UEP-38) ----------
    def assigned_items(self) -> list[WorkItem]:
        """A contractor's Assigned: every work item in their scope."""
        return self._load()

    def assigned_figures(self) -> dict:
        """Total assigned, DT done, pending, and the two breakdowns."""
        items = self._load()
        done = [w for w in items if is_dt_done(w)]

        by_province: dict[int | None, list[WorkItem]] = defaultdict(list)
        for w in items:
            by_province[w.site.province_id if w.site else None].append(w)
        names = self._province_names(list(by_province))
        provinces = [
            {
                "province_id": pid,
                "name": names.get(pid, NO_LABEL),
                "assigned": len(held),
                "dt_done": sum(1 for w in held if is_dt_done(w)),
                "pending": sum(1 for w in held if not is_dt_done(w)),
            }
            for pid, held in by_province.items()
        ]
        provinces.sort(key=lambda r: (-r["assigned"], r["name"]))

        bands = Counter(duration_band(w) for w in done)
        undated = sum(1 for w in done if assignment_date(w) is None)
        return {
            "total_assigned": len(items),
            "total_dt_done": len(done),
            "total_pending": len(items) - len(done),
            "by_province": provinces,
            "by_duration": [
                {"key": key, "name": label, "value": bands[key]}
                for _, key, label in DURATION_BANDS
            ],
            "no_assignment_date": undated,
            "no_dt_date": bands[None] - undated,
        }

    # ---------- charts ----------
    def chart_ongoing_by_contractor(self) -> list[dict]:
        """Ongoing sites grouped by their *current* contractor.

        Uses live assignment attribution (see ``_effective_contractor_id``),
        not the CPM-seeded snapshot — otherwise a site reassigned in-app
        after the last import still shows under its old contractor. Sites
        with no contractor at all (never assigned, no CPM subcontractor) are
        dropped rather than surfaced as an "Unassigned" bucket: an unassigned
        site isn't a contractor workload data point, it's a Ready-for-
        Assignment item and belongs in that queue, not this chart.
        """
        counts: dict[int, int] = defaultdict(int)
        for w in self._onair_items():
            if self._is_ongoing(w):
                cid = self._effective_contractor_id(w)
                if cid is not None:
                    counts[cid] += 1
        return self._label_own_or_all(counts)

    def chart_problematic_by_category(self) -> list[dict]:
        counts: dict[str, int] = defaultdict(int)
        for w in self._onair_items():
            if self._is_problematic(w):
                counts[self._effective_problem_category(w)] += 1
        return [{"name": k, "value": v} for k, v in _sorted_desc(counts)]

    def chart_dt_done_by_contractor(self) -> list[dict]:
        counts: dict[int, int] = defaultdict(int)
        for w in self._onair_items():
            if is_dt_done(w):
                cid = self._effective_contractor_id(w)
                if cid is not None:
                    counts[cid] += 1
        return self._label_own_or_all(counts)

    def chart_dt_done_yearly(self) -> list[dict]:
        """DT Done grouped by Shamsi year (from dt_date_gregorian)."""
        counts: dict[int, int] = defaultdict(int)
        for w in self._onair_items():
            if is_dt_done(w) and w.dt_date_gregorian:
                year, _ = jalali.to_shamsi(w.dt_date_gregorian)
                counts[year] += 1
        return [{"name": str(y), "value": counts[y]} for y in sorted(counts)]

    def chart_dt_done_monthly(self, shamsi_year: int | None = None) -> list[dict]:
        """DT Done grouped by Shamsi month (farvardin..esfand).

        If ``shamsi_year`` is given, only that year's DTs are counted;
        otherwise every year is aggregated per month.
        """
        counts: dict[int, int] = defaultdict(int)
        for w in self._onair_items():
            if is_dt_done(w) and w.dt_date_gregorian:
                year, month = jalali.to_shamsi(w.dt_date_gregorian)
                if shamsi_year is None or year == shamsi_year:
                    counts[month] += 1
        return [
            {"name": jalali.month_name(m), "month": m, "value": counts.get(m, 0)}
            for m in range(1, 13)
        ]

    def chart_progress_by_province(self) -> list[dict]:
        """Per-province on-air vs DT-done, for a progress comparison."""
        onair_by_prov: dict[int | None, int] = defaultdict(int)
        done_by_prov: dict[int | None, int] = defaultdict(int)
        for w in self._onair_items():
            prov_id = w.site.province_id if w.site else None
            onair_by_prov[prov_id] += 1
            if is_dt_done(w):
                done_by_prov[prov_id] += 1

        names = self._province_names(list(onair_by_prov.keys()))
        rows = []
        for prov_id, onair in onair_by_prov.items():
            done = done_by_prov.get(prov_id, 0)
            rows.append(
                {
                    "name": names.get(prov_id, "—"),
                    "onair": onair,
                    "done": done,
                    "remaining": onair - done,
                    "done_percent": round(done / onair * 100, 1) if onair else 0.0,
                }
            )
        rows.sort(key=lambda r: r["done"], reverse=True)
        return rows

    # ---------- breakdowns ----------
    def breakdowns(self) -> dict:
        """Ongoing, Problematic and per-province breakdowns, in one pass.

        Every figure here comes off the *same* iteration of the same cached
        work items the KPI cards are computed from — deliberately, and for two
        reasons. The cheap one is cost: three sections asking the same
        questions of the same rows is one loop, not three scans. The one that
        matters is that it makes the page reconcile by construction rather
        than by coincidence. The stage buckets sum to the ongoing card, the
        contractor rows plus the sites with no contractor sum to the same
        figure, the category rows sum to the problematic card, and the
        province rows sum to the programme totals, because all of them are
        incremented from one visit to one work item under the very predicates
        (:meth:`_is_problematic`, :meth:`_is_ongoing`,
        :meth:`_is_not_started`) the cards use. A second pass with its own
        copy of those predicates is how two numbers for one fact get onto a
        dashboard.

        BOTH BREAKDOWNS AGE, and each names the sites it cannot age. An
        ongoing site's clock starts when a contractor was given it; a
        problematic site's starts when it last entered the state, replayed
        from the dated transitions the platform records (see
        :func:`problematic_since`). Neither clock is invented where the date
        is missing: a site nobody has been assigned, and a site whose
        Problematic status arrived in a CPM workbook as a bare column, are
        counted apart under their own key rather than filed into the newest
        band. Filing them would make the backlog look fresher than it is,
        which is the one direction an aging chart must never be wrong in.

        The two breakdowns share :data:`AGE_BANDS` on purpose. They measure
        different clocks, but a reader moving between the two cards should
        not have to learn a second set of buckets to compare them.
        """
        stage_counts: dict[str, int] = defaultdict(int)
        ongoing_by_contractor: dict[int, int] = defaultdict(int)
        ongoing_without_contractor = 0
        ongoing_by_province: dict[int | None, int] = defaultdict(int)
        age_counts: dict[str, int] = defaultdict(int)
        ongoing_without_assignment = 0
        problem_categories: dict[str, int] = defaultdict(int)
        problem_by_province: dict[int | None, int] = defaultdict(int)
        problem_age_counts: dict[str, int] = defaultdict(int)
        problem_without_date = 0
        province_rows: dict[int | None, dict[str, int]] = defaultdict(
            lambda: {
                "onair": 0, "done": 0, "ongoing": 0,
                "problematic": 0, "not_started": 0,
            }
        )
        contractor_rows: dict[int | None, dict[str, int]] = defaultdict(
            lambda: {
                "onair": 0, "done": 0, "ongoing": 0,
                "problematic": 0, "not_started": 0,
            }
        )
        ongoing_total = 0
        problematic_total = 0
        not_started_total = 0
        today = date.today()

        for w in self._onair_items():
            province_id = w.site.province_id if w.site else None
            row = province_rows[province_id]
            row["onair"] += 1

            # The scorecard attributes every on-air site, done or not — that
            # denominator is the entire reason it can be compared across
            # companies of different sizes.
            book = contractor_rows[self._effective_contractor_id(w)]
            book["onair"] += 1

            if is_dt_done(w):
                row["done"] += 1
                book["done"] += 1

            if self._is_problematic(w):
                problematic_total += 1
                row["problematic"] += 1
                book["problematic"] += 1
                problem_categories[self._effective_problem_category(w)] += 1
                problem_by_province[province_id] += 1

                problem_band = self._age_band(self._problematic_since(w), today)
                if problem_band is None:
                    problem_without_date += 1
                else:
                    problem_age_counts[problem_band] += 1

            if self._is_ongoing(w):
                ongoing_total += 1
                row["ongoing"] += 1
                book["ongoing"] += 1
                ongoing_by_province[province_id] += 1
                stage = w.current_stage
                stage_counts[stage if stage in ONGOING_STAGE_ORDER else STAGE_OTHER] += 1
                contractor_id = self._effective_contractor_id(w)
                if contractor_id is None:
                    ongoing_without_contractor += 1
                else:
                    ongoing_by_contractor[contractor_id] += 1

                band = self._age_band(self._assignment_date(w), today)
                if band is None:
                    ongoing_without_assignment += 1
                else:
                    age_counts[band] += 1

            # The fourth state, counted in the same visit as the other three
            # so the province table and the scorecard still add up to on-air
            # now that Ongoing no longer absorbs every blank DT status.
            if self._is_not_started(w):
                not_started_total += 1
                row["not_started"] += 1
                book["not_started"] += 1

        names = self._province_names(list(province_rows))
        return {
            "ongoing": {
                "total": ongoing_total,
                "by_stage": self._stage_points(stage_counts),
                "by_contractor": self._label_own_or_all(ongoing_by_contractor),
                "without_contractor": ongoing_without_contractor,
                "by_province": _province_points(ongoing_by_province, names),
                "by_age": self._age_points(age_counts),
                "without_assignment_date": ongoing_without_assignment,
            },
            "problematic": {
                "total": problematic_total,
                "by_category": [
                    # The key is the category name as-is, ``Uncategorized``
                    # included: it is what ``effective_problem_category``
                    # returns and what the site list filters on, so the two
                    # cannot drift apart into two spellings of one bucket.
                    {"name": k, "value": v, "key": k}
                    for k, v in _sorted_desc(problem_categories)
                ],
                "by_province": _province_points(problem_by_province, names),
                "by_age": self._age_points(problem_age_counts),
                "without_problem_date": problem_without_date,
            },
            "not_started": {"total": not_started_total},
            "provinces": _province_table(province_rows, names),
            "contractors": self._contractor_scorecard(contractor_rows),
        }

    _age_band = staticmethod(age_band)
    _problematic_since = staticmethod(problematic_since)

    @staticmethod
    def _age_points(counts: dict[str, int]) -> list[dict]:
        """Age bands in age order, zeros included.

        Same reasoning as :meth:`_stage_points`: these are an ordered scale,
        not a ranking, and a band that vanishes when it empties would change
        what the row of bands means between one reading and the next. "Nothing
        has been waiting over a year" is an answer worth showing.
        """
        return [
            {
                "name": label,
                "value": counts.get(label, 0),
                "key": AGE_BAND_KEY_BY_LABEL[label],
            }
            for _, label in AGE_BANDS
        ]

    def _contractor_scorecard(
        self, books: dict[int | None, dict[str, int]]
    ) -> list[dict]:
        """Each contractor's assignment, ranked by how much of it is done.

        The denominator is the company's *assignment* — the drive tests it has
        finished plus the sites it is still holding — not every on-air site
        that carries its name. Sites whose drive test has not started are
        outside it for the plainest reason: nothing has been committed on
        them yet. Problematic sites are excluded deliberately:
        a site handed over for a health check, or one sitting in a problem
        category, is not work the contractor has been committed to, and
        counting it against them would mark a company down for sites the
        programme has not actually given them. It stays on the row as its own
        column, because it is worth seeing; it is simply not part of the book
        being scored.

        Ranked by ``done_percent`` rather than by size, which is the point of
        carrying the denominator at all — see
        :class:`app.schemas.ContractorScorecardRow`.

        The unattributed row sorts last regardless of its rate. It is not a
        company and cannot be compared with one; leaving it in the ranking
        would put a bucket above or below real contractors as though it had
        outperformed them.

        A contractor account gets its own row and nothing else. The unnamed
        aggregate that the ongoing breakdown offers is not available here: a
        rate over other companies' books is a comparison against named
        competitors with the name removed, which is exactly what
        :meth:`_label_ongoing_contractors` is careful not to publish.
        """
        own = self._own_contractor_id()
        if own is not None:
            books = {cid: book for cid, book in books.items() if cid == own}

        ids = {cid for cid in books if cid is not None}
        names = self._contractor_names(ids, {})

        rows = []
        for cid, book in books.items():
            assigned = book["done"] + book["ongoing"]
            rows.append(
                {
                    "contractor_id": cid,
                    "name": names.get(cid, NO_LABEL) if cid is not None else UNATTRIBUTED,
                    "assigned": assigned,
                    "done": book["done"],
                    "ongoing": book["ongoing"],
                    "problematic": book["problematic"],
                    "not_started": book["not_started"],
                    "done_percent": (
                        round(book["done"] / assigned * 100, 1) if assigned else 0.0
                    ),
                }
            )
        rows.sort(key=lambda r: (r["contractor_id"] is None, -r["done_percent"]))
        return rows

    @staticmethod
    def _stage_points(counts: dict[str, int]) -> list[dict]:
        """Stage buckets in workflow order, zeros included.

        Sorting these by size, the way the contractor and province views are
        sorted, would destroy what the tab is for. The reader's question is
        "how far have the ongoing sites got", and the answer is only legible
        if the buckets stay in the order the work moves through them. A zero
        is kept for the same reason: "nothing is waiting on approval" is an
        answer, and a bucket that disappears when it empties makes the row of
        buckets mean something different every time it is read.
        """
        points = [
            {"name": stage, "value": counts.get(stage, 0), "key": stage}
            for stage in ONGOING_STAGE_ORDER
        ]
        if counts.get(STAGE_OTHER):
            points.append(
                {
                    "name": STAGE_OTHER,
                    "value": counts[STAGE_OTHER],
                    "key": STAGE_OTHER,
                }
            )
        return points

    def _label_own_or_all(self, counts: dict[int, int]) -> list[dict]:
        """Per-contractor rows, with other companies hidden from a
        contractor account.

        Staff get named rows, the same as everywhere else on this dashboard.

        A contractor gets their own row and a single unnamed ``Other
        contractors`` row. That second row is not padding: ``apply_work_item_scope``
        hands a contractor every site they have *ever* held, so a site they
        have since handed on is still in this set and is now attributed to
        whoever holds it. Naming that company would put a competitor's
        workload on their dashboard; dropping the site would break the one
        property this section is built to have. Folding it into an unnamed
        aggregate keeps the arithmetic and gives away nothing — the same
        trade this dashboard makes everywhere a name would leak.
        """
        own = self._own_contractor_id()
        if own is None:
            return self._label_contractors(counts)

        others = sum(value for cid, value in counts.items() if cid != own)
        rows = [
            {
                "name": self._contractor_names({own}, {}).get(own, NO_LABEL),
                "value": counts.get(own, 0),
            }
        ]
        if others:
            rows.append({"name": OTHER_CONTRACTORS, "value": others})
        return rows

    # ---------- a contractor's month (UEP-37) ----------
    def assignment_ledger(self) -> dict:
        """A contractor's What moved for the current Shamsi month, live.

        ``opening + new - done - moved == closing``: every site is counted at
        the start and now, and what it did in between explains the change.
        Dated by the rules the rest of the page uses: an assignment by
        ``assigned_at``, a drive test by its DT date (set on approval).
        """
        year, month = jalali.current_shamsi_period()
        start, _ = _shamsi_month_bounds(year, month)
        own = self._own_contractor_id()
        rows: Counter[str] = Counter()
        for wi in self._onair_items():
            rows.update(_ledger_moves(wi, own, start))
        return {
            "shamsi_year": year,
            "shamsi_month": month,
            "label": jalali.month_name(month),
            "is_open": True,
            "opening_remaining": rows["opening"],
            "closing_remaining": rows["closing"],
            "new_onair": rows["new"],
            "new_assignments": rows["new"],
            "dt_completed": rows["done"],
            "moved_away": rows["moved"],
        }

    # ---------- plan and delivery (PIP vs actual) ----------
    def _own_contractor_id(self) -> int | None:
        return own_contractor_id(self._user)

    def _plan_scope_items(self) -> list[WorkItem]:
        """The work items this section counts, for this caller.

        Staff get their whole visible set. A contractor account gets it
        narrowed once more, to the items attributed to *them* by
        :meth:`_effective_contractor_id`.

        That second narrowing is load-bearing, not decoration.
        ``apply_work_item_scope`` deliberately hands a contractor every work
        item they have *ever* held, so a site reassigned away does not vanish
        from their history. On this section that would be wrong twice over: it
        would measure them on a drive test another company delivered, and it
        would put that company's name on a row of their own dashboard.
        """
        own = self._own_contractor_id()
        if own is None:
            return self._load()
        return [w for w in self._load() if self._effective_contractor_id(w) == own]

    def _approved_pip(self, year: int, month: int) -> dict[int, int]:
        """Each contractor's DT PIP in force for the month, by contractor id.

        "In force" is the highest approved version of the DT plan: a revision
        that is pending or was returned does not displace it, and one that is
        approved replaces it. The definition lives in
        ``monthly_plan.approved_pip_in_force`` so this and the plan screens
        cannot disagree about which number a contractor is held to.

        The contractor filter is applied there, in the query, rather than to
        the rows afterwards: a filter on the way out is one refactor away from
        being dropped, and what it would leak is every competitor's number.
        """
        return approved_pip_in_force(
            self._db, year, month, STREAM_DT, contractor_id=self._own_contractor_id()
        )

    def _plan_universe(self, year: int, month: int) -> dict[int, str]:
        """The contractors who are expected to have a plan for this month.

        Same rule as the PM's PIP queue (``monthly_plan.queue_rows``): every
        active DT contractor, plus any other one that filed for this month —
        deactivating a company must not make its commitment disappear. Kept as
        its own query rather than borrowed from the queue because the queue
        returns a plan and a previous-month figure per contractor, neither of
        which this needs, at one query each.
        """
        with_a_plan = select(ContractorMonthlyPlan.contractor_id).where(
            ContractorMonthlyPlan.stream == STREAM_DT,
            ContractorMonthlyPlan.shamsi_year == year,
            ContractorMonthlyPlan.shamsi_month == month,
        )
        stmt = select(Contractor.id, Contractor.name).where(
            (Contractor.active.is_(True) & is_dt_contractor()) | Contractor.id.in_(with_a_plan)
        )
        own = self._own_contractor_id()
        if own is not None:
            stmt = stmt.where(Contractor.id == own)
        return {
            cid: name
            for cid, name in self._db.execute(stmt).all()
            if not C.is_status_word(name)
        }

    def plan_and_delivery(self, year: int, month: int) -> dict:
        """PIP, Assigned, Actual and Achievement for one Shamsi month.

        Computed inside the pass that already loaded this user's work items,
        rather than by scanning them a second time.

        * **PIP** — the approved current-version commitments for the month.
          Contractors without one contribute nothing and are counted, so a
          total that is short says how short and why rather than reading as a
          smaller programme.
        * **Assigned** — work items handed to a contractor during the month,
          counted once per (work item, contractor): a site assigned twice to
          the same company in one month is one piece of work.
        * **Actual** — DT-done work dated into the month by the platform's
          existing rule (:meth:`_dated_into`), untouched.
        * **Achievement** — Actual over PIP. None, never zero, when there is
          no PIP: a contractor who committed to nothing has not achieved 0% of
          it, and rendering a zero would read as failure where there is no
          measurement.
        """
        own = self._own_contractor_id()
        items = self._plan_scope_items()

        actual_total = 0
        actual_by_contractor: dict[int, int] = defaultdict(int)
        assigned_pairs: set[tuple[int, int]] = set()

        for w in items:
            if self._is_onair(w) and is_dt_done(w) and self._dated_into(w, year, month):
                actual_total += 1
                cid = self._effective_contractor_id(w)
                if cid is not None:
                    actual_by_contractor[cid] += 1
            for assignment in w.assignments:
                # A contractor's own dashboard counts what was assigned to
                # *them*. Their visible set still contains sites they have
                # since handed on, and those sites' later assignments belong
                # to somebody else's month.
                if own is not None and assignment.contractor_id != own:
                    continue
                if assignment.assigned_at is None:
                    continue
                y, m = jalali.to_shamsi(assignment.assigned_at.date())
                if y == year and m == month:
                    assigned_pairs.add((w.id, assignment.contractor_id))

        pip_by_contractor = self._approved_pip(year, month)
        universe = self._plan_universe(year, month)
        pip_total = sum(pip_by_contractor.values())

        # A row for every contractor who owes a plan for the month, plus any
        # that delivered or committed without being in that set — an inactive
        # company that still finished sites this month is delivery, and
        # dropping it would take the work off the dashboard with it.
        row_ids = set(universe) | set(pip_by_contractor) | set(actual_by_contractor)
        if own is not None:
            row_ids = {cid for cid in row_ids if cid == own}
        names = self._contractor_names(row_ids, universe)

        rows = [
            {
                "contractor_id": cid,
                "name": names.get(cid, "—"),
                "pip": pip_by_contractor.get(cid, 0),
                "actual": actual_by_contractor.get(cid, 0),
                "achievement_percent": _percent(
                    actual_by_contractor.get(cid, 0), pip_by_contractor.get(cid, 0)
                ),
            }
            for cid in row_ids
        ]
        # Worst last. A contractor with no PIP has no achievement to rank, so
        # those rows sit after the ranked ones rather than at either extreme
        # of a scale they are not on.
        rows.sort(
            key=lambda r: (
                r["achievement_percent"] is None,
                -(r["achievement_percent"] or 0),
                r["name"],
            )
        )

        # Membership, not truthiness: an approved plan of zero is a commitment
        # somebody made and a PM agreed to, and counting it as "not committed"
        # would report a contractor as missing when they are not.
        committed = sum(1 for cid in universe if cid in pip_by_contractor)
        return {
            "shamsi_year": year,
            "shamsi_month": month,
            "month_label": f"{jalali.month_name(month)} {year}",
            "pip": pip_total,
            "assigned": len(assigned_pairs),
            "actual": actual_total,
            "achievement_percent": _percent(actual_total, pip_total),
            # A contractor's PIP is its own: no count of companies (UEP-37).
            "committed_contractors": committed if own is None else None,
            "uncommitted_contractors": len(universe) - committed if own is None else None,
            "programme_achievement_percent": None,
            "rows": rows,
        }

    def _contractor_names(
        self, ids: set[int], known: dict[int, str]
    ) -> dict[int, str]:
        """Names for a set of contractor ids, querying only the ones missing."""
        names = {cid: known[cid] for cid in ids if cid in known}
        missing = [cid for cid in ids if cid not in names]
        if missing:
            for c in self._db.query(Contractor).filter(Contractor.id.in_(missing)).all():
                names[c.id] = c.name
        return names

    # ---------- label helpers ----------
    def _label_contractors(self, counts: dict[int | None, int]) -> list[dict]:
        ids = [cid for cid in counts if cid is not None]
        names = {}
        if ids:
            for c in self._db.query(Contractor).filter(Contractor.id.in_(ids)).all():
                names[c.id] = c.name
        out = [
            {"name": names.get(cid, "Unassigned"), "value": v}
            for cid, v in counts.items()
        ]
        out.sort(key=lambda r: r["value"], reverse=True)
        return out

    def _province_names(self, ids: list[int | None]) -> dict[int, str]:
        clean_ids = [i for i in ids if i is not None]
        if not clean_ids:
            return {}
        rows = self._db.query(Province).filter(Province.id.in_(clean_ids)).all()
        return {p.id: p.name for p in rows}

    # ---------- the PIP scorecard: many months, as a ledger ----------
    #
    # :meth:`plan_and_delivery` answers "how did this month go". This answers
    # "how have the last N months gone", and the difference is not only the
    # loop.
    #
    # A month's workload is not what was handed over during it. A contractor
    # given twenty sites in فروردین and none in خرداد is still carrying the
    # fifteen they have not finished, and a figure that reports خرداد as zero
    # assigned says the PM gave them nothing when the truth is that they were
    # already full. So the workload figure here is what they could actually
    # have worked on:
    #
    #     available = carried in + newly assigned
    #
    # The cost of that choice is that ``available`` and the two balances
    # either side of it cannot be added up: a site open for three months is in
    # all three of them, and a twelve-month total would count it three times.
    # Only the flows -- newly assigned, delivered, released -- sum. Both facts
    # are stated in the payload (``summable``) rather than left for the screen
    # to rediscover.
    #
    # What makes the figures checkable is the same property the drive-test
    # snapshot rests on (services/snapshots.py): the ledger closes.
    #
    #     carried_in + newly_assigned - delivered - released == carried_out
    #     carried_out(M) == carried_in(M+1)
    #
    # It closes by construction rather than by arithmetic -- ``carried_out``
    # is computed as "held at the end of the month", which is the same
    # question ``carried_in`` asks of the next one -- and the tests assert it
    # anyway, because a ledger nobody checks is a ledger that has already
    # stopped balancing.

    _holdings = staticmethod(holdings)

    def scorecard(self, periods: list[tuple[int, int]]) -> dict:
        """PIP against delivery for several Shamsi months, per contractor.

        One pass over the work items for every month asked about, rather than
        one pass per month: the loop is over the (few) periods inside the
        (many) items, so adding a month costs a comparison and not a scan.

        A contractor account gets only its own figures -- ``_plan_scope_items``
        and ``_approved_pip`` are both already narrowed to them, and no row
        for another company is built at all, so there is nothing here to leak
        by forgetting to filter it afterwards.
        """
        own = self._own_contractor_id()
        items = self._plan_scope_items()
        bounds = [(_shamsi_month_bounds(y, m)) for y, m in periods]

        # (period index, contractor id) -> count, for each of the five figures.
        carried_in: dict[tuple[int, int], int] = defaultdict(int)
        carried_out: dict[tuple[int, int], int] = defaultdict(int)
        newly: dict[tuple[int, int], int] = defaultdict(int)
        delivered: dict[tuple[int, int], int] = defaultdict(int)
        released: dict[tuple[int, int], int] = defaultdict(int)

        for w in items:
            if not self._is_onair(w):
                continue
            spans = self._holdings(w)
            for cid, held_from, held_until in spans:
                # A contractor's own scorecard measures what was theirs. Their
                # visible set still holds sites they have since handed on, and
                # those sites' later holdings are another company's months.
                if own is not None and cid != own:
                    continue
                for i, (start, end) in enumerate(bounds):
                    if held_from < start and (held_until is None or held_until >= start):
                        carried_in[(i, cid)] += 1
                    if held_from < end and (held_until is None or held_until >= end):
                        carried_out[(i, cid)] += 1
                    if start <= held_from < end:
                        newly[(i, cid)] += 1
                    # Released: the holding ended inside the month for a
                    # reason other than the drive test being done -- the site
                    # went to another company. Counted so the ledger's
                    # outflows explain the fall in the balance.
                    if (
                        held_until is not None
                        and start <= held_until < end
                        and not self._dated_into(w, *periods[i])
                    ):
                        released[(i, cid)] += 1

            if is_dt_done(w):
                cid = self._effective_contractor_id(w)
                if cid is None or (own is not None and cid != own):
                    continue
                for i, (year, month) in enumerate(periods):
                    if self._dated_into(w, year, month):
                        delivered[(i, cid)] += 1

        return {
            "months": [
                self._scorecard_month(
                    i, year, month, carried_in, carried_out, newly, delivered, released
                )
                for i, (year, month) in enumerate(periods)
            ],
            # Spelled out rather than implied: the screen and the export both
            # need to know which columns may be totalled, and guessing wrong
            # produces a footer that counts the same site several times.
            "summable": ["newly_assigned", "delivered", "released", "pip"],
            "balances": ["carried_in", "available", "carried_out"],
            "is_contractor": own is not None,
        }

    def _scorecard_month(
        self, i, year, month, carried_in, carried_out, newly, delivered, released
    ) -> dict:
        """One month of the scorecard, with a row per contractor inside it."""
        pip = self._approved_pip(year, month)
        universe = self._plan_universe(year, month)

        # Every contractor the month touches: one that owes a plan, one that
        # committed, and one that merely carried or delivered work. A company
        # deactivated mid-year still did the drive tests it did.
        ids = set(universe) | set(pip)
        for book in (carried_in, carried_out, newly, delivered, released):
            ids |= {cid for (idx, cid) in book if idx == i}

        # Resolved once for the month, not once per row: the names not already
        # in ``universe`` belong to companies that carried or delivered work
        # without owing a plan, and there are never many of them.
        names = self._contractor_names(ids, universe)

        rows = []
        for cid in ids:
            available = carried_in[(i, cid)] + newly[(i, cid)]
            rows.append(
                {
                    "contractor_id": cid,
                    "name": names.get(cid),
                    # None, never 0: a contractor with no approved plan has not
                    # committed to nothing, they have not committed.
                    "pip": pip.get(cid),
                    "carried_in": carried_in[(i, cid)],
                    "newly_assigned": newly[(i, cid)],
                    "available": available,
                    "delivered": delivered[(i, cid)],
                    "released": released[(i, cid)],
                    "carried_out": carried_out[(i, cid)],
                    "achievement_percent": _percent(delivered[(i, cid)], pip.get(cid) or 0),
                    "execution_percent": _percent(delivered[(i, cid)], available),
                    "coverage_percent": _percent(available, pip.get(cid) or 0),
                }
            )
        rows.sort(key=lambda r: (r["name"] or ""))

        total_pip = sum(r["pip"] or 0 for r in rows)
        total_available = sum(r["available"] for r in rows)
        total_delivered = sum(r["delivered"] for r in rows)
        return {
            "shamsi_year": year,
            "shamsi_month": month,
            "shamsi_month_name": jalali.SHAMSI_MONTHS[month - 1],
            "pip": total_pip,
            "carried_in": sum(r["carried_in"] for r in rows),
            "newly_assigned": sum(r["newly_assigned"] for r in rows),
            "available": total_available,
            "delivered": total_delivered,
            "released": sum(r["released"] for r in rows),
            "carried_out": sum(r["carried_out"] for r in rows),
            "achievement_percent": _percent(total_delivered, total_pip),
            "coverage_percent": _percent(total_available, total_pip),
            "execution_percent": _percent(total_delivered, total_available),
            "committed_contractors": sum(1 for r in rows if r["pip"] is not None),
            "uncommitted_contractors": sum(
                1 for cid in universe if pip.get(cid) is None
            ),
            "rows": rows,
        }


# ---------- module-level helpers ----------
def _sorted_desc(counts: dict) -> list[tuple]:
    return sorted(counts.items(), key=lambda kv: kv[1], reverse=True)


def _province_points(
    counts: dict[int | None, int], names: dict[int, str]
) -> list[dict]:
    """Province counts as chart points, biggest first, zeros dropped.

    Zeros are dropped here and kept in :meth:`DriveTestAnalytics._stage_points`
    because the two lists answer different questions. Stage buckets are a
    fixed sequence whose empty members are informative; a province with no
    ongoing sites is simply not part of this answer, and thirty-one rows of
    which twenty are zero would bury the ones that are not.
    """
    rows = [
        {"name": names.get(province_id, NO_LABEL), "value": value}
        for province_id, value in counts.items()
        if value
    ]
    rows.sort(key=lambda r: (-r["value"], r["name"]))
    return rows


def _province_table(
    rows: dict[int | None, dict[str, int]], names: dict[int, str]
) -> list[dict]:
    """The per-province table, worst first.

    Sorted by *remaining* rather than by name or by done: the table exists to
    say where the outstanding drive tests are, and alphabetical order answers
    a question nobody asked while burying the answer to the one they did.
    Ties break on name so the order is stable between requests.
    """
    out = []
    for province_id, row in rows.items():
        onair, done = row["onair"], row["done"]
        out.append(
            {
                "name": names.get(province_id, NO_LABEL),
                "onair": onair,
                "done": done,
                "remaining": onair - done,
                "ongoing": row["ongoing"],
                "problematic": row["problematic"],
                "not_started": row["not_started"],
                "done_percent": round(done / onair * 100, 1) if onair else 0.0,
            }
        )
    out.sort(key=lambda r: (-r["remaining"], r["name"]))
    return out


def _percent(part: int, whole: int) -> float | None:
    """``part`` as a percentage of ``whole``, or None when there is no whole.

    None rather than 0.0 on purpose, and the callers pass it straight through:
    "no commitment to measure against" and "achieved none of the commitment"
    are different facts, and a dashboard that renders both as 0% tells the
    reader the wrong one.
    """
    if not whole:
        return None
    return round(part / whole * 100, 1)


def _shamsi_month_bounds(year: int, month: int) -> tuple[date, date]:
    """The Gregorian half-open range ``[start, end)`` covering a Shamsi month.

    Only a fetch window — the dating rule itself stays :meth:`
    DriveTestAnalytics._dated_into`, which is applied to whatever comes back.
    """
    start = jalali.from_shamsi_date(year, month, 1)
    next_year, next_month = (year + 1, 1) if month == 12 else (year, month + 1)
    return start, jalali.from_shamsi_date(next_year, next_month, 1)
