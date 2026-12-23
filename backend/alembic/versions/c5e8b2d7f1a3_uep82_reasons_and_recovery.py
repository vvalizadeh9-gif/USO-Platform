"""UEP-82: rejection reasons per authority with an owner, and recovery.

* ``acceptance_rejection_categories``: ``authority`` (ICT, CRA, NULL for the
  reasons from before this change), ``basket_role`` nullable (NULL: the person
  picks the owner), a label once per authority, and the new reasons.
* The old reasons were teams, not reasons. They are switched off and kept,
  because cases and history point to them. Open cases keep reason and owner.
* ``acceptance_cases.recovery_since``: a recovery waiting for approval.
* ``acceptance_case_events``: kinds ``recovered`` and ``recovery_returned``.

The downgrade works with new cases in the tables: a case or event with a new
reason gets the old reason of the same owner, a waiting recovery goes back to
its owner, and the two new kinds become comments.

Revision ID: c5e8b2d7f1a3
Revises: a7d3c1e9f4b2
Create Date: 2026-12-22
"""
import sqlalchemy as sa
from alembic import op

revision = "c5e8b2d7f1a3"
down_revision = "a7d3c1e9f4b2"
branch_labels = None
depends_on = None

CATEGORIES = "acceptance_rejection_categories"
CASES = "acceptance_cases"
EVENTS = "acceptance_case_events"
UNIQUE = "uq_acceptance_rejection_category_label"
KIND_CHECK = "ck_acceptance_case_event_kind"
OLD_KINDS = ("created", "submitted", "approved", "rejected", "fixed", "comment", "basket_changed")
NEW_KINDS = ("recovered", "recovery_returned")

CONTRACTOR, CPG_PROJECT, NWG_RND = "Contractor", "CpgRolloutPM", "NwgPlanning"

#: (code, authority, label, owner role or None, sort)
REASONS = (
    ("ict_down_site", "ICT", "Down Site", CPG_PROJECT, 110),
    ("ict_drive_test", "ICT", "Drive Test", CONTRACTOR, 120),
    ("ict_route", "ICT", "Route", CONTRACTOR, 130),
    ("ict_coverage", "ICT", "Coverage", NWG_RND, 140),
    ("ict_distance", "ICT", "Distance", NWG_RND, 150),
    ("ict_blocked", "ICT", "Blocked", NWG_RND, 160),
    ("ict_other", "ICT", "Other", None, 170),
    ("cra_resolution_283", "CRA", "Resolution No. 283", CONTRACTOR, 210),
    ("cra_incomplete_route", "CRA", "Incomplete Route", CONTRACTOR, 220),
    ("cra_documentation", "CRA", "Documentation", CONTRACTOR, 230),
    ("cra_down_site", "CRA", "Down Site", CPG_PROJECT, 240),
    ("cra_other", "CRA", "Other", None, 250),
)

#: The reasons from before, by the owner each stood for.
OLD_CODE_OF_OWNER = {
    "PM": "parked", NWG_RND: "nwg_rnd", CONTRACTOR: "contractor", "CpgPso": "cpg_pso",
    CPG_PROJECT: "cpg_pmo", "CpgPower": "cpg_power", "ManagedService": "ms",
}

_category = sa.table(
    CATEGORIES,
    sa.column("id", sa.Integer), sa.column("code", sa.String), sa.column("label", sa.String),
    sa.column("authority", sa.String), sa.column("basket_role", sa.String),
    sa.column("sort", sa.Integer), sa.column("active", sa.Boolean),
)
_case = sa.table(CASES, sa.column("id", sa.Integer), sa.column("category_id", sa.Integer),
                 sa.column("basket_role", sa.String))
_event = sa.table(EVENTS, sa.column("id", sa.Integer), sa.column("kind", sa.String),
                  sa.column("category_id", sa.Integer))


def _set_kinds(kinds: tuple[str, ...]) -> None:
    """Replace the kind check. SQLite's batch copy leaves the old one behind."""
    allowed = ", ".join(f"'{k}'" for k in kinds)
    with op.batch_alter_table(EVENTS) as batch:
        if op.get_bind().dialect.name != "sqlite":
            batch.drop_constraint(KIND_CHECK, type_="check")
        batch.create_check_constraint(KIND_CHECK, f"kind IN ({allowed})")


def _has_column(table: str, column: str) -> bool:
    """A database that was built from the models before Alembic has it already."""
    return column in {c["name"] for c in sa.inspect(op.get_bind()).get_columns(table)}


def _seed_reasons(bind) -> None:
    """Switch the old reasons off and add the new ones that are not there yet."""
    bind.execute(_category.update().where(_category.c.authority.is_(None)).values(active=False))
    have = set(bind.execute(sa.select(_category.c.code)).scalars())
    missing = [
        {"code": code, "authority": authority, "label": label, "basket_role": role,
         "sort": sort, "active": True}
        for code, authority, label, role, sort in REASONS if code not in have
    ]
    if missing:
        bind.execute(_category.insert(), missing)


def upgrade() -> None:
    is_new = not _has_column(CATEGORIES, "authority")
    with op.batch_alter_table(CATEGORIES) as batch:
        if is_new:
            batch.add_column(sa.Column("authority", sa.String(10), nullable=True))
            batch.create_unique_constraint(UNIQUE, ["authority", "label"])
        batch.alter_column("basket_role", existing_type=sa.String(50), nullable=True)
    _seed_reasons(op.get_bind())
    if not _has_column(CASES, "recovery_since"):
        with op.batch_alter_table(CASES) as batch:
            batch.add_column(sa.Column("recovery_since", sa.DateTime(timezone=True), nullable=True))
    _set_kinds(OLD_KINDS + NEW_KINDS)


def _old_ids(bind) -> dict[str, int]:
    """Owner role -> the old reason that stood for it."""
    by_code = dict(bind.execute(
        sa.select(_category.c.code, _category.c.id).where(_category.c.authority.is_(None))
    ).all())
    return {role: by_code[code] for role, code in OLD_CODE_OF_OWNER.items() if code in by_code}


def _give_back_old_reasons(bind) -> None:
    old = _old_ids(bind)
    new = bind.execute(
        sa.select(_category.c.id, _category.c.basket_role).where(_category.c.authority.is_not(None))
    ).all()
    new_ids = [row.id for row in new] or [-1]
    for role, old_id in old.items():
        bind.execute(_case.update().where(
            _case.c.category_id.in_(new_ids), _case.c.basket_role == role).values(category_id=old_id))
    for category_id, role in new:
        bind.execute(_event.update().where(_event.c.category_id == category_id)
                     .values(category_id=old.get(role)))
    # A case whose owner no old reason stood for goes back to "Needs category".
    bind.execute(_case.update().where(_case.c.category_id.in_(new_ids))
                 .values(category_id=None, basket_role=None))


def downgrade() -> None:
    bind = op.get_bind()
    _give_back_old_reasons(bind)
    bind.execute(_event.update().where(_event.c.kind.in_(NEW_KINDS)).values(kind="comment"))
    _set_kinds(OLD_KINDS)
    with op.batch_alter_table(CASES) as batch:
        batch.drop_column("recovery_since")
    bind.execute(_category.delete().where(_category.c.authority.is_not(None)))
    bind.execute(_category.update().where(_category.c.code.in_(OLD_CODE_OF_OWNER.values()))
                 .values(active=True))
    with op.batch_alter_table(CATEGORIES) as batch:
        batch.drop_constraint(UNIQUE, type_="unique")
        batch.alter_column("basket_role", existing_type=sa.String(50), nullable=False)
        batch.drop_column("authority")
