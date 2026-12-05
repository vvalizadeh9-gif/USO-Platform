"""UEP-41: notification read state, and the filings history index.

* ``users.notifications_read_all_at`` (TIMESTAMPTZ, NULL): "Mark all as read".
* ``notification_reads`` (user_id, item_key, read_at), unique on
  (user_id, item_key): items opened since. The feed itself is derived and
  stores nothing.
* ``ix_acc_sub_authority_submitted`` on ``acceptance_submissions``
  (authority, submitted_at): Filing's History tab. (village_id, authority) is
  already covered by ``ix_acc_sub_village_authority_round``.

Idempotent: a column, table or index that exists is skipped.
Reversible: the downgrade drops what the upgrade added.

Revision ID: c5f1a9e3d207
Revises: b4e8d2f6a913
Create Date: 2026-12-04
"""
import sqlalchemy as sa
from alembic import op

revision = "c5f1a9e3d207"
down_revision = "b4e8d2f6a913"
branch_labels = None
depends_on = None

INDEX = "ix_acc_sub_authority_submitted"
TABLE = "notification_reads"


def _indexes(insp, table: str) -> set[str]:
    return {i["name"] for i in insp.get_indexes(table)}


def upgrade() -> None:
    insp = sa.inspect(op.get_bind())
    if "notifications_read_all_at" not in {c["name"] for c in insp.get_columns("users")}:
        op.add_column("users", sa.Column("notifications_read_all_at", sa.DateTime(timezone=True), nullable=True))
    if not insp.has_table(TABLE):
        op.create_table(
            TABLE,
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("item_key", sa.String(80), nullable=False),
            sa.Column("read_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.UniqueConstraint("user_id", "item_key", name="uq_notification_reads_user_item"),
        )
    if INDEX not in _indexes(insp, "acceptance_submissions"):
        op.create_index(INDEX, "acceptance_submissions", ["authority", "submitted_at"])


def downgrade() -> None:
    insp = sa.inspect(op.get_bind())
    if INDEX in _indexes(insp, "acceptance_submissions"):
        op.drop_index(INDEX, table_name="acceptance_submissions")
    if insp.has_table(TABLE):
        op.drop_table(TABLE)
    if "notifications_read_all_at" in {c["name"] for c in insp.get_columns("users")}:
        op.drop_column("users", "notifications_read_all_at")
