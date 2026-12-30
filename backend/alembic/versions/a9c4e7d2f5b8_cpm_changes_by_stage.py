"""UEP-117: how far each site of a CPM comparison had come.

``cpm_comparison_sites`` is empty here. Files compared before this release read
the stage a site has today. The downgrade drops the table alone.

Revision ID: a9c4e7d2f5b8
Revises: d6a9f3c1e8b4
Create Date: 2026-12-30
"""
import sqlalchemy as sa
from alembic import op

revision = "a9c4e7d2f5b8"
down_revision = "d6a9f3c1e8b4"
branch_labels = None
depends_on = None

TABLE = "cpm_comparison_sites"


def upgrade() -> None:
    if sa.inspect(op.get_bind()).has_table(TABLE):  # built from the models, before migrations
        return
    op.create_table(
        TABLE,
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("comparison_id", sa.Integer(), sa.ForeignKey("cpm_comparisons.id", ondelete="CASCADE"), nullable=False),
        sa.Column("site_code", sa.String(80), nullable=False),
        sa.Column("site_type", sa.String(80), nullable=False),
        sa.Column("stage", sa.String(12), nullable=False),
        sa.Column("meaning", sa.Text(), nullable=True),
        *(sa.Column(name, sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)
          for name in ("created_at", "updated_at")),
        sa.UniqueConstraint("comparison_id", "site_code", "site_type", name="uq_cpm_comparison_site"),
    )


def downgrade() -> None:
    op.drop_table(TABLE)
