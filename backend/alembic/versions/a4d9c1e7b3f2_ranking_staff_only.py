"""Ranking is for PM, Coordinator and Viewer.

Contractors and regional managers no longer see Insights > Ranking. It stays a
setting: Admin > Access can give it back.

Revision ID: a4d9c1e7b3f2
Revises: f3c8e0a2b5d7
Create Date: 2026-12-25
"""
import sqlalchemy as sa
from alembic import op

revision = "a4d9c1e7b3f2"
down_revision = "f3c8e0a2b5d7"
branch_labels = None
depends_on = None

FEATURE = "insights_ranking"
ROLES = sa.table("roles", sa.column("id"), sa.column("name"))
GRANTS = sa.table("role_feature_grants", sa.column("role_id"), sa.column("feature_key"),
                  sa.column("level"), sa.column("hidden_in_menus", sa.Boolean))
LOSE = ("Contractor", "RegionalManager")


def _ids():
    return sa.select(ROLES.c.id).where(ROLES.c.name.in_(LOSE))


def upgrade() -> None:
    op.execute(GRANTS.delete().where(GRANTS.c.feature_key == FEATURE, GRANTS.c.role_id.in_(_ids())))


def downgrade() -> None:
    for role_id in op.get_bind().execute(_ids()).scalars().all():
        op.execute(GRANTS.delete().where(GRANTS.c.feature_key == FEATURE, GRANTS.c.role_id == role_id))
        op.execute(GRANTS.insert().values(role_id=role_id, feature_key=FEATURE, level="view", hidden_in_menus=False))
