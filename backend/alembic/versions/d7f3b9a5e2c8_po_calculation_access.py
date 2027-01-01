"""The PO calculation page gets its own feature, for PM only on day one.

Revision ID: d7f3b9a5e2c8
Revises: c6e2a8f4d1b7
Create Date: 2027-01-01
"""
import sqlalchemy as sa
from alembic import op

revision = "d7f3b9a5e2c8"
down_revision = "c6e2a8f4d1b7"
branch_labels = None
depends_on = None

KEY = "po_calculation"
FEATURES = sa.table("features", *(sa.column(c) for c in ("key", "app", "label", "description", "levels", "sort_order")))
GRANTS = sa.table("role_feature_grants", *(sa.column(c) for c in ("role_id", "feature_key", "level")),
                  sa.column("hidden_in_menus", sa.Boolean))
OVERRIDES = sa.table("user_feature_overrides", sa.column("feature_key"))
ROLES = sa.table("roles", sa.column("id"), sa.column("name"))


def upgrade() -> None:
    bind = op.get_bind()
    if bind.execute(sa.select(FEATURES.c.key).where(FEATURES.c.key == KEY)).first() is None:
        bind.execute(sa.insert(FEATURES).values(
            key=KEY, app="Insights", label="PO calculation",
            description="PO prices, the amount of new POs and contractor categories",
            levels="view,edit", sort_order=234))
        for role_id in bind.execute(sa.select(ROLES.c.id).where(ROLES.c.name == "PM")).scalars().all():
            bind.execute(sa.insert(GRANTS).values(
                role_id=role_id, feature_key=KEY, level="edit", hidden_in_menus=False))
    bind.execute(sa.text("UPDATE access_version SET version = version + 1"))


def downgrade() -> None:
    bind = op.get_bind()
    for table in (GRANTS, OVERRIDES):
        bind.execute(sa.delete(table).where(table.c.feature_key == KEY))
    bind.execute(sa.delete(FEATURES).where(FEATURES.c.key == KEY))
    bind.execute(sa.text("UPDATE access_version SET version = version + 1"))
