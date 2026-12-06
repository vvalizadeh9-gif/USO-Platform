"""UEP-43b: indexes for the time columns Daybook filters on.

Daybook reads three domain records by *when* they happened, with no other
leading filter:

* ``ix_drive_tests_reviewed_at``      on ``drive_tests`` (coordinator_reviewed_at)
* ``ix_acc_sub_submitted_at``         on ``acceptance_submissions`` (submitted_at);
  ``ix_acc_sub_authority_submitted`` leads with the authority
* ``ix_acc_case_events_created_at``   on ``acceptance_case_events`` (created_at);
  ``ix_acceptance_case_events_case`` leads with the case

No data changes. Idempotent: an index that exists is skipped. Reversible.

Revision ID: d7a2c4e8b1f5
Revises: c5f1a9e3d207
Create Date: 2026-12-06
"""
import sqlalchemy as sa
from alembic import op

revision = "d7a2c4e8b1f5"
down_revision = "c5f1a9e3d207"
branch_labels = None
depends_on = None

INDEXES = (
    ("ix_drive_tests_reviewed_at", "drive_tests", "coordinator_reviewed_at"),
    ("ix_acc_sub_submitted_at", "acceptance_submissions", "submitted_at"),
    ("ix_acc_case_events_created_at", "acceptance_case_events", "created_at"),
)


def upgrade() -> None:
    insp = sa.inspect(op.get_bind())
    for name, table, column in INDEXES:
        if name not in {i["name"] for i in insp.get_indexes(table)}:
            op.create_index(name, table, [column])


def downgrade() -> None:
    insp = sa.inspect(op.get_bind())
    for name, table, _column in INDEXES:
        if name in {i["name"] for i in insp.get_indexes(table)}:
            op.drop_index(name, table_name=table)
