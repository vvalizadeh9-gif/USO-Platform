"""Lifecycle Gaps: where villages are stuck between drive test and the
authorities' approvals, and whose villages they are.

Two views, one module:

* **The overview** (:func:`overview`, ``GET /gaps/overview``) -- the Gaps tab.
  Six figures: pending ICT / CRA and one approved with the other remained,
  over the eligible villages -- the Acceptance dashboard's universe exactly
  (هدف, drive test done, on air or not); and approved villages missing from
  Mojri's tracker, over every approved هدف village (drive test done or
  not). ICT and CRA are parallel jobs.
* **The coverage map** (:func:`coverage_map`, ``GET /gaps/map``) -- ICT
  approval by province and CRA approval by CRA region.

Five lenses regroup the same villages: regional manager, PSO coordinator,
contractor, CRA region, province.

The one property that makes this page worth reading
---------------------------------------------------

**Every lens is a true partition of the same rows, so every lens sums back to
the same total.** A design preview of this page once showed a country figure
of 2,570 beside an owner list adding up to 445, because two of the five lenses
were built from a different query than the rest. Agreement between two
independently-run aggregates is not something a test can protect for long, so
it is not relied on here.

Instead each view has **one query** -- a single GROUP BY over villages, grouped
by (province, DT SC contractor) -- and every number is a fold of those same
cells:

* an owner list is :func:`_fold` with a key function that names the owner;
* the total is :func:`_fold` with a key function that answers "country" for
  every cell.

Two different groupings of one result set cannot disagree about their total.
The tests assert it for every lens anyway, because the structure is the
argument and the test is the evidence.

Villages nobody owns are named, never dropped
---------------------------------------------

The programme would like every village to have exactly one province, one CRA
region, one regional manager, one coordinator and one contractor. The schema
does not guarantee any of it: ``sites.province_id`` is nullable (a CPM
``استان`` cell matching none of the 31), ``work_items.dt_sc_contractor_id`` is
nullable, and ``province_mapping`` may simply have no current row for a
province. Dropping those villages would break the property above -- the owner
rows would quietly fail to add up -- so each case becomes a named row carrying
an ``attribution`` the page can flag:

    ``owned``            a real owner
    ``unknown_province`` the site's province cell matched none of the 31
    ``unmapped``         the province has no current province_mapping row
    ``unassigned``       the work item carries no DT SC contractor

This follows the "Unknown province" row the KPI page already shows, for the
same reason.

Who sees what
-------------

Access and scope are **not decided here**. ``services/kpi.py`` already answers
"may this account see delivery numbers, and whose?" -- :func:`kpi.resolve_scope`
forces a non-PM onto their own lens and their own key and answers 403 for
anybody else's, and :func:`kpi.require_kpi_access` keeps Admin out entirely.
This module calls both. PM and Viewer are the only roles that may switch lens,
and the only ones that see more than one owner row.
"""
from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass, fields

from fastapi import HTTPException
from sqlalchemy import ColumnElement, Select, and_, case, func, or_, select
from sqlalchemy.orm import Session

from app.core.deps import CONTRACTOR
from app.core.province_directory import UNKNOWN_PROVINCE_LABEL
from app.models.acceptance import Acceptance
from app.models.kpi import ProvinceMapping
from app.models.mojri import (
    IN_TRACKER,
    NEEDS_LOOK,
    NOT_IN_TRACKER,
    MojriImportRun,
    MojriTrackerStatus,
)
from app.models.reference import Contractor, Province
from app.models.workitem import Site, Village, WorkItem
from app.core.access import Area, allows, check
from app.services import acceptance_universe, kpi, mojri_tracker
from app.services.visibility import visible_work_item_ids

# ----- Lenses -------------------------------------------------------------
#
# The four KPI lenses plus province. Province is not a KPI lens because the KPI
# page is one owner against the country and a province is not an owner; here
# every lens is a partition of the country, and province is the partition the
# other four are built from.

LENS_PROVINCE = kpi.LENS_PROVINCE
LENSES = (*kpi.LENSES, LENS_PROVINCE)

LENS_LABELS = {
    kpi.LENS_RM: "Regional Manager",
    kpi.LENS_COORDINATOR: "PSO Coordinator",
    kpi.LENS_CONTRACTOR: "Contractor",
    kpi.LENS_REGION: "CRA Region",
    LENS_PROVINCE: "Province",
}

# ----- Attribution --------------------------------------------------------

OWNED = "owned"
UNKNOWN_PROVINCE = "unknown_province"
UNMAPPED = "unmapped"
UNASSIGNED = "unassigned"

UNMAPPED_LABEL = "Unmapped province"
#: The KPI contractor table already calls a missing DT SC this.
UNASSIGNED_LABEL = "Unassigned"

_COUNTRY = "__country__"

# ----- The coverage map's counters ----------------------------------------
#
# The map counts over every هدف village (no on-air rule). UEP-63: four
# stretches, the first in work items (sites), the other three over the
# drive-tested villages: Drive test is "drive test done" over "on air" sites;
# ICT, CRA and ICT + CRA are "approved" over "drive test done" villages, so
# ICT + CRA is a real subset of each.

STRETCH_ONAIR = "onair"
STRETCH_DT = "dt"
STRETCH_ICT = "ict"
STRETCH_CRA = "cra"
STRETCH_BOTH = "both"
STRETCHES = (STRETCH_ONAIR, STRETCH_DT, STRETCH_ICT, STRETCH_CRA, STRETCH_BOTH)


@dataclass(frozen=True)
class Stretch:
    """One authority's figures on the map: which two :class:`Cell` counters
    are its stopped and reached."""

    key: str
    reached: str
    stopped: str


_BY_KEY = {
    STRETCH_ICT: Stretch(STRETCH_ICT, reached="ict_reached", stopped="ict_stopped"),
    STRETCH_CRA: Stretch(STRETCH_CRA, reached="cra_reached", stopped="cra_stopped"),
    STRETCH_BOTH: Stretch(STRETCH_BOTH, reached="ict_reached", stopped="both_stopped"),
}


@dataclass
class Cell:
    """The map's counters for one (province, contractor) cell of the grid.

    Every figure the map returns is a sum of these, which is what makes a
    region agree with its provinces and the rows agree with the total.
    """

    villages: int = 0
    #: Reached drive-test-done, whatever happened next.
    ict_reached: int = 0
    #: Drive-test-done and not ICT-approved.
    ict_stopped: int = 0
    #: Drive-test-done, whatever happened next (UEP-63: CRA's base is the
    #: drive-tested villages, as ICT's).
    cra_reached: int = 0
    #: Drive-test-done and not CRA-approved.
    cra_stopped: int = 0
    #: Drive-test-done and not approved by both ICT and CRA.
    both_stopped: int = 0

    def add(self, other: Cell) -> None:
        for f in fields(self):
            setattr(self, f.name, getattr(self, f.name) + getattr(other, f.name))


def _within(only: Select | None) -> tuple[ColumnElement[bool], ...]:
    """The condition that keeps a grid to these work items (``None``: all)."""
    return () if only is None else (WorkItem.id.in_(only),)


def _grid(db: Session, only: Select | None = None) -> dict[tuple[str | None, str | None], Cell]:
    """Every counter on the map, in one GROUP BY.

    Grouped by the finest grain any lens needs -- province and DT SC contractor
    -- so that each lens is a fold of these cells rather than a query of its
    own. A country with 31 provinces and a few dozen contractors makes a few
    hundred cells at most.

    Unscoped by default: a scoped viewer's figures are a fold of a subset of
    these very cells. ``only`` narrows it to a contractor's own work items.
    """
    done = kpi.dt_done_values(db)
    targets = kpi.target_values(db)
    approved = kpi.APPROVED

    dt_done = and_(WorkItem.dt_status.in_(done or [""]), Village.awaiting_test.is_(False))

    stmt: Select = (
        select(
            Province.name,
            Contractor.name,
            func.count(Village.id),
            kpi.count_if(dt_done),
            kpi.count_if(and_(dt_done, Village.ict_status != approved)),
            kpi.count_if(dt_done),
            kpi.count_if(and_(dt_done, Village.cra_status != approved)),
            kpi.count_if(and_(dt_done, or_(Village.ict_status != approved, Village.cra_status != approved))),
        )
        .select_from(Village)
        .join(WorkItem, Village.work_item_id == WorkItem.id)
        .join(Site, WorkItem.site_id == Site.id)
        .outerjoin(Province, Site.province_id == Province.id)
        .outerjoin(Contractor, WorkItem.dt_sc_contractor_id == Contractor.id)
        .where(
            Village.deleted_at.is_(None),
            WorkItem.deleted_at.is_(None),
            # The same هدف rule as every other report: only pure target
            # villages are part of the obligation.
            Village.target_classification.in_(targets or [""]),
            *_within(only),
        )
        .group_by(Province.name, Contractor.name)
    )

    grid: dict[tuple[str | None, str | None], Cell] = {}
    for province, contractor, *counts in db.execute(stmt):
        grid[(province, contractor)] = Cell(*(value or 0 for value in counts))
    return grid


def _mapping(db: Session) -> dict[str, dict[str, str]]:
    """Who currently owns each province, by lens.

    The current row only (``effective_to IS NULL``). ``province_mapping`` is
    effective-dated so that a figure computed for a past month stays with
    whoever held the province then -- but this page has no month dimension at
    all: every counter on it is current standing, so the current owner is the
    only correct answer. When "vs last month" is built (it needs a snapshot job
    that does not exist), that is the change that will need the history, and it
    is where reading ``effective_from``/``effective_to`` belongs.

    A province with no current row is not given to anybody: its villages become
    an ``unmapped`` row rather than disappearing.
    """
    rows = db.execute(
        select(
            ProvinceMapping.province_fa,
            ProvinceMapping.cra_region,
            ProvinceMapping.pso_coordinator,
            ProvinceMapping.regional_manager,
        ).where(ProvinceMapping.effective_to.is_(None))
    ).all()
    return {
        province_fa: {
            kpi.LENS_REGION: region,
            kpi.LENS_COORDINATOR: coordinator,
            kpi.LENS_RM: manager,
        }
        for province_fa, region, coordinator, manager in rows
    }


def _owner(
    lens: str,
    province_fa: str | None,
    contractor: str | None,
    mapping: dict[str, dict[str, str]],
) -> tuple[str, str]:
    """The (name, attribution) one cell rolls up to under one lens.

    Total by construction: every cell gets exactly one owner for every lens, so
    no cell can be counted twice or dropped.
    """
    if lens == kpi.LENS_CONTRACTOR:
        if contractor is None:
            return UNASSIGNED_LABEL, UNASSIGNED
        return contractor, OWNED
    if province_fa is None:
        return UNKNOWN_PROVINCE_LABEL, UNKNOWN_PROVINCE
    if lens == LENS_PROVINCE:
        return kpi.province_label(province_fa), OWNED
    owners = mapping.get(province_fa)
    if owners is None:
        return UNMAPPED_LABEL, UNMAPPED
    return owners[lens], OWNED


def _owned_by(lens: str, key: str, mapping: dict[str, dict[str, str]]):
    """A predicate on a (province, contractor) cell: does it roll up to
    ``key`` under ``lens``? Case-insensitive, like the KPI scope.

    The one way this module narrows cells to an owner -- a non-PM's scope, the
    drawer's row and the export's filter all use it -- so a scoped figure and
    its spreadsheet cannot disagree about whose villages they are.
    """
    wanted = key.casefold()

    def test(province_fa: str | None, contractor: str | None) -> bool:
        return _owner(lens, province_fa, contractor, mapping)[0].casefold() == wanted

    return test


def _fold(grid, key_of, empty=Cell) -> dict:
    """Regroup the grid under one key function.

    The owner list and the total both come from here, over the same cells.
    That is the whole structural guarantee: one query, grouped different ways,
    never two independent counts that are supposed to agree.

    ``empty`` is the counter class of the grid being folded: :class:`Cell` for
    the map, :class:`GapCell` for the overview.
    """
    out: dict = {}
    for (province_fa, contractor), cell in grid.items():
        key = key_of(province_fa, contractor)
        out.setdefault(key, empty()).add(cell)
    return out


def _part(approved: int, reached: int) -> dict:
    """One layer in one unit; ``reached - approved`` is what is pending."""
    return {"approved": approved, "reached": reached}


def _site_scored(site: "SiteCell") -> dict:
    """The Drive test stretch, in work items: on-air sites that are drive-tested."""
    reached, passed = site.dt_reached_sites, site.dt_passed_sites
    return {
        "villages": _part(site.dt_passed_villages, site.on_air_villages),
        "stopped": reached - passed,
        "reached": reached,
        "rate": kpi.pct(reached - passed, reached),
        "low_sample": reached < kpi.LOW_SAMPLE_DT_DONE,
        "sites": {"approved": passed, "reached": reached},
    }


def _onair_scored(site: "SiteCell") -> dict:
    """UEP-71, the On air stretch, in sites: assigned sites that are on air."""
    reached, passed = site.assigned_sites, site.on_air_sites
    return {
        "villages": _part(site.on_air_villages, site.assigned_villages),
        "stopped": reached - passed,
        "reached": reached,
        "rate": kpi.pct(reached - passed, reached),
        "low_sample": reached < kpi.LOW_SAMPLE_DT_DONE,
        "sites": {"approved": passed, "reached": reached},
    }


def _scored(cell: Cell, stretch: Stretch) -> dict:
    """One authority's figures for one map row, plus the low-sample flag.

    ``rate`` is the stop rate -- stopped over reached -- as a percentage, and
    the two counts it came from travel beside it so the page never has to show
    a rate without the fraction behind it. The low-sample threshold is the KPI
    page's, not a second one.
    """
    stopped = getattr(cell, stretch.stopped)
    reached = getattr(cell, stretch.reached)
    return {
        "stopped": stopped,
        "reached": reached,
        "rate": kpi.pct(stopped, reached),
        "low_sample": reached < kpi.LOW_SAMPLE_DT_DONE,
        "villages": _part(reached - stopped, reached),
    }


# ----- Overview: where villages are stuck --------------------------------
#
# The Gaps tab's counting. It replaced an earlier "road" view (ICT then CRA,
# drawn as a sequence) and differs from it, and from the map, in three
# intended ways:
#
# * **ICT and CRA are parallel jobs.** Neither is counted "after" the other, so
#   a village CRA-approved without ICT is not an anomaly any more: it is simply
#   "ICT remained". The road's ``cra_approved_without_ict`` note is gone.
# * **Cards 1 and 2 count the Acceptance dashboard's universe exactly.** هدف,
#   drive test done, not soft-deleted -- :func:`acceptance_universe.dt_done_universe`,
#   the SQL twin of the rule the dashboard applies, with no on-air condition.
#   They used to require the site on air too, and a drive-tested site whose
#   CPM stage was never moved on (E2953, still ``Site Survey``) then made the
#   two screens disagree about CRA pending (760 vs 758). A parity test now
#   holds their figures equal.
# * **The Mojri card counts every approved village.** Every هدف village ICT or
#   CRA approved, drive test done or not
#   (:func:`mojri_tracker.comparison_scope`): the same villages the Mojri
#   template lists, so the figure is read against the rows the PM filled in.
#   The universe (:func:`_universe`) is therefore the drive-tested villages
#   *plus* every approved village, and each counter carries its own
#   drive-test condition.
# * **A non-PM's figures are their own.** Totals, every gap and every base are
#   computed over the cells that roll up to their own key, so the one row they
#   see adds up to the totals they see.
#
# What stays the same: one GROUP BY (:func:`_gap_grid`), every figure a fold of
# it, every lens a partition that sums back to the total, nobody-owns rows
# named rather than dropped, and no de-duplication (ARCHITECTURE.md,
# "Acceptance counting does not deduplicate").
#
# "Approved" is the village roll-up (``Village.ict_status == Approved``, i.e.
# every requested technology approved). Everything else -- Pending, Rejected,
# not filed -- is not approved.
#
# A village with no ``mojri_tracker_status`` row is "not in the tracker", and a
# ``needs_look`` village is counted as missing too (it is not ``in_tracker``);
# the needs-look count travels separately so the page can show it later.


@dataclass
class GapCell:
    """The overview's counters for one (province, contractor) cell.

    Each gap is counted directly in SQL rather than derived by subtraction, so
    the identities the tests check (``approved + pending = eligible`` and the
    rest) are evidence, not arithmetic that holds by construction.
    """

    #: The Acceptance dashboard's universe (هدف, drive test done): cards 1
    #: and 2's base.
    eligible: int = 0
    #: Eligible and approved.
    ict_approved: int = 0
    cra_approved: int = 0
    #: Approved, drive test done or not: the Mojri card's base.
    ict_approved_all: int = 0
    cra_approved_all: int = 0
    pending_ict: int = 0
    pending_cra: int = 0
    #: CRA approved, ICT not.
    ict_remained: int = 0
    #: ICT approved, CRA not.
    cra_remained: int = 0
    #: ICT approved (drive test done or not), and Mojri's ICT tracker has it / does
    #: not / needs a look.
    ict_in_tracker: int = 0
    ict_missing: int = 0
    ict_needs_look: int = 0
    cra_in_tracker: int = 0
    cra_missing: int = 0
    cra_needs_look: int = 0
    no_province: int = 0

    def add(self, other: GapCell) -> None:
        for f in fields(self):
            setattr(self, f.name, getattr(self, f.name) + getattr(other, f.name))


@dataclass(frozen=True)
class Gap:
    """One of the six figures: which counter is the gap and which its base.

    ``authority`` is set on the two tracker gaps, which also report Mojri's
    in-tracker and needs-look counts.
    """

    key: str
    count: str
    base: str
    authority: str | None = None


GAPS: tuple[Gap, ...] = (
    Gap("pending_ict", count="pending_ict", base="eligible"),
    Gap("pending_cra", count="pending_cra", base="eligible"),
    Gap("ict_remained", count="ict_remained", base="cra_approved"),
    Gap("cra_remained", count="cra_remained", base="ict_approved"),
    Gap("ict_missing_in_mojri", count="ict_missing", base="ict_approved_all", authority="ict"),
    Gap("cra_missing_in_mojri", count="cra_missing", base="cra_approved_all", authority="cra"),
)
GAP_KEYS = tuple(g.key for g in GAPS)


def _universe(db: Session, stmt: Select) -> Select:
    """Put the overview's villages under ``stmt``: every live هدف village that
    is drive-test done (cards 1-2) or approved by either authority (the Mojri
    card).

    **The one definition of the overview's universe.** The grid
    (:func:`_gap_grid`) aggregates over it and the export
    (:func:`export_villages`) lists rows from it, so a village is in a figure
    if and only if it is in that figure's spreadsheet. A second query with its
    own joins and filters would be two answers that are supposed to agree --
    the failure this module is built to rule out.

    Each counter narrows it further (:func:`_counter_conditions`): cards 1-2
    to the Acceptance dashboard's universe, the Mojri card to approved -- which, within this universe, is
    exactly :func:`mojri_tracker.comparison_scope`.

    The Mojri tracker join is an outer join on a unique ``village_id``, so it
    cannot double a village.
    """
    return (
        stmt.select_from(Village)
        .join(WorkItem, Village.work_item_id == WorkItem.id)
        .join(Site, WorkItem.site_id == Site.id)
        .outerjoin(Province, Site.province_id == Province.id)
        .outerjoin(Contractor, WorkItem.dt_sc_contractor_id == Contractor.id)
        .outerjoin(MojriTrackerStatus, MojriTrackerStatus.village_id == Village.id)
        .where(
            *mojri_tracker.live_target_village(db),
            or_(
                acceptance_universe.dt_done_universe(db),
                mojri_tracker.approved_by_either(),
            ),
        )
    )


def _counter_conditions(db: Session) -> dict[str, ColumnElement[bool]]:
    """Each :class:`GapCell` counter, as the condition a village meets to be
    counted in it. The grid counts them; the export filters by them.

    Cards 1 and 2 are ANDed with the Acceptance dashboard's universe
    (:func:`acceptance_universe.dt_done_universe`), so widening the universe
    for the Mojri card cannot move them, and they count exactly the villages
    the dashboard counts. The Mojri counters carry no drive-test rule: they
    compare every approved village.

    "Approved" is the village roll-up (every requested technology approved);
    anything else -- Pending, Rejected, not filed -- is not approved, which is
    the dashboard's "remained" (rejected + pending). No
    tracker row reads as "not in the tracker", and ``needs_look`` counts as
    missing (it is not ``in_tracker``).
    """
    approved = kpi.APPROVED
    dt_done = acceptance_universe.dt_done_universe(db)
    ict_ok = Village.ict_status == approved
    cra_ok = Village.cra_status == approved
    ict_not = Village.ict_status != approved
    cra_not = Village.cra_status != approved
    ict_tracked = func.coalesce(MojriTrackerStatus.ict_status, NOT_IN_TRACKER)
    cra_tracked = func.coalesce(MojriTrackerStatus.cra_status, NOT_IN_TRACKER)
    return {
        "eligible": dt_done,
        "ict_approved": and_(dt_done, ict_ok),
        "cra_approved": and_(dt_done, cra_ok),
        "ict_approved_all": ict_ok,
        "cra_approved_all": cra_ok,
        "pending_ict": and_(dt_done, ict_not),
        "pending_cra": and_(dt_done, cra_not),
        "ict_remained": and_(dt_done, cra_ok, ict_not),
        "cra_remained": and_(dt_done, ict_ok, cra_not),
        "ict_in_tracker": and_(ict_ok, ict_tracked == IN_TRACKER),
        "ict_missing": and_(ict_ok, ict_tracked != IN_TRACKER),
        "ict_needs_look": and_(ict_ok, ict_tracked == NEEDS_LOOK),
        "cra_in_tracker": and_(cra_ok, cra_tracked == IN_TRACKER),
        "cra_missing": and_(cra_ok, cra_tracked != IN_TRACKER),
        "cra_needs_look": and_(cra_ok, cra_tracked == NEEDS_LOOK),
    }


def _gap_grid(db: Session, only: Select | None = None) -> dict[tuple[str | None, str | None], GapCell]:
    """Every overview counter, in one GROUP BY over the overview's universe.

    Grouped by (province, DT SC contractor) for the same reason as
    :func:`_grid`: each lens is a fold of these cells, never a query of its
    own. Unscoped; a non-PM's figures are a fold of a subset of these cells.

    Each counter is counted directly in SQL rather than derived by
    subtraction, so the identities the tests check are evidence.
    """
    conditions = _counter_conditions(db)
    names = list(conditions)
    stmt = _universe(
        db,
        select(
            Province.name,
            Contractor.name,
            *(kpi.count_if(condition) for condition in conditions.values()),
        ),
    ).where(*_within(only)).group_by(Province.name, Contractor.name)

    grid: dict[tuple[str | None, str | None], GapCell] = {}
    for province, contractor, *counts in db.execute(stmt):
        cell = GapCell(**{name: value or 0 for name, value in zip(names, counts, strict=True)})
        cell.no_province = cell.eligible if province is None else 0
        grid[(province, contractor)] = cell
    return grid


def last_mojri_import(db: Session):
    """When Mojri's tracker was last imported, or None if it never was -- in
    which case the page shows the tracker block empty rather than a guess."""
    return db.execute(
        select(func.max(MojriImportRun.created_at))
    ).scalar_one_or_none()


def _managers_by_coordinator(mapping: dict[str, dict[str, str]]) -> dict[str, list[str]]:
    """The regional manager(s) each coordinator works under, from the same
    current mapping the lenses fold by. A coordinator whose provinces sit
    under two managers lists both."""
    out: dict[str, set[str]] = {}
    for owners in mapping.values():
        out.setdefault(owners[kpi.LENS_COORDINATOR], set()).add(owners[kpi.LENS_RM])
    return {name: sorted(managers) for name, managers in out.items()}


def _gap_rows(
    owners: dict[tuple[str, str], GapCell],
    gap: Gap,
    managers: dict[str, list[str]] | None = None,
) -> list[dict]:
    """One gap's owner rows, biggest first, name breaking ties.

    An owner with none in this gap keeps its row, reading zero, so the rows
    always add up to the gap's total. ``managers`` (coordinator lens only)
    adds each owned row's regional manager(s), which the drawer prints under
    the coordinator's name.
    """
    rows = []
    for (name, attribution), cell in owners.items():
        row = {
            "name": name,
            "count": getattr(cell, gap.count),
            "base": getattr(cell, gap.base),
            "attribution": attribution,
        }
        if managers is not None:
            row["managers"] = managers.get(name, []) if attribution == OWNED else []
        rows.append(row)
    rows.sort(key=lambda row: (-row["count"], row["name"]))
    return rows


def _gap_figure(cell: GapCell, gap: Gap) -> dict:
    figure = {"count": getattr(cell, gap.count), "base": getattr(cell, gap.base)}
    if gap.authority is not None:
        figure["in_tracker"] = getattr(cell, f"{gap.authority}_in_tracker")
        figure["needs_look"] = getattr(cell, f"{gap.authority}_needs_look")
    return figure


def _own_scope(db: Session, user) -> kpi.Scope | None:
    """The viewer's own lens and key, or ``None`` for a role that sees the
    country. The KPI page's rule: nothing the client sends widens it."""
    return None if kpi.may_compare(user) else kpi.resolve_scope(db, user, None, None)


def _scoped_grid(db: Session, scope: kpi.Scope | None, mapping) -> dict:
    """:func:`_gap_grid`, less the cells outside the viewer's own scope."""
    grid = _gap_grid(db)
    if scope is None:
        return grid
    mine = _owned_by(scope.lens, scope.key, mapping)
    return {cell_key: cell for cell_key, cell in grid.items() if mine(*cell_key)}


def _by_owner(grid: dict, lens: str, mapping) -> dict[tuple[str, str], GapCell]:
    return _fold(grid, lambda province, contractor: _owner(lens, province, contractor, mapping), GapCell)


def _country(grid: dict) -> GapCell:
    """The whole grid as one cell: the totals every lens adds up to."""
    return _fold(grid, lambda _p, _c: _COUNTRY, GapCell).get(_COUNTRY, GapCell())


def overview(db: Session, user, lens: str | None) -> dict:
    """The Gaps tab: six figures, and who is behind each one under one lens.

    Reads only. PM sees the country under any lens (province by default);
    every other role sees only their own villages (UEP-63: under any lens --
    their own cells regrouped, so they still add up to their own totals --
    and under their own lens by default).

    The Mojri card's figures (its two gaps, their approved-in-UEP bases and
    the last import date) are sent only to roles in ``Area.MOJRI_SECTION``;
    for everyone else they are absent, not zero.
    """
    check(user, Area.LIFECYCLE_GAPS)
    gaps_shown = visible_gaps(user)

    if lens is not None and lens not in LENSES:
        raise HTTPException(422, f"lens must be one of {', '.join(LENSES)}")

    scope = _own_scope(db, user)
    is_pm = scope is None
    lens = lens or (LENS_PROVINCE if is_pm else scope.lens)

    mapping = _mapping(db)
    grid = _scoped_grid(db, scope, mapping)
    owners = _by_owner(grid, lens, mapping)
    if scope is not None and not owners and lens == scope.lens:
        # Nothing eligible yet: still their own row, reading zero, rather than
        # an empty list that reads like somebody else's page.
        owners = {(scope.key, OWNED): GapCell()}
    total = _country(grid)

    provinces = {province for province, _ in grid if province is not None}
    managers = (
        _managers_by_coordinator(mapping) if lens == kpi.LENS_COORDINATOR else None
    )
    totals = {
        "eligible": total.eligible,
        "ict_approved": total.ict_approved,
        "cra_approved": total.cra_approved,
    }
    payload = {
        "last_cpm_import": kpi.last_cpm_import(db),
        "scoped": not is_pm,
        "lens": lens,
        "key": None if is_pm else scope.key,
        "lenses": [{"key": key, "label": LENS_LABELS[key]} for key in LENSES],
        "totals": totals,
        "gaps": {gap.key: _gap_figure(total, gap) for gap in gaps_shown},
        "rows": {gap.key: _gap_rows(owners, gap, managers) for gap in gaps_shown},
        "data_quality": {
            "villages_without_province": total.no_province,
            "unmapped_provinces": sorted(
                kpi.province_label(name) for name in provinces - set(mapping)
            ),
        },
    }
    if allows(user, Area.MOJRI_SECTION):
        payload["last_mojri_import"] = last_mojri_import(db)
        totals["ict_approved_all"] = total.ict_approved_all
        totals["cra_approved_all"] = total.cra_approved_all
    return payload


def visible_gaps(user) -> tuple[Gap, ...]:
    """The gaps this user may see: all of them, less the Mojri card's two for
    a role outside ``Area.MOJRI_SECTION``."""
    if allows(user, Area.MOJRI_SECTION):
        return GAPS
    return tuple(gap for gap in GAPS if gap.authority is None)


# ----- The villages behind a figure ---------------------------------------
#
# ``GET /gaps/villages`` lists them in the side panel, a page at a time, and
# ``GET /gaps/villages.xlsx`` is the same list as a file: one selection
# (:func:`_select_villages`), two ways to read it. The rows come from the same
# selection the overview folds (:func:`_universe`), filtered by the
# same counter condition (:func:`_counter_conditions`) and narrowed to an
# owner by the same function the folds group by (:func:`_owner`, through
# :func:`_owned_by`). So the file for a figure has that figure's row count,
# by construction; the tests check it for every gap and every lens anyway.

#: What may be exported: the six gaps; the drive-tested approved counts card 2 and
#: the map show; and the approved-in-UEP counts the Mojri tiles show (every
#: approved village, the Mojri card's base). Key -> the GapCell counter it
#: lists.
EXPORTS: dict[str, str] = {
    **{gap.key: gap.count for gap in GAPS},
    "ict_approved": "ict_approved",
    "cra_approved": "cra_approved",
    "ict_approved_all": "ict_approved_all",
    "cra_approved_all": "cra_approved_all",
}

EXPORT_TITLES = {
    "pending_ict": "Pending ICT approval",
    "pending_cra": "Pending CRA approval",
    "ict_remained": "CRA approved, ICT waiting",
    "cra_remained": "ICT approved, CRA waiting",
    "ict_missing_in_mojri": "ICT approved, missing in Mojri",
    "cra_missing_in_mojri": "CRA approved, missing in Mojri",
    "ict_approved": "ICT approved",
    "cra_approved": "CRA approved",
    "ict_approved_all": "ICT approved in UEP (vs Mojri)",
    "cra_approved_all": "CRA approved in UEP (vs Mojri)",
}

#: The exports that belong to the Mojri card: its two gaps and their bases.
#: Refused (403) to a role outside ``Area.MOJRI_SECTION``.
MOJRI_EXPORTS = frozenset(
    {"ict_missing_in_mojri", "cra_missing_in_mojri", "ict_approved_all", "cra_approved_all"}
)

SCOPE_PROVINCE = "province"
SCOPE_REGION = "region"

_MOJRI_WORDS = {IN_TRACKER: "in tracker", NOT_IN_TRACKER: "missing", NEEDS_LOOK: "unclear in file"}


@dataclass(frozen=True)
class VillageExport:
    """One export, validated and ready to write. ``rows`` is lazy: villages
    are read from the database as the workbook is written, so a large export
    is never held in memory whole."""

    gap: str
    title: str
    #: "Coordinator = V. Hashemi · Province = Tehran", or "All villages".
    filter_text: str
    #: The part of the filename after the gap: an ASCII slug of the filter.
    file_key: str
    rows: object  # Iterator[dict]
    #: Row keys the workbook leaves out (the Mojri column, without access).
    omit: frozenset[str] = frozenset()


@dataclass(frozen=True)
class _Selection:
    """One figure's villages, checked: the counter they are in, and what else
    each one's (province, contractor) cell must meet."""

    counter: str
    tests: list
    #: The tests in words: "PSO Coordinator = Amir".
    labels: list[str]
    mapping: dict[str, dict[str, str]]


def _select_villages(
    db: Session, user, *, gap: str, lens: str | None, key: str | None, scope: str | None = None
) -> _Selection:
    """Which villages a figure is, for this viewer.

    Access is the overview's: :func:`kpi.require_kpi_access` (Admin is a 403)
    and :func:`kpi.resolve_scope` (a non-PM is confined to their own villages,
    and naming another person under their own lens is a 403). A non-PM may
    narrow further -- by another lens or a map scope -- only to owners inside
    their own villages; naming anybody else is a 403 too, never an empty list
    that reads like "nothing pending".

    Everything is validated before the first row is read, so a refusal is a
    clean HTTP error rather than a broken download.
    """
    check(user, Area.LIFECYCLE_GAPS)
    counter = EXPORTS.get(gap)
    if counter is None:
        raise HTTPException(422, f"gap must be one of {', '.join(EXPORTS)}")
    if gap in MOJRI_EXPORTS:
        check(user, Area.MOJRI_SECTION)
    if lens is not None and lens not in LENSES:
        raise HTTPException(422, f"lens must be one of {', '.join(LENSES)}")
    if (lens is None) != (key is None or not key.strip()):
        raise HTTPException(422, "lens and key go together: send both or neither")
    key = key.strip() if key else None

    mapping = _mapping(db)
    tests: list = []
    labels: list[str] = []
    # Whether the viewer's own confinement already is the lens/key asked for.
    lens_covered = False

    if not kpi.may_compare(user):
        lens_covered = lens == kpi.LENS_BY_ROLE[user.role.name]
        own = kpi.resolve_scope(
            db, user, lens if lens_covered else None, key if lens_covered else None
        )
        tests.append(_owned_by(own.lens, own.key, mapping))
        labels.append(f"{LENS_LABELS[own.lens]} = {own.key}")
        if lens is not None and not lens_covered:
            _require_own_owner(db, lens, key, tests, mapping)

    if lens is not None and not lens_covered:
        tests.append(_owned_by(lens, key, mapping))
        labels.append(f"{LENS_LABELS[lens]} = {key}")

    if scope is not None:
        scope_test, scope_label = _scope_filter(scope, mapping)
        tests.append(scope_test)
        labels.append(scope_label)
    return _Selection(counter, tests, labels, mapping)


def _hidden_columns(user) -> frozenset[str]:
    return frozenset() if allows(user, Area.MOJRI_SECTION) else frozenset({"mojri"})


def export_villages(
    db: Session,
    user,
    *,
    gap: str,
    lens: str | None = None,
    key: str | None = None,
    scope: str | None = None,
) -> VillageExport:
    """The villages behind one figure, for the spreadsheet."""
    chosen = _select_villages(db, user, gap=gap, lens=lens, key=key, scope=scope)
    condition = _counter_conditions(db)[chosen.counter]
    return VillageExport(
        gap=gap,
        title=EXPORT_TITLES[gap],
        filter_text=" · ".join(chosen.labels) or "All villages",
        file_key=_file_key(lens, key.strip() if key else None, scope),
        rows=_village_rows(db, condition, chosen.tests, chosen.mapping),
        omit=_hidden_columns(user),
    )


_LISTED = ("id", "village_code", "village_name", "site_code", "work_item_id", "province",
           "contractor", "ict_status", "cra_status")
_MOJRI_GAPS = {gap.key: gap.authority for gap in GAPS if gap.authority}


def list_villages(
    db: Session, user, *, gap: str, lens: str | None, key: str | None, limit: int, offset: int
) -> dict:
    """One page of the villages behind a figure, for the side panel.

    The file's villages in the file's order; ``total`` is all of them, so it
    is the number that was clicked. A Mojri gap's rows also say whether the
    village is missing there (``not_in_tracker``) or unclear (``needs_look``).
    """
    chosen = _select_villages(db, user, gap=gap, lens=lens, key=key)
    condition = _counter_conditions(db)[chosen.counter]
    ids = _village_ids(db, condition, chosen.tests)
    page = ids[offset:offset + limit]
    # The page is already chosen, so its rows need no test of their own.
    rows = _village_rows(db, Village.id.in_(page), [], chosen.mapping) if page else ()
    authority = _MOJRI_GAPS.get(gap)
    listed = []
    for row in rows:
        item = {name: row[name] for name in _LISTED}
        if authority:
            item["mojri"] = row[f"{authority}_mojri"]
        listed.append(item)
    return {"rows": listed, "total": len(ids)}


# ----- The whole page, for its Excel file ---------------------------------


@dataclass(frozen=True)
class PageFigures:
    """Everything the page's file holds. ``owners`` has, per grouping of the
    side panel, every owner with a village in some gap: name -> counters."""

    gaps: tuple[Gap, ...]
    owners: dict[str, list[tuple[str, GapCell]]]
    total: GapCell
    villages: object  # Iterator[dict]
    omit: frozenset[str]


#: The groupings the side panel offers, in its order.
PAGE_LENSES = (LENS_PROVINCE, kpi.LENS_COORDINATOR, kpi.LENS_REGION, kpi.LENS_RM)


def page_figures(db: Session, user) -> PageFigures:
    """The page's gaps under every grouping, and every village in one of them.

    The Mojri gaps are left out as on the page: for a role outside
    ``Area.MOJRI_SECTION``, and until Mojri has been imported once.
    """
    check(user, Area.LIFECYCLE_GAPS)
    compared = last_mojri_import(db) is not None
    gaps_shown = tuple(gap for gap in visible_gaps(user) if compared or gap.authority is None)
    scope = _own_scope(db, user)
    mapping = _mapping(db)
    grid = _scoped_grid(db, scope, mapping)
    conditions = _counter_conditions(db)
    in_any = or_(*(conditions[gap.count] for gap in gaps_shown))
    tests = [] if scope is None else [_owned_by(scope.lens, scope.key, mapping)]
    return PageFigures(
        gaps=gaps_shown,
        owners={lens: _holders(_by_owner(grid, lens, mapping), gaps_shown) for lens in PAGE_LENSES},
        total=_country(grid),
        villages=_village_rows(db, in_any, tests, mapping),
        omit=_hidden_columns(user) if compared else frozenset({"mojri"}),
    )


def _holders(owners: dict[tuple[str, str], GapCell], gaps_shown: tuple[Gap, ...]) -> list[tuple[str, GapCell]]:
    """Owners with a village in some gap: largest first gap on top, the
    villages nobody owns last."""
    held = [
        (name, attribution, cell) for (name, attribution), cell in owners.items()
        if any(getattr(cell, gap.count) for gap in gaps_shown)
    ]
    held.sort(key=lambda h: (h[1] != OWNED, -getattr(h[2], gaps_shown[0].count), h[0]))
    return [(name, cell) for name, _attribution, cell in held]


def _require_own_owner(db: Session, lens: str, key: str, tests: list, mapping) -> None:
    """403 unless ``key`` owns at least one of the viewer's own cells under
    ``lens``: a non-PM may narrow their own villages, not look at anyone
    else's."""
    wanted = key.casefold()
    for province_fa, contractor in _gap_grid(db):
        if all(test(province_fa, contractor) for test in tests) and (
            _owner(lens, province_fa, contractor, mapping)[0].casefold() == wanted
        ):
            return
    raise HTTPException(403, "You may only see your own villages")


def _scope_filter(scope: str, mapping) -> tuple:
    """``province:<Persian name>`` or ``region:<CRA region>``, as a cell test
    and a label. The map's two kinds of shape."""
    kind, _, value = scope.partition(":")
    value = value.strip()
    if not value or kind not in (SCOPE_PROVINCE, SCOPE_REGION):
        raise HTTPException(422, "scope must be province:<name> or region:<name>")
    if kind == SCOPE_PROVINCE:
        return (lambda province_fa, _c: province_fa == value), (
            f"Province = {kpi.province_label(value)}"
        )
    return _owned_by(kpi.LENS_REGION, value, mapping), f"CRA region = {value}"


def _file_key(lens: str | None, key: str | None, scope: str | None) -> str:
    """The filename's filter part, ASCII-safe. Farsi names do not survive a
    Content-Disposition header everywhere, so a name with no ASCII letters in
    it becomes a short stable hash of itself."""
    parts = []
    if scope:
        kind, _, value = scope.partition(":")
        name = kpi.province_label(value) if kind == SCOPE_PROVINCE else value
        parts.append(f"{kind}-{_slug(name)}")
    if lens and key:
        parts.append(f"{lens}-{_slug(key)}")
    return "-".join(parts) or "all"


def _slug(text: str) -> str:
    ascii_only = re.sub(r"[^a-z0-9]+", "-", text.casefold()).strip("-")
    if ascii_only:
        return ascii_only[:40]
    return hashlib.sha1(text.encode("utf-8")).hexdigest()[:8]


_VILLAGE_ORDER = (Province.name, Village.village_code, Village.id)


def _village_ids(db: Session, condition: ColumnElement[bool], tests: list) -> list[int]:
    """The villages :func:`_village_rows` lists, in its order, as ids only:
    what a page of them is cut from."""
    stmt = (
        _universe(db, select(Village.id, Province.name, Contractor.name))
        .where(condition)
        .order_by(*_VILLAGE_ORDER)
    )
    return [
        village_id for village_id, province_fa, contractor in db.execute(stmt)
        if all(test(province_fa, contractor) for test in tests)
    ]


def _village_rows(db: Session, condition: ColumnElement[bool], tests: list, mapping):
    """The universe's villages that meet ``condition``, narrowed by ``tests``,
    one dict per village, in province then village order. A generator: rows are
    read in batches as the workbook is written."""
    tracked = last_mojri_import(db) is not None
    ict_date = (
        select(func.max(Acceptance.ict_date))
        .where(Acceptance.village_id == Village.id)
        .scalar_subquery()
    )
    cra_date = (
        select(func.max(Acceptance.cra_date))
        .where(Acceptance.village_id == Village.id)
        .scalar_subquery()
    )
    stmt = (
        _universe(
            db,
            select(
                Province.name.label("province_fa"),
                Contractor.name.label("contractor"),
                Village.id,
                Village.village_code,
                Village.village_name,
                Village.work_item_id,
                Site.site_code,
                WorkItem.dt_status,
                Village.ict_status,
                ict_date.label("ict_date"),
                Village.cra_status,
                cra_date.label("cra_date"),
                func.coalesce(MojriTrackerStatus.ict_status, NOT_IN_TRACKER).label("ict_mojri"),
                func.coalesce(MojriTrackerStatus.cra_status, NOT_IN_TRACKER).label("cra_mojri"),
            ),
        )
        .where(condition)
        .order_by(*_VILLAGE_ORDER)
        .execution_options(yield_per=2000)
    )
    for row in db.execute(stmt).mappings():
        province_fa, contractor = row["province_fa"], row["contractor"]
        if not all(test(province_fa, contractor) for test in tests):
            continue

        def owner(lens: str, cell=(province_fa, contractor)) -> str:
            return _owner(lens, *cell, mapping)[0]

        yield {
            **row,
            "dt": "Done" if row["dt_status"] == acceptance_universe.DT_DONE else "Not done",
            "province": kpi.province_label(province_fa),
            "region": owner(kpi.LENS_REGION),
            "rm": owner(kpi.LENS_RM),
            "coordinator": owner(kpi.LENS_COORDINATOR),
            "contractor": owner(kpi.LENS_CONTRACTOR),
            "mojri": _mojri_words(row["ict_mojri"], row["cra_mojri"]) if tracked else "No Mojri import yet",
            "attribution": _attribution(province_fa, contractor, mapping),
        }


def _mojri_words(ict: str, cra: str) -> str:
    return f"ICT {_MOJRI_WORDS.get(ict, ict)} · CRA {_MOJRI_WORDS.get(cra, cra)}"


def _attribution(province_fa: str | None, contractor: str | None, mapping) -> str:
    """Why nobody owns this village under some lens, in the page's own terms
    (``unknown_province``, ``unmapped``, ``unassigned``), or ``owned``."""
    reasons = []
    if province_fa is None:
        reasons.append(UNKNOWN_PROVINCE)
    elif province_fa not in mapping:
        reasons.append(UNMAPPED)
    if contractor is None:
        reasons.append(UNASSIGNED)
    return ", ".join(reasons) or OWNED


# ----- Coverage map -------------------------------------------------------
#
# The same figures, drawn on Iran: ICT approval by province, CRA approval by
# CRA region.
#
# A village's province is the one its site carries from CPM -- the same
# ``provinces`` row every figure on this page is grouped by. Nothing is placed
# by coordinates. Each province row is keyed by that Persian name, which is
# what the page's map asset (``frontend/src/pages/insights/map/iranMap.json``, built
# by ``scripts/build-iran-map.py``) is keyed by too, so the join is the same
# string on both sides.
#
# CRA regions are the nine of ``province_mapping``: a region's figures are
# the fold of its provinces' cells, so a region can never disagree with the
# provinces inside it.
#
# Scope: PM sees the country; anyone else only the cells
# that roll up to their own key under their own lens.


# ----- The map's sites ----------------------------------------------------
#
# Every figure in the detail panel, and the map's tooltip, is two numbers:
# sites and villages. A "site" is a work item (Site + Site Type), as on every
# Roles Performance tab, and its villages are its live هدف villages.
#
# A site belongs to exactly one (province, DT SC contractor) cell: its province
# is its Site's and its contractor is its own column. So site counts add across
# cells exactly like village counts, and a region of sites is still the sum of
# its provinces. ``test_a_site_is_in_exactly_one_cell`` holds that.
#
# A site is approved by an authority when **every** one of its villages is
# (the Acceptance dashboard's site roll-up). Pending is the rest of that
# authority's base, so approved + pending sites is the base exactly:
#
# * panel ICT and CRA: the base is the DT-done sites, for both authorities --
#   the panel's village counters (``ict_approved``/``pending_ict``,
#   ``cra_approved``/``pending_cra``) are the Gaps tab's, where ICT and CRA are
#   parallel jobs over the drive-tested villages;
# * the map's own stretches (the tooltip): ICT is approved over DT-done sites,
#   CRA is approved over ICT-approved sites, the same sequence the map colours
#   its villages by.


@dataclass
class SiteCell:
    """Site counts, and the villages of those sites, for one (province,
    contractor) cell."""

    #: Delivery, over every live هدف village: assigned (every live site), on air
    #: (temporary or permanent launch, inside assigned), drive test done.
    assigned_sites: int = 0
    assigned_villages: int = 0
    on_air_sites: int = 0
    on_air_villages: int = 0
    dt_sites: int = 0
    dt_villages: int = 0
    #: The panel: DT-done sites every village of which is approved, and the rest.
    ict_approved_sites: int = 0
    ict_pending_sites: int = 0
    cra_approved_sites: int = 0
    cra_pending_sites: int = 0
    #: The map's stretches: reached and got past, in sites. Drive test is
    #: on-air sites and those drive-tested; the rest are drive-tested sites
    #: and those every village of which is approved.
    dt_reached_sites: int = 0
    dt_passed_sites: int = 0
    dt_passed_villages: int = 0
    ict_reached_sites: int = 0
    ict_passed_sites: int = 0
    cra_reached_sites: int = 0
    cra_passed_sites: int = 0
    both_passed_sites: int = 0

    def add(self, other: SiteCell) -> None:
        for f in fields(self):
            setattr(self, f.name, getattr(self, f.name) + getattr(other, f.name))


def _site_grid(db: Session, only: Select | None = None) -> dict[tuple[str | None, str | None], SiteCell]:
    """Every site counter, grouped by (province, DT SC contractor).

    One row per site first (its villages and how many of them each authority
    approved), then one GROUP BY over those rows -- so each site is counted
    once, in its one cell, and "every village approved" is a comparison of two
    counts rather than a second query. Unscoped, like :func:`_grid`.
    """
    approved = kpi.APPROVED
    ict_ok = Village.ict_status == approved
    cra_ok = Village.cra_status == approved
    site = (
        select(
            Province.name.label("province"),
            Contractor.name.label("contractor"),
            WorkItem.dt_sc_contractor_id.label("dt_sc"),
            WorkItem.last_stage.label("stage"),
            WorkItem.dt_status.label("dt_status"),
            func.count(Village.id).label("villages"),
            kpi.count_if(ict_ok).label("ict_ok"),
            kpi.count_if(cra_ok).label("cra_ok"),
            kpi.count_if(and_(ict_ok, cra_ok)).label("both_ok"),
        )
        .select_from(Village)
        .join(WorkItem, Village.work_item_id == WorkItem.id)
        .join(Site, WorkItem.site_id == Site.id)
        .outerjoin(Province, Site.province_id == Province.id)
        .outerjoin(Contractor, WorkItem.dt_sc_contractor_id == Contractor.id)
        .where(*mojri_tracker.live_target_village(db), *_within(only))
        .group_by(
            WorkItem.id,
            Province.name,
            Contractor.name,
            WorkItem.dt_sc_contractor_id,
            WorkItem.last_stage,
            WorkItem.dt_status,
        )
        .subquery()
    )
    s = site.c
    # The Gaps tab's drive-test rule (the panel), and the map's (the tooltip):
    # the same two predicates the village counters use.
    dt = s.dt_status == acceptance_universe.DT_DONE
    map_dt = s.dt_status.in_(kpi.dt_done_values(db) or [""])
    every_ict = s.ict_ok == s.villages
    every_cra = s.cra_ok == s.villages
    delivery = {
        # UEP-71: assignment is the whole programme (every live target site),
        # so on air, drive test and approvals are each a subset of it.
        "assigned": s.villages > 0,
        "on_air": s.stage.in_(kpi.onair_values(db) or [""]),
        "dt": dt,
        # What the Drive test layer calls done: inside its base, on air.
        "dt_passed": and_(s.stage.in_(kpi.onair_values(db) or [""]), map_dt),
    }
    counted = {
        "ict_approved_sites": and_(dt, every_ict),
        "ict_pending_sites": and_(dt, s.ict_ok < s.villages),
        "cra_approved_sites": and_(dt, every_cra),
        "cra_pending_sites": and_(dt, s.cra_ok < s.villages),
        "ict_reached_sites": map_dt,
        "ict_passed_sites": and_(map_dt, every_ict),
        "cra_reached_sites": map_dt,
        "cra_passed_sites": and_(map_dt, every_cra),
        "dt_reached_sites": delivery["on_air"],
        "both_passed_sites": and_(map_dt, s.both_ok == s.villages),
    }
    names = [
        *(f"{key}_{unit}" for key in delivery for unit in ("sites", "villages")),
        *counted,
    ]
    stmt = select(
        s.province,
        s.contractor,
        *(
            column
            for condition in delivery.values()
            for column in (
                kpi.count_if(condition),
                func.sum(case((condition, s.villages), else_=0)),
            )
        ),
        *(kpi.count_if(condition) for condition in counted.values()),
    ).group_by(s.province, s.contractor)

    grid: dict[tuple[str | None, str | None], SiteCell] = {}
    for province, contractor, *counts in db.execute(stmt):
        grid[(province, contractor)] = SiteCell(
            # PostgreSQL adds up village counts as Decimal, which leaves the
            # server as text ("40"); the map needs a number.
            **{name: int(value or 0) for name, value in zip(names, counts, strict=True)}
        )
    return grid


def _figure(sites: int, villages: int) -> dict:
    return {"sites": sites, "villages": villages}


def _detail(gap: GapCell, site: SiteCell) -> dict:
    """The detail panel for one shape: delivery, then ICT and CRA, each figure
    in sites and in villages.

    The village counts of ICT and CRA are the Gaps tab's (and the export's)
    counters, so each one downloads exactly the villages it counts.
    """
    return {
        "delivery": {
            "assigned": _figure(site.assigned_sites, site.assigned_villages),
            "on_air": _figure(site.on_air_sites, site.on_air_villages),
            "dt": _figure(site.dt_sites, site.dt_villages),
        },
        "ict": {
            "approved": _figure(site.ict_approved_sites, gap.ict_approved),
            "pending": _figure(site.ict_pending_sites, gap.pending_ict),
        },
        "cra": {
            "approved": _figure(site.cra_approved_sites, gap.cra_approved),
            "pending": _figure(site.cra_pending_sites, gap.pending_cra),
        },
    }


def _both_approved(cell: Cell, site: SiteCell) -> dict:
    """UEP-63: drive-tested villages (and their sites) approved by ICT and CRA."""
    return {"approved": _figure(site.both_passed_sites, cell.ict_reached - cell.both_stopped)}


def coverage_map(db: Session, user) -> dict:
    """Every province and CRA region, with the five layers' figures. Reads only.

    Each layer says ``approved`` of ``reached`` in sites and in villages, so
    the page and its workbook take every step from one shape (UEP-77)."""
    kpi.require_kpi_access(user)

    is_pm = kpi.may_compare(user)
    scope = None if is_pm else kpi.resolve_scope(db, user, None, None)

    mapping = _mapping(db)
    # A contractor's map is the work items their Status page and Drive test
    # dashboard count (UEP-40), so the details panel opens the same villages.
    own = user.role.name == CONTRACTOR
    only = visible_work_item_ids(user, db) if own else None
    in_scope = (
        (lambda _p, _c: True)
        if scope is None or own
        else _owned_by(scope.lens, scope.key, mapping)
    )

    def mine(grid: dict) -> dict:
        return {key: cell for key, cell in grid.items() if in_scope(*key)}

    # Three grids over the same (province, contractor) cells and the same
    # scope: the map's own counting, the Gaps tab's (the panel's villages, so
    # they export exactly) and the sites.
    grids = tuple(mine(load(db, only)) for load in (_grid, _gap_grid, _site_grid))
    empties = (Cell, GapCell, SiteCell)
    ict, cra, both = _BY_KEY[STRETCH_ICT], _BY_KEY[STRETCH_CRA], _BY_KEY[STRETCH_BOTH]

    def folded(key_of) -> tuple[dict, dict, dict]:
        return tuple(_fold(g, key_of, e) for g, e in zip(grids, empties, strict=True))

    def figures(folds, key) -> dict:
        cell, gap, site = (f.get(key) or e() for f, e in zip(folds, empties, strict=True))
        return {
            "villages": cell.villages,
            "ict": {
                **_scored(cell, ict),
                "sites": {"approved": site.ict_passed_sites, "reached": site.ict_reached_sites},
            },
            "cra": {
                **_scored(cell, cra),
                "sites": {"approved": site.cra_passed_sites, "reached": site.cra_reached_sites},
            },
            "onair": _onair_scored(site),
            "dt": _site_scored(site),
            "both": {
                **_scored(cell, both),
                "sites": {"approved": site.both_passed_sites, "reached": site.ict_reached_sites},
            },
            "detail": {**_detail(gap, site), "both": _both_approved(cell, site)},
        }

    by_province = folded(lambda province_fa, _c: province_fa)
    # PM's map is the whole programme: every province in the mapping has a row,
    # reading zero if nothing there has reached a stretch yet, so the map has no
    # blank province that might be read as "no gap".
    wanted = set().union(*by_province) | (set(mapping) if is_pm else set())

    provinces = []
    for province_fa in sorted(wanted, key=lambda fa: (fa is None, fa or "")):
        name, attribution = _owner(LENS_PROVINCE, province_fa, None, mapping)
        owners = mapping.get(province_fa) if province_fa else None
        provinces.append(
            {
                "key": province_fa,
                "name": name,
                "attribution": attribution,
                "region": owners[kpi.LENS_REGION] if owners else None,
                "managers": [owners[kpi.LENS_RM]] if owners else [],
                **figures(by_province, province_fa),
            }
        )

    by_region = folded(
        lambda province_fa, contractor: _owner(kpi.LENS_REGION, province_fa, contractor, mapping)
    )
    region_keys = set().union(*by_region)
    if is_pm:
        region_keys |= {(owners[kpi.LENS_REGION], OWNED) for owners in mapping.values()}

    regions = []
    for name, attribution in sorted(region_keys, key=lambda key: (key[1] != OWNED, key[0])):
        members = [
            row["key"]
            for row in provinces
            if row["key"] is not None and row["region"] == name
        ]
        regions.append(
            {
                "name": name,
                "attribution": attribution,
                "provinces": members,
                "managers": sorted(
                    {
                        mapping[fa][kpi.LENS_RM]
                        for fa in members
                        if fa in mapping
                    }
                ),
                **figures(by_region, (name, attribution)),
            }
        )

    total = figures(folded(lambda _p, _c: _COUNTRY), _COUNTRY)
    for rows in (provinces, regions):
        _rank(rows)
    return {
        "scoped": not is_pm,
        "lens_label": None if is_pm else LENS_LABELS[scope.lens],
        # UEP-48: the approval rate the map's panel compares every shape to.
        "national": {key: _approval(total[key]) for key in STRETCHES},
        "key": None if is_pm else scope.key,
        "last_cpm_import": kpi.last_cpm_import(db),
        "low_sample_threshold": kpi.LOW_SAMPLE_DT_DONE,
        "provinces": provinces,
        "regions": regions,
        "total": total,
    }


def _approval(figures: dict) -> float | None:
    """Approved over reached, as a percentage: the complement of the stop
    rate, worked from the counts so it is exact."""
    reached = figures["reached"]
    return round((reached - figures["stopped"]) * 100 / reached, 1) if reached else None


def _rank(rows: list[dict]) -> None:
    """UEP-48: each shape's place by approval rate, lowest first, among the
    shapes the map compares (something reached, not a low sample). ``rank``
    and ``of`` go on each authority's figures; a shape not compared has
    ``rank: None``."""
    for key in STRETCHES:
        compared = [r for r in rows if r[key]["reached"] and not r[key]["low_sample"]]
        compared.sort(key=lambda r: (_approval(r[key]), r["name"] or ""))
        places = {id(r): n for n, r in enumerate(compared, start=1)}
        for r in rows:
            r[key]["approval_rate"] = _approval(r[key])
            r[key]["rank"] = places.get(id(r))
            r[key]["of"] = len(compared)
