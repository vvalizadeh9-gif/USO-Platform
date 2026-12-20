"""UEP-70: remove the Month book. Its two snapshot tables are dropped.

The frozen months are deleted for good. Idempotent: a table that is gone is
skipped. Downgrade brings back the two tables, empty.

Revision ID: a7d3c1e9f4b2
Revises: e1a7c4b9d2f5
Create Date: 2026-12-20
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "a7d3c1e9f4b2"
down_revision = "e1a7c4b9d2f5"
branch_labels = None
depends_on = None

SNAPSHOTS = "month_book_snapshots"
HISTORY = "month_book_snapshot_history"
JSON_DOC = sa.JSON().with_variant(JSONB(), "postgresql")


def _stamps() -> list:
    return [sa.Column(n, sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)
            for n in ("created_at", "updated_at")]


def upgrade() -> None:
    insp = sa.inspect(op.get_bind())
    for table in (HISTORY, SNAPSHOTS):
        if insp.has_table(table):
            op.drop_table(table)


def downgrade() -> None:
    insp = sa.inspect(op.get_bind())
    if not insp.has_table(SNAPSHOTS):
        op.create_table(
            SNAPSHOTS,
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("shamsi_year", sa.Integer(), nullable=False),
            sa.Column("shamsi_month", sa.Integer(), nullable=False),
            sa.Column("scope_kind", sa.String(20), nullable=False, server_default="country"),
            sa.Column("scope_key", sa.String(120), nullable=True),
            sa.Column("frozen_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("payload", JSON_DOC, nullable=False),
            sa.Column("schema_version", sa.Integer(), nullable=False, server_default="1"),
            sa.Column("backfilled", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("note", sa.Text(), nullable=True),
            sa.Column("note_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("note_at", sa.DateTime(timezone=True), nullable=True),
            *_stamps(),
            sa.UniqueConstraint("shamsi_year", "shamsi_month", "scope_kind", "scope_key",
                                name="uq_month_book_month_scope"),
            sa.CheckConstraint("shamsi_month BETWEEN 1 AND 12", name="ck_month_book_month"),
        )
    if not insp.has_table(HISTORY):
        op.create_table(
            HISTORY,
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("snapshot_id", sa.Integer(),
                      sa.ForeignKey(f"{SNAPSHOTS}.id", ondelete="CASCADE"), nullable=False),
            sa.Column("frozen_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("payload", JSON_DOC, nullable=False),
            sa.Column("schema_version", sa.Integer(), nullable=False),
            sa.Column("backfilled", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("reason", sa.Text(), nullable=False),
            sa.Column("reopened_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("reopened_at", sa.DateTime(timezone=True), nullable=False),
            *_stamps(),
        )
        op.create_index("ix_month_book_history_snapshot", HISTORY, ["snapshot_id"])
