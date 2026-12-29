"""UEP-114: one coordinator is the assignment owner, for all provinces.

* two features: ``assign_all_provinces`` (held by the owner alone, as a
  personal exception) and ``assignment_owner`` (who may choose the owner);
* the Coordinator role reads both Assign pages, it no longer assigns there;
* the database takes one owner at a time.

Revision ID: d6a9f3c1e8b4
Revises: c8f3d1a6e5b9
Create Date: 2026-12-29
"""
import sqlalchemy as sa
from alembic import op

revision = "d6a9f3c1e8b4"
down_revision = "c8f3d1a6e5b9"
branch_labels = None
depends_on = None

EVERYWHERE, CHOOSE = "assign_all_provinces", "assignment_owner"
NEW_FEATURES = (
    {"key": EVERYWHERE, "app": "Drive test", "label": "Assign in all provinces",
     "description": "Held by the assignment owner: assigns health checks and drive tests in every province",
     "levels": "edit", "sort_order": 42},
    {"key": CHOOSE, "app": "Admin", "label": "Assignment owner",
     "description": "Choose the one coordinator who assigns in all provinces",
     "levels": "edit", "sort_order": 322},
)
CHOOSERS = ("PM", "Admin")
ASSIGN_PAGES = ("hc_assign", "dt_assignment")
ONE_OWNER = "uq_one_assignment_owner"
ONLY_OWNER = sa.text(f"feature_key = '{EVERYWHERE}'")

FEATURES = sa.table("features", *(sa.column(c) for c in ("key", "app", "label", "description", "levels", "sort_order")))
GRANTS = sa.table("role_feature_grants", *(sa.column(c) for c in ("role_id", "feature_key", "level")),
                  sa.column("hidden_in_menus", sa.Boolean))
OVERRIDES = sa.table("user_feature_overrides", sa.column("feature_key"))
ROLES = sa.table("roles", sa.column("id"), sa.column("name"))


def _role_ids(names: tuple[str, ...]) -> list[int]:
    return list(op.get_bind().execute(sa.select(ROLES.c.id).where(ROLES.c.name.in_(names))).scalars())


def _set_coordinator_level(before: str, after: str) -> None:
    op.get_bind().execute(
        sa.update(GRANTS)
        .where(GRANTS.c.role_id.in_(_role_ids(("Coordinator",))), GRANTS.c.feature_key.in_(ASSIGN_PAGES),
               GRANTS.c.level == before)
        .values(level=after)
    )


def _bump_version() -> None:
    op.execute("UPDATE access_version SET version = version + 1")


def upgrade() -> None:
    bind = op.get_bind()
    known = set(bind.execute(sa.select(FEATURES.c.key)).scalars())
    for feature in NEW_FEATURES:
        if feature["key"] not in known:
            bind.execute(sa.insert(FEATURES).values(**feature))
    if CHOOSE not in known:
        for role_id in _role_ids(CHOOSERS):
            bind.execute(sa.insert(GRANTS).values(role_id=role_id, feature_key=CHOOSE, level="edit", hidden_in_menus=False))
    _set_coordinator_level("edit", "view")
    # A legacy database is repaired by running everything again on tables made
    # from today's models, so what is there already stays.
    op.create_index(ONE_OWNER, "user_feature_overrides", ["feature_key"], unique=True, if_not_exists=True,
                    postgresql_where=ONLY_OWNER, sqlite_where=ONLY_OWNER)
    _bump_version()


def downgrade() -> None:
    bind = op.get_bind()
    op.drop_index(ONE_OWNER, table_name="user_feature_overrides")
    _set_coordinator_level("view", "edit")
    keys = [f["key"] for f in NEW_FEATURES]
    for table in (GRANTS, OVERRIDES):
        bind.execute(sa.delete(table).where(table.c.feature_key.in_(keys)))
    bind.execute(sa.delete(FEATURES).where(FEATURES.c.key.in_(keys)))
    _bump_version()
