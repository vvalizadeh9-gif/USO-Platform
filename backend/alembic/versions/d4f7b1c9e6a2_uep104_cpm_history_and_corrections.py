"""UEP-104: the CPM history of ICT and CRA, and corrected results.

* ``cpm_acceptance_records``: what each CPM file said about a village.
* ``cpm_import_batches.acceptance_read_at``: NULL for a kept workbook whose
  ICT and CRA columns are still to be read into that history. The hourly job
  reads them (services/cpm_acceptance_history.py).
* ``acceptance_case_events``: the kind ``corrected``.

The downgrade turns corrections into comments; the CPM files stay.

Revision ID: d4f7b1c9e6a2
Revises: c6f1a9d3e7b4
Create Date: 2026-12-27
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "d4f7b1c9e6a2"
down_revision = "c6f1a9d3e7b4"
branch_labels = None
depends_on = None

RECORDS = "cpm_acceptance_records"
BATCHES = "cpm_import_batches"
EVENTS = "acceptance_case_events"
KIND_CHECK = "ck_acceptance_case_event_kind"
OLD_KINDS = ("created", "submitted", "approved", "rejected", "fixed", "comment", "basket_changed",
             "recovered", "recovery_returned")


def _set_kinds(kinds: tuple[str, ...]) -> None:
    """Replace the kind check. SQLite's batch copy leaves the old one behind."""
    allowed = ", ".join(f"'{k}'" for k in kinds)
    with op.batch_alter_table(EVENTS) as batch:
        if op.get_bind().dialect.name != "sqlite":
            batch.drop_constraint(KIND_CHECK, type_="check")
        batch.create_check_constraint(KIND_CHECK, f"kind IN ({allowed})")


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    # A database that was built from the models before Alembic has both.
    if not inspector.has_table(RECORDS):
        op.create_table(
            RECORDS,
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("village_id", sa.Integer(), sa.ForeignKey("villages.id"), nullable=False),
            sa.Column("authority", sa.String(10), nullable=False),
            sa.Column("import_batch_id", sa.Integer(), sa.ForeignKey("cpm_import_batches.id"), nullable=True),
            sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("status_text", sa.String(60), nullable=True),
            sa.Column("techs", sa.JSON().with_variant(postgresql.JSONB(), "postgresql"), nullable=False),
            sa.Column("decided", sa.Boolean(), nullable=False),
            sa.Column("letter_number", sa.String(120), nullable=True),
            sa.Column("letter_date", sa.Date(), nullable=True),
            sa.Column("comment", sa.Text(), nullable=True),
            sa.Column("fingerprint", sa.String(64), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        )
        op.create_index("ix_cpm_acc_village_authority", RECORDS, ["village_id", "authority", "recorded_at"])
        op.create_index("ix_cpm_acc_authority_recorded", RECORDS, ["authority", "recorded_at"])
        op.create_index("ix_cpm_acceptance_records_import_batch_id", RECORDS, ["import_batch_id"])
    if "acceptance_read_at" not in {c["name"] for c in inspector.get_columns(BATCHES)}:
        op.add_column(BATCHES, sa.Column("acceptance_read_at", sa.DateTime(timezone=True), nullable=True))
    _set_kinds((*OLD_KINDS, "corrected"))


def downgrade() -> None:
    op.execute(sa.text(f"UPDATE {EVENTS} SET kind = 'comment' WHERE kind = 'corrected'"))
    _set_kinds(OLD_KINDS)
    op.drop_column(BATCHES, "acceptance_read_at")
    op.drop_table(RECORDS)
