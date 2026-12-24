"""One open fix per team on a health check, not one ever.

A fix could not move to a team that had already closed a fix on the same
check: the unique rule counted closed fixes too, and the approval ended in a
server error. The rule now covers open fixes only.

Revision ID: d1a6c8e0f3b5
Revises: c9f5a1b3d7e8
Create Date: 2026-12-24
"""
import sqlalchemy as sa
from alembic import op

revision = "d1a6c8e0f3b5"
down_revision = "c9f5a1b3d7e8"
branch_labels = None
depends_on = None

TABLE = "hc_remediations"
OLD = "uq_hc_remediation_task_category"
NEW = "uq_hc_remediation_open_category"
COLUMNS = ["hc_task_id", "problem_category_id"]


def _names() -> set[str]:
    found = sa.inspect(op.get_bind())
    return {i["name"] for i in found.get_indexes(TABLE)} | {u["name"] for u in found.get_unique_constraints(TABLE)}


def upgrade() -> None:
    names = _names()
    if OLD in names:
        with op.batch_alter_table(TABLE) as batch:
            batch.drop_constraint(OLD, type_="unique")
    if NEW not in names:
        op.create_index(
            NEW, TABLE, COLUMNS, unique=True,
            postgresql_where=sa.text("closed_at IS NULL"),
            sqlite_where=sa.text("closed_at IS NULL"),
        )


def downgrade() -> None:
    """Fails, changing nothing, once a check holds two fixes of one team."""
    names = _names()
    if NEW in names:
        op.drop_index(NEW, table_name=TABLE)
    if OLD not in names:
        with op.batch_alter_table(TABLE) as batch:
            batch.create_unique_constraint(OLD, COLUMNS)
