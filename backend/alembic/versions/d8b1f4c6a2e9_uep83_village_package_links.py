"""UEP-83: a package link for chosen villages, not only for a whole batch.

* ``submission_package_links.batch_id`` becomes nullable.
* ``submission_package_link_villages``: the villages of such a link.

A link has a batch or villages, never both. Idempotent. The downgrade deletes
the village links first (they mean nothing without their villages), then makes
``batch_id`` required again.

Revision ID: d8b1f4c6a2e9
Revises: a7d3c1e9f4b2
Create Date: 2026-12-22
"""
import sqlalchemy as sa
from alembic import op

revision = "d8b1f4c6a2e9"
down_revision = "a7d3c1e9f4b2"
branch_labels = None
depends_on = None

LINKS, VILLAGES = "submission_package_links", "submission_package_link_villages"


def _batch_nullable(nullable: bool) -> None:
    with op.batch_alter_table(LINKS) as batch:
        batch.alter_column("batch_id", existing_type=sa.Integer(), nullable=nullable)


def upgrade() -> None:
    _batch_nullable(True)
    if sa.inspect(op.get_bind()).has_table(VILLAGES):
        return
    op.create_table(
        VILLAGES,
        sa.Column("link_id", sa.Integer(), sa.ForeignKey(f"{LINKS}.id", ondelete="CASCADE"),
                  primary_key=True),
        sa.Column("village_id", sa.Integer(), sa.ForeignKey("villages.id"), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index(f"ix_{VILLAGES}_village_id", VILLAGES, ["village_id"])


def downgrade() -> None:
    if sa.inspect(op.get_bind()).has_table(VILLAGES):
        op.drop_table(VILLAGES)
    op.execute(sa.text(f"DELETE FROM {LINKS} WHERE batch_id IS NULL"))
    _batch_nullable(False)
