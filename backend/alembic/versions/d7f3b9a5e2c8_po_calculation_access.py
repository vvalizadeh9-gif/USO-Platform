"""PO calculation and Insights > Activity are for Admin only.

* PO calculation gets its own feature, for Admin.
* Activity leaves every other role. It stays a setting: Admin > Access can give
  it back, and a person's own exception there is kept.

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
ACTIVITY = "insights_activity"
#: Who had Activity before.
BEFORE = ("PM", "Coordinator", "Viewer", "Contractor", "RegionalManager")
FEATURES = sa.table("features", *(sa.column(c) for c in ("key", "app", "label", "description", "levels", "sort_order")))
GRANTS = sa.table("role_feature_grants", *(sa.column(c) for c in ("role_id", "feature_key", "level")),
                  sa.column("hidden_in_menus", sa.Boolean))
OVERRIDES = sa.table("user_feature_overrides", sa.column("feature_key"))
ROLES = sa.table("roles", sa.column("id"), sa.column("name"))


def _grant(bind, names: tuple[str, ...], feature: str, level: str) -> None:
    for role_id in bind.execute(sa.select(ROLES.c.id).where(ROLES.c.name.in_(names))).scalars().all():
        bind.execute(sa.insert(GRANTS).values(
            role_id=role_id, feature_key=feature, level=level, hidden_in_menus=False))


def _take(bind, feature: str) -> None:
    bind.execute(sa.delete(GRANTS).where(GRANTS.c.feature_key == feature))


def _bump(bind) -> None:
    bind.execute(sa.text("UPDATE access_version SET version = version + 1"))


def upgrade() -> None:
    bind = op.get_bind()
    if bind.execute(sa.select(FEATURES.c.key).where(FEATURES.c.key == KEY)).first() is None:
        bind.execute(sa.insert(FEATURES).values(
            key=KEY, app="Insights", label="PO calculation",
            description="PO prices, the amount of new POs and contractor categories",
            levels="view,edit", sort_order=234))
    _take(bind, KEY)
    _grant(bind, ("Admin",), KEY, "edit")
    _take(bind, ACTIVITY)
    _grant(bind, ("Admin",), ACTIVITY, "view")
    _bump(bind)


def downgrade() -> None:
    bind = op.get_bind()
    _take(bind, ACTIVITY)
    _grant(bind, BEFORE, ACTIVITY, "view")
    _take(bind, KEY)
    bind.execute(sa.delete(OVERRIDES).where(OVERRIDES.c.feature_key == KEY))
    bind.execute(sa.delete(FEATURES).where(FEATURES.c.key == KEY))
    _bump(bind)
