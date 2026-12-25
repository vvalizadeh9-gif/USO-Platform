"""UEP-100: Insights > Contractors, for PM, Coordinator and Viewer.

Revision ID: b2e8d4f6a1c9
Revises: a4d9c1e7b3f2
Create Date: 2026-12-25
"""
import sqlalchemy as sa
from alembic import op

revision = "b2e8d4f6a1c9"
down_revision = "a4d9c1e7b3f2"
branch_labels = None
depends_on = None

KEY = "insights_contractors"
ROLE_NAMES = ("PM", "Coordinator", "Viewer")
FEATURES = sa.table("features", *(sa.column(c) for c in ("key", "app", "label", "description", "levels", "sort_order")))
GRANTS = sa.table("role_feature_grants", *(sa.column(c) for c in ("role_id", "feature_key", "level")),
                  sa.column("hidden_in_menus", sa.Boolean))
OVERRIDES = sa.table("user_feature_overrides", sa.column("feature_key"))
ROLES = sa.table("roles", sa.column("id"), sa.column("name"))


def upgrade() -> None:
    bind = op.get_bind()
    if bind.execute(sa.select(FEATURES.c.key).where(FEATURES.c.key == KEY)).first() is None:
        bind.execute(sa.insert(FEATURES).values(
            key=KEY, app="Insights", label="Contractors",
            description="Progress, late work and months of each drive test contractor",
            levels="view", sort_order=233))
        for role_id in bind.execute(sa.select(ROLES.c.id).where(ROLES.c.name.in_(ROLE_NAMES))).scalars().all():
            bind.execute(sa.insert(GRANTS).values(role_id=role_id, feature_key=KEY, level="view", hidden_in_menus=False))
    bind.execute(sa.text("UPDATE access_version SET version = version + 1"))


def downgrade() -> None:
    bind = op.get_bind()
    for table in (GRANTS, OVERRIDES):
        bind.execute(sa.delete(table).where(table.c.feature_key == KEY))
    bind.execute(sa.delete(FEATURES).where(FEATURES.c.key == KEY))
    bind.execute(sa.text("UPDATE access_version SET version = version + 1"))
