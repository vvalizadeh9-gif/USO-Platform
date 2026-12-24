"""What the nightly backup says about itself, and the problems emailed.

``backup_confirmations`` gets three facts scripts/backup.sh records, and
``system_alerts`` remembers which problem the admins already know about.

Revision ID: e2b7d9f1a4c6
Revises: d1a6c8e0f3b5
Create Date: 2026-12-24
"""
import sqlalchemy as sa
from alembic import op

revision = "e2b7d9f1a4c6"
down_revision = "d1a6c8e0f3b5"
branch_labels = None
depends_on = None


TABLE = "backup_confirmations"
FACTS = (
    ("automatic", {"nullable": False, "server_default": sa.text("false")}),
    ("offsite", {"nullable": True}),
    ("restore_tested", {"nullable": True}),
)


def upgrade() -> None:
    # A database first built from the models already has these.
    found = sa.inspect(op.get_bind())
    have = {c["name"] for c in found.get_columns(TABLE)}
    for name, options in FACTS:
        if name not in have:
            op.add_column(TABLE, sa.Column(name, sa.Boolean(), **options))
    if found.has_table("system_alerts"):
        return
    op.create_table(
        "system_alerts",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("key", sa.String(40), nullable=False),
        sa.Column("message", sa.String(500), nullable=False),
        sa.Column("opened_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("closed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_system_alerts_key", "system_alerts", ["key"])


def downgrade() -> None:
    op.drop_table("system_alerts")
    for name, _ in reversed(FACTS):
        op.drop_column(TABLE, name)
