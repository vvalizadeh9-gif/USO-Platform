"""UEP-52: a drive test's SSV report belongs to one village.

``drive_test_evidence.village_id`` (nullable, indexed): the village an SSV
report is for. Files stored before UEP-52 keep it empty.

Idempotent: a column or index that exists is kept. Reversible.

Revision ID: a7e4d2c9b815
Revises: f5c2a9d7e3b1
Create Date: 2026-12-14
"""
import sqlalchemy as sa
from alembic import op

revision = "a7e4d2c9b815"
down_revision = "f5c2a9d7e3b1"
branch_labels = None
depends_on = None

TABLE, COLUMN, INDEX = "drive_test_evidence", "village_id", "ix_drive_test_evidence_village_id"


def upgrade() -> None:
    insp = sa.inspect(op.get_bind())
    if COLUMN not in {c["name"] for c in insp.get_columns(TABLE)}:
        with op.batch_alter_table(TABLE) as batch:  # batch: SQLite cannot ALTER in a foreign key
            batch.add_column(
                sa.Column(COLUMN, sa.Integer(), sa.ForeignKey("villages.id", ondelete="SET NULL", name="fk_drive_test_evidence_village_id"), nullable=True)
            )
    if INDEX not in {i["name"] for i in insp.get_indexes(TABLE)}:
        op.create_index(INDEX, TABLE, [COLUMN])


def downgrade() -> None:
    insp = sa.inspect(op.get_bind())
    if INDEX in {i["name"] for i in insp.get_indexes(TABLE)}:
        op.drop_index(INDEX, table_name=TABLE)
    if COLUMN in {c["name"] for c in insp.get_columns(TABLE)}:
        with op.batch_alter_table(TABLE) as batch:
            batch.drop_column(COLUMN)
