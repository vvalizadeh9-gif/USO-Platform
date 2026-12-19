"""UEP-64: keep CPM's ICT Status and CRA Status text on each village.

Status shows it as the reason a village is not approved yet, where UEP has no
category of its own. Filled by the next CPM import. Idempotent. Reversible.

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


def _present() -> set[str]:
    return {c["name"] for c in sa.inspect(op.get_bind()).get_columns("villages")}


def upgrade() -> None:
    missing = [name for name in COLUMNS if name not in _present()]
    if missing:
        with op.batch_alter_table("villages") as batch:
            for name in missing:
                batch.add_column(sa.Column(name, sa.String(60), nullable=True))


def downgrade() -> None:
    present = [name for name in COLUMNS if name in _present()]
    if present:
        with op.batch_alter_table("villages") as batch:
            for name in present:
                batch.drop_column(name)
