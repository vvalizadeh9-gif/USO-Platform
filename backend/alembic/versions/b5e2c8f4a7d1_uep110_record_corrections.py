"""UEP-110: Correct record.

* ``record_corrections``: who corrected a site, why, and the old and new values.
* ``cpm_kept_values``: the values UEP keeps instead of the CPM file's.

The downgrade drops both; the corrected values themselves stay.

Revision ID: b5e2c8f4a7d1
Revises: d4f7b1c9e6a2
Create Date: 2026-12-29
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "b5e2c8f4a7d1"
down_revision = "d4f7b1c9e6a2"
branch_labels = None
depends_on = None

CORRECTIONS = "record_corrections"
KEPT = "cpm_kept_values"


def _json() -> sa.types.TypeEngine:
    return sa.JSON().with_variant(postgresql.JSONB(), "postgresql")


def _stamps() -> list[sa.Column]:
    return [sa.Column(name, sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)
            for name in ("created_at", "updated_at")]


def upgrade() -> None:
    # A database that was built from the models before Alembic has both.
    inspector = sa.inspect(op.get_bind())
    if not inspector.has_table(CORRECTIONS):
        op.create_table(
            CORRECTIONS,
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("work_item_id", sa.Integer(), sa.ForeignKey("work_items.id"), nullable=False),
            sa.Column("corrected_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("corrected_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("reason", sa.Text(), nullable=False),
            sa.Column("changes", _json(), nullable=False),
            sa.Column("village_ids", _json(), nullable=False),
            *_stamps(),
        )
        op.create_index("ix_record_corrections_work_item", CORRECTIONS, ["work_item_id", "corrected_at"])
    if not inspector.has_table(KEPT):
        op.create_table(
            KEPT,
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("entity", sa.String(20), nullable=False),
            sa.Column("entity_id", sa.Integer(), nullable=False),
            sa.Column("field", sa.String(40), nullable=False),
            sa.Column("cpm_value", sa.Text(), nullable=True),
            *_stamps(),
            sa.UniqueConstraint("entity", "entity_id", "field", name="uq_cpm_kept_value"),
        )


def downgrade() -> None:
    op.drop_table(KEPT)
    op.drop_index("ix_record_corrections_work_item", table_name=CORRECTIONS)
    op.drop_table(CORRECTIONS)
