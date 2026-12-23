"""A PIP for each coordinator: ``coordinator_pips``.

The PM gives every coordinator a number per stream and month; the Internal PIP
is their sum. Months before this keep the internal target they have. The
downgrade drops the table; the sums stay in ``acceptance_monthly_targets``.

Revision ID: a7c3e9d5b182
Revises: d8b1f4c6a2e9
Create Date: 2026-12-23
"""
import sqlalchemy as sa
from alembic import op

revision = "a7c3e9d5b182"
down_revision = "d8b1f4c6a2e9"
branch_labels = None
depends_on = None

TABLE = "coordinator_pips"


def upgrade() -> None:
    if sa.inspect(op.get_bind()).has_table(TABLE):
        return
    op.create_table(
        TABLE,
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("coordinator_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("stream", sa.String(20), nullable=False),
        sa.Column("shamsi_year", sa.Integer(), nullable=False),
        sa.Column("shamsi_month", sa.Integer(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("is_current", sa.Boolean(), nullable=False),
        sa.Column("count", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("asked_count", sa.Integer()),
        sa.Column("comment", sa.Text()),
        sa.Column("set_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("set_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("reminded_at", sa.DateTime(timezone=True)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("coordinator_id", "stream", "shamsi_year", "shamsi_month", "version",
                            name="uq_coordinator_pip_version"),
    )
    op.create_index("ix_coordinator_pips_period", TABLE, ["shamsi_year", "shamsi_month"])


def downgrade() -> None:
    if sa.inspect(op.get_bind()).has_table(TABLE):
        op.drop_table(TABLE)
