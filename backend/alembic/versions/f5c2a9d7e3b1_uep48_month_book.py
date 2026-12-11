"""UEP-48: Month book snapshots, the User activity feature, and the sign-in index.

* ``month_book_snapshots``: one row per Shamsi month and scope, frozen at the
  month's end; unique on (year, month, scope_kind, scope_key).
* ``month_book_snapshot_history``: the payload a reopen replaced.
* ``ix_audit_logs_action_created`` on ``audit_logs (action, created_at)``, for
  User activity's sign-in counts.
* Feature ``user_activity`` (Admin > User activity), view for PM and Viewer.
* Feature ``acceptance_baskets`` is relabelled as retired. The row and its
  grants stay, so nothing that reads them breaks.

Idempotent: a table, index, row or grant that exists is kept. Reversible.

Revision ID: f5c2a9d7e3b1
Revises: e1b6d3a8c492
Create Date: 2026-12-11
"""
import logging

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "f5c2a9d7e3b1"
down_revision = "e1b6d3a8c492"
branch_labels = None
depends_on = None

log = logging.getLogger("alembic.uep48")

SNAPSHOTS = "month_book_snapshots"
HISTORY = "month_book_snapshot_history"
INDEX = "ix_audit_logs_action_created"
JSON_DOC = sa.JSON().with_variant(JSONB(), "postgresql")

FEATURE_KEY = "user_activity"
#: (key, app, label, description, levels, sort_order)
FEATURE = (FEATURE_KEY, "Admin", "User activity",
           "Who signed in and what they did, by day", "view", 395)
GRANTS = [("PM", "view"), ("Viewer", "view")]

BASKETS_KEY = "acceptance_baskets"
BASKETS_LABEL = ("Acceptance baskets (retired)",
                 "Retired in UEP-48: the page is gone; kept so existing grants load")
BASKETS_OLD = ("Acceptance baskets", "Who holds each acceptance case, and for how long")


def _stamps() -> list:
    return [
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    ]


def upgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    if not insp.has_table(SNAPSHOTS):
        op.create_table(
            SNAPSHOTS,
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("shamsi_year", sa.Integer(), nullable=False),
            sa.Column("shamsi_month", sa.Integer(), nullable=False),
            sa.Column("scope_kind", sa.String(20), nullable=False, server_default="country"),
            sa.Column("scope_key", sa.String(120), nullable=True),
            sa.Column("frozen_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("payload", JSON_DOC, nullable=False),
            sa.Column("schema_version", sa.Integer(), nullable=False, server_default="1"),
            sa.Column("backfilled", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("note", sa.Text(), nullable=True),
            sa.Column("note_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("note_at", sa.DateTime(timezone=True), nullable=True),
            *_stamps(),
            sa.UniqueConstraint("shamsi_year", "shamsi_month", "scope_kind", "scope_key",
                                name="uq_month_book_month_scope"),
            sa.CheckConstraint("shamsi_month BETWEEN 1 AND 12", name="ck_month_book_month"),
        )
    if not insp.has_table(HISTORY):
        op.create_table(
            HISTORY,
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("snapshot_id", sa.Integer(),
                      sa.ForeignKey(f"{SNAPSHOTS}.id", ondelete="CASCADE"), nullable=False),
            sa.Column("frozen_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("payload", JSON_DOC, nullable=False),
            sa.Column("schema_version", sa.Integer(), nullable=False),
            sa.Column("backfilled", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("reason", sa.Text(), nullable=False),
            sa.Column("reopened_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("reopened_at", sa.DateTime(timezone=True), nullable=False),
            *_stamps(),
        )
        op.create_index("ix_month_book_history_snapshot", HISTORY, ["snapshot_id"])
    if INDEX not in {i["name"] for i in insp.get_indexes("audit_logs")}:
        op.create_index(INDEX, "audit_logs", ["action", "created_at"])
    _seed_feature(bind)
    _label_baskets(bind, *BASKETS_LABEL)


def _seed_feature(bind) -> None:
    key, app, label, description, levels, order = FEATURE
    if bind.execute(sa.text("SELECT 1 FROM features WHERE key = :k"), {"k": key}).first() is None:
        bind.execute(sa.text(
            "INSERT INTO features (key, app, label, description, levels, sort_order) "
            "VALUES (:k, :a, :l, :d, :v, :o)"
        ), {"k": key, "a": app, "l": label, "d": description, "v": levels, "o": order})
    granted = 0
    for role, level in GRANTS:
        role_id = bind.execute(sa.text("SELECT id FROM roles WHERE name = :n"), {"n": role}).scalar()
        if role_id is None:
            continue
        exists = bind.execute(sa.text(
            "SELECT 1 FROM role_feature_grants WHERE role_id = :r AND feature_key = :k"
        ), {"r": role_id, "k": key}).first()
        if exists is None:
            bind.execute(sa.text(
                "INSERT INTO role_feature_grants (role_id, feature_key, level, hidden_in_menus) "
                "VALUES (:r, :k, :l, :h)"
            ), {"r": role_id, "k": key, "l": level, "h": False})
            granted += 1
    bind.execute(sa.text("UPDATE access_version SET version = version + 1"))
    log.info("UEP-48: %s role grants seeded for user_activity", granted)


def _label_baskets(bind, label: str, description: str) -> None:
    bind.execute(sa.text("UPDATE features SET label = :l, description = :d WHERE key = :k"),
                 {"l": label, "d": description, "k": BASKETS_KEY})


def downgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    _label_baskets(bind, *BASKETS_OLD)
    for table in ("role_feature_grants", "user_feature_overrides"):
        bind.execute(sa.text(f"DELETE FROM {table} WHERE feature_key = :k"), {"k": FEATURE_KEY})
    bind.execute(sa.text("DELETE FROM features WHERE key = :k"), {"k": FEATURE_KEY})
    bind.execute(sa.text("UPDATE access_version SET version = version + 1"))
    if INDEX in {i["name"] for i in insp.get_indexes("audit_logs")}:
        op.drop_index(INDEX, table_name="audit_logs")
    if insp.has_table(HISTORY):
        op.drop_table(HISTORY)
    if insp.has_table(SNAPSHOTS):
        op.drop_table(SNAPSHOTS)
