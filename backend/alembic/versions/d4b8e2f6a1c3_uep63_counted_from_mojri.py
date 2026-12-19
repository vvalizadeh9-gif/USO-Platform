"""UEP-63: "counted as sent to ICT" comes from the Mojri tracker.

Clears every flag the UEP-62 cut-over set on the first CPM import, and points
``villages.counted_as_sent_import_id`` at ``mojri_import_runs``. The next Mojri
import sets the flags again. Reversible (the flags stay cleared).

Revision ID: d4b8e2f6a1c3
Revises: c2f7a9e4d1b6
Create Date: 2026-12-19
"""
import sqlalchemy as sa
from alembic import op

revision = "d4b8e2f6a1c3"
down_revision = "c2f7a9e4d1b6"
branch_labels = None
depends_on = None

FK = "villages_counted_as_sent_import_id_fkey"


def _repoint(target: str) -> None:
    op.execute(sa.text("UPDATE villages SET counted_as_sent_import_id = NULL"))
    with op.batch_alter_table("villages") as batch:
        batch.drop_constraint(FK, type_="foreignkey")
        batch.create_foreign_key(FK, target, ["counted_as_sent_import_id"], ["id"])


def upgrade() -> None:
    _repoint("mojri_import_runs")


def downgrade() -> None:
    _repoint("cpm_import_batches")
