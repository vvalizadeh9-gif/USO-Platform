"""UEP-64: keep CPM's ICT Status and CRA Status text on each village.

Status shows it as the reason a village is not approved yet, where UEP has no
category of its own. Filled by the next CPM import. Reversible.

Revision ID: e1a7c4b9d2f5
Revises: d4b8e2f6a1c3
Create Date: 2026-12-19
"""
import sqlalchemy as sa
from alembic import op

revision = "e1a7c4b9d2f5"
down_revision = "d4b8e2f6a1c3"
branch_labels = None
depends_on = None

COLUMNS = ("cpm_ict_status", "cpm_cra_status")


def upgrade() -> None:
    with op.batch_alter_table("villages") as batch:
        for name in COLUMNS:
            batch.add_column(sa.Column(name, sa.String(60), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("villages") as batch:
        for name in COLUMNS:
            batch.drop_column(name)
