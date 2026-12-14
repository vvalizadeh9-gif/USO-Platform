"""UEP-55: Rollout today.

* ``rollout_subscriptions``: who gets it by email every Monday (one row per user).
* Viewer no longer has the Drive test and Acceptance apps: its grants on
  ``submissions`` and ``acceptance_cases`` are removed (the access version is
  bumped so every pod re-reads them). Viewer keeps Insights.

Idempotent. Downgrade drops the table and gives Viewer the two grants back.

Revision ID: b8d3f1a6c7e2
Revises: a7e4d2c9b815
Create Date: 2026-12-14
"""
import sqlalchemy as sa
from alembic import op

revision = "b8d3f1a6c7e2"
down_revision = "a7e4d2c9b815"
branch_labels = None
depends_on = None

TABLE = "rollout_subscriptions"
FEATURES = ("submissions", "acceptance_cases")


def _viewer_id(bind):
    return bind.execute(sa.text("SELECT id FROM roles WHERE name = 'Viewer'")).scalar()


def upgrade() -> None:
    bind = op.get_bind()
    if TABLE not in sa.inspect(bind).get_table_names():
        op.create_table(
            TABLE,
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
            sa.Column("last_sent_on", sa.Date(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        )
    viewer = _viewer_id(bind)
    if viewer is not None:
        for key in FEATURES:
            bind.execute(sa.text("DELETE FROM role_feature_grants WHERE role_id = :r AND feature_key = :k"), {"r": viewer, "k": key})
        bind.execute(sa.text("UPDATE access_version SET version = version + 1"))


def downgrade() -> None:
    bind = op.get_bind()
    if TABLE in sa.inspect(bind).get_table_names():
        op.drop_table(TABLE)
    viewer = _viewer_id(bind)
    if viewer is not None:
        for key in FEATURES:
            if not bind.execute(sa.text("SELECT 1 FROM role_feature_grants WHERE role_id = :r AND feature_key = :k"), {"r": viewer, "k": key}).scalar():
                bind.execute(sa.text("INSERT INTO role_feature_grants (role_id, feature_key, level, hidden_in_menus) VALUES (:r, :k, 'view', :h)"), {"r": viewer, "k": key, "h": False})
        bind.execute(sa.text("UPDATE access_version SET version = version + 1"))
