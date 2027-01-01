"""UEP-124: User activity is for the PM alone.

The Viewer no longer sees Admin > User activity. It stays a setting:
Admin > Access can give it back. The access version is bumped so every pod
re-reads the grants.

Revision ID: c6e2a8f4d1b7
Revises: a9c4e7d2f5b8
Create Date: 2027-01-01
"""
import sqlalchemy as sa
from alembic import op

revision = "c6e2a8f4d1b7"
down_revision = "a9c4e7d2f5b8"
branch_labels = None
depends_on = None

FEATURE = "user_activity"
ROLES = sa.table("roles", sa.column("id"), sa.column("name"))
GRANTS = sa.table("role_feature_grants", sa.column("role_id"), sa.column("feature_key"),
                  sa.column("level"), sa.column("hidden_in_menus", sa.Boolean))
VERSION = sa.table("access_version", sa.column("version"))


def _ids():
    return sa.select(ROLES.c.id).where(ROLES.c.name == "Viewer")


def _take() -> None:
    op.execute(GRANTS.delete().where(GRANTS.c.feature_key == FEATURE, GRANTS.c.role_id.in_(_ids())))


def _bump() -> None:
    op.execute(VERSION.update().values(version=VERSION.c.version + 1))


def upgrade() -> None:
    _take()
    _bump()


def downgrade() -> None:
    _take()
    for role_id in op.get_bind().execute(_ids()).scalars().all():
        op.execute(GRANTS.insert().values(role_id=role_id, feature_key=FEATURE, level="view", hidden_in_menus=False))
    _bump()
