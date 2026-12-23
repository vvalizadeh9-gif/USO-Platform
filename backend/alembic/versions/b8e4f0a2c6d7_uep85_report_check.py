"""UEP-85: the Resolution 283 result of each drive test report.

* ``drive_test_reports``: checked reports that wait for their drive test to be
  sent, one for each village.
* ``drive_test_evidence.report_check``: the result kept with a sent report.
  Null on reports sent before this.

Revision ID: b8e4f0a2c6d7
Revises: a7d3e9f1b5c2
Create Date: 2026-12-23
"""
import sqlalchemy as sa
from alembic import op

revision = "b8e4f0a2c6d7"
down_revision = "a7d3e9f1b5c2"
branch_labels = None
depends_on = None

TABLE, EVIDENCE, COLUMN = "drive_test_reports", "drive_test_evidence", "report_check"


def _has_column(bind) -> bool:
    return COLUMN in {c["name"] for c in sa.inspect(bind).get_columns(EVIDENCE)}


def upgrade() -> None:
    bind = op.get_bind()
    if not _has_column(bind):
        op.add_column(EVIDENCE, sa.Column(COLUMN, sa.JSON(), nullable=True))
    if sa.inspect(bind).has_table(TABLE):
        return
    op.create_table(
        TABLE,
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("work_item_id", sa.Integer(), sa.ForeignKey("work_items.id", ondelete="CASCADE"), nullable=False),
        sa.Column("village_id", sa.Integer(), sa.ForeignKey("villages.id", ondelete="CASCADE"), nullable=False, unique=True),
        sa.Column("sha256", sa.String(64), nullable=False),
        sa.Column("stored_path", sa.String(500), nullable=False),
        sa.Column("original_filename", sa.String(255), nullable=False),
        sa.Column("content_type", sa.String(100), nullable=True),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("uploaded_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("uploaded_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(COLUMN, sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_drive_test_reports_work_item_id", TABLE, ["work_item_id"])


def downgrade() -> None:
    op.drop_table(TABLE)
    op.drop_column(EVIDENCE, COLUMN)
