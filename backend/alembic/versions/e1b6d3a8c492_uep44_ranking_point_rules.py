"""UEP-44: ``ranking_point_rules``, the points each Ranking item is worth.

Seeded with the starting points (DT done +1, On time +1, ICT +2, CRA +2,
Both +5, Rejected -2), all switched on. Idempotent: a table that exists is
kept and a row that exists is not overwritten. Reversible.

Revision ID: e1b6d3a8c492
Revises: d7a2c4e8b1f5
Create Date: 2026-12-06
"""
import sqlalchemy as sa
from alembic import op

revision = "e1b6d3a8c492"
down_revision = "d7a2c4e8b1f5"
branch_labels = None
depends_on = None

TABLE = "ranking_point_rules"
SEED = (("dt", 1), ("ot", 1), ("ict", 2), ("cra", 2), ("both", 5), ("rej", -2))


def upgrade() -> None:
    bind = op.get_bind()
    if not sa.inspect(bind).has_table(TABLE):
        op.create_table(
            TABLE,
            sa.Column("item_key", sa.String(20), primary_key=True),
            sa.Column("points", sa.Integer(), nullable=False),
            sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("updated_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.CheckConstraint("points >= -10 AND points <= 20", name="ck_ranking_point_rules_points"),
        )
    have = {r[0] for r in bind.execute(sa.text(f"SELECT item_key FROM {TABLE}"))}
    rules = sa.table(TABLE, sa.column("item_key"), sa.column("points"), sa.column("enabled"))
    rows = [{"item_key": k, "points": p, "enabled": True} for k, p in SEED if k not in have]
    if rows:
        op.bulk_insert(rules, rows)


def downgrade() -> None:
    if sa.inspect(op.get_bind()).has_table(TABLE):
        op.drop_table(TABLE)
