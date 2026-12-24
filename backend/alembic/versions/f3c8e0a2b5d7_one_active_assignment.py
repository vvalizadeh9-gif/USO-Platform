"""One active drive test assignment per site.

Two people assigning one site at the same moment both succeeded, and two
contractors held it. The newest assignment is the one every page shows, so it
stays active where a site has more than one.

Revision ID: f3c8e0a2b5d7
Revises: e2b7d9f1a4c6
Create Date: 2026-12-24
"""
import sqlalchemy as sa
from alembic import op

revision = "f3c8e0a2b5d7"
down_revision = "e2b7d9f1a4c6"
branch_labels = None
depends_on = None

TABLE = "assignments"
NAME = "uq_assignments_one_active"


def _exists() -> bool:
    return NAME in {i["name"] for i in sa.inspect(op.get_bind()).get_indexes(TABLE)}


def upgrade() -> None:
    if _exists():
        return
    rows = sa.table(TABLE, sa.column("id"), sa.column("work_item_id"), sa.column("is_active", sa.Boolean))
    newest = sa.select(sa.func.max(rows.c.id)).where(rows.c.is_active).group_by(rows.c.work_item_id)
    op.execute(
        rows.update().where(rows.c.is_active, rows.c.id.not_in(newest)).values(is_active=False)
    )
    op.create_index(
        NAME, TABLE, ["work_item_id"], unique=True,
        postgresql_where=sa.text("is_active"), sqlite_where=sa.text("is_active"),
    )


def downgrade() -> None:
    if _exists():
        op.drop_index(NAME, table_name=TABLE)
