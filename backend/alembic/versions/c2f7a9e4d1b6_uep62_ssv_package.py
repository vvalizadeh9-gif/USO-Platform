"""UEP-62: automatic SSV submission to ICT.

* ``villages.counted_as_sent_import_id``: the first CPM import's id on every
  village it found DT done (counted as already sent; no submission item).
* ``submission_package_links``: 7-day links to a batch's ICT package.

Idempotent. Reversible.

Revision ID: c2f7a9e4d1b6
Revises: b8d3f1a6c7e2
Create Date: 2026-12-17
"""
import sqlalchemy as sa
from alembic import op

revision = "c2f7a9e4d1b6"
down_revision = "b8d3f1a6c7e2"
branch_labels = None
depends_on = None

COLUMN, LINKS = "counted_as_sent_import_id", "submission_package_links"


def upgrade() -> None:
    insp = sa.inspect(op.get_bind())
    if COLUMN not in {c["name"] for c in insp.get_columns("villages")}:
        with op.batch_alter_table("villages") as batch:
            batch.add_column(sa.Column(COLUMN, sa.Integer(), sa.ForeignKey(
                # the name create_all gives it, so fresh and repaired databases match
                "cpm_import_batches.id", name="villages_counted_as_sent_import_id_fkey"), nullable=True))
    if LINKS not in insp.get_table_names():
        op.create_table(
            LINKS,
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("batch_id", sa.Integer(), sa.ForeignKey("submission_batches.id"), nullable=False, index=True),
            sa.Column("token", sa.String(64), nullable=False, unique=True),
            sa.Column("created_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        )


def downgrade() -> None:
    insp = sa.inspect(op.get_bind())
    if LINKS in insp.get_table_names():
        op.drop_table(LINKS)
    if COLUMN in {c["name"] for c in insp.get_columns("villages")}:
        with op.batch_alter_table("villages") as batch:
            batch.drop_column(COLUMN)
