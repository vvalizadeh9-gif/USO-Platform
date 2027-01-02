"""Row-level security: scope Work Item queries by the current user.

Single source of truth for visibility rules so no screen re-implements
its own filtering (DRY). Every list/dashboard/report query passes through
``apply_work_item_scope``.
"""
from collections.abc import Iterator
from contextlib import contextmanager

from sqlalchemy import Select, or_, select
from sqlalchemy.orm import Session

from app.core.access import Area, allows
from app.core.deps import CONTRACTOR
from app.models.health_check import HcFixMove, HcRemediation
from app.models.reference import ProblemCategory, User
from app.models.workitem import Assignment, Site, WorkItem


def visible_province_ids(user: User) -> list[int] | None:
    """Return the province ids the user may see.

    Returns ``None`` when the user may see *all* provinces (no filtering).
    """
    if user.sees_all_provinces or user.assigns_everywhere:
        return None
    return [p.id for p in user.provinces]


@contextmanager
def assigning_everywhere(user: User, on: bool = True) -> Iterator[None]:
    """Read as the assignment owner for one block: Home's assign counts, which
    are national for the owner while the rest of Home is not (UEP-114)."""
    before = user.assigns_everywhere
    user.assigns_everywhere = before or on
    try:
        yield
    finally:
        user.assigns_everywhere = before


def selectable_province_ids(user: User, db: Session) -> list[int] | None:
    """The provinces this user may narrow an Insights page to (``None``: all).

    A contractor is scoped by their sites, not by province grants, so theirs
    are the provinces those sites are in (UEP-37).
    """
    if user.role.name != CONTRACTOR:
        return visible_province_ids(user)
    stmt = (
        select(Site.province_id)
        .join(WorkItem, WorkItem.site_id == Site.id)
        .where(WorkItem.id.in_(visible_work_item_ids(user, db)), Site.province_id.is_not(None))
        .distinct()
    )
    return list(db.execute(stmt).scalars())


def apply_work_item_scope(stmt: Select, user: User, db: Session) -> Select:
    """Apply row-level filtering to a WorkItem query.

    Two distinct scoping models, never mixed:

    * **Contractors** are scoped strictly by their own relationship to each
      work item — either they are the drive-test subcontractor (``dt_sc``,
      seeded from CPM col AV) *or* they hold an active in-app assignment.
      Province grants do not apply to contractors (a contractor is defined by
      what's assigned to them, not by geography).
    * **Staff roles** (Admin/PM/Coordinator/…) are scoped by their province
      grants, unless they may see all provinces.
    """
    if user.role.is_category_owner:
        # A category owner sees a site because a fix is routed to their role —
        # not by geography and not by contractor. Same principle as the
        # contractor rule below: you are defined by what is assigned to you.
        owned = (
            select(HcRemediation.work_item_id)
            .join(
                ProblemCategory,
                HcRemediation.problem_category_id == ProblemCategory.id,
            )
            .where(HcRemediation.owner_role_id == user.role_id)
        )
        # And one the team passed on: its history keeps naming it (UEP-130).
        passed = (
            select(HcRemediation.work_item_id)
            .join(HcFixMove, HcFixMove.hc_remediation_id == HcRemediation.id)
            .where(HcFixMove.from_role_id == user.role_id)
        )
        return stmt.where(or_(WorkItem.id.in_(owned), WorkItem.id.in_(passed)))

    if user.role.name == CONTRACTOR and user.contractor_id is not None:
        # Every work item this contractor has *ever* held, not just the
        # currently-active assignment. A site reassigned away, or one whose
        # drive test is already approved (assignment no longer active),
        # must still appear in the contractor's history rather than
        # silently vanishing from their "All" tab.
        assigned_ids = select(Assignment.work_item_id).where(
            Assignment.contractor_id == user.contractor_id,
        )
        return stmt.where(
            or_(
                WorkItem.dt_sc_contractor_id == user.contractor_id,
                WorkItem.id.in_(assigned_ids),
            )
        )

    # Staff: province scope (unless the user sees everything).
    province_ids = visible_province_ids(user)
    if province_ids is not None:
        stmt = stmt.join(Site, WorkItem.site_id == Site.id).where(
            Site.province_id.in_(province_ids or [-1])
        )
    return stmt


def visible_work_item_ids(user: User, db: Session) -> Select:
    """A select of the work-item ids this user may see, for use as a subquery.

    The same rules as :func:`apply_work_item_scope`, packaged for the callers
    that need to constrain a query on some *other* table -- a health-check task,
    a village, a drive test -- by whether its site is in scope. Those callers
    were previously left to fetch by primary key and hope the role guard had
    been enough, which is not a scope check at all.
    """
    stmt = select(WorkItem.id).where(WorkItem.deleted_at.is_(None))
    return apply_work_item_scope(stmt, user, db)


def explorer_work_item_ids(user: User, db: Session) -> Select:
    """The work items Explorer and header search show this user.

    The caller's usual row scope (:func:`visible_work_item_ids`), except for
    the roles in ``Area.EXPLORER_ALL_SITES`` of the central permission map:
    they read every live site. Reading is all it grants -- every write route
    keeps its own role check, and none admits those roles.
    """
    if allows(user, Area.EXPLORER_ALL_SITES):
        return select(WorkItem.id).where(WorkItem.deleted_at.is_(None))
    return visible_work_item_ids(user, db)
