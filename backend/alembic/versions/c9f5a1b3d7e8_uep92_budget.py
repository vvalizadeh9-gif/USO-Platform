"""UEP-92: the Budget page.

* ``budget_files``: the four source files, with their rows.
* Two features: ``insights_budget`` (See) and ``budget_sources`` (See, Change),
  for PM on day one.

Revision ID: c9f5a1b3d7e8
Revises: b8e4f0a2c6d7
Create Date: 2026-12-24
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "c9f5a1b3d7e8"
down_revision = "b8e4f0a2c6d7"
branch_labels = None
depends_on = None

TABLE = "budget_files"
FEATURES = sa.table("features", *(sa.column(c) for c in ("key", "app", "label", "description", "levels", "sort_order")))
GRANTS = sa.table("role_feature_grants", *(sa.column(c) for c in ("role_id", "feature_key", "level")),
                  sa.column("hidden_in_menus", sa.Boolean))
OVERRIDES = sa.table("user_feature_overrides", sa.column("feature_key"))
ROLES = sa.table("roles", sa.column("id"), sa.column("name"))

NEW = [
    ("insights_budget", "Insights", "Budget", "The allocated budget against assigned, used, accepted and depreciated", "view", 231),
    ("budget_sources", "Insights", "Budget sources", "The Excel files behind the Budget page", "view,edit", 232),
]
LEVEL = {"insights_budget": "view", "budget_sources": "edit"}


def upgrade() -> None:
    bind = op.get_bind()
    if not sa.inspect(bind).has_table(TABLE):
        op.create_table(
            TABLE,
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("source", sa.String(20), nullable=False),
            sa.Column("filename", sa.String(255), nullable=False),
            sa.Column("file_sha256", sa.String(64), nullable=False),
            sa.Column("row_count", sa.Integer(), nullable=False),
            sa.Column("summary", sa.String(200), nullable=False),
            sa.Column("rows", sa.JSON().with_variant(JSONB(), "postgresql"), nullable=False),
            sa.Column("uploaded_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("uploaded_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("taken_out_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("taken_out_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        )
        op.create_index("ix_budget_files_source", TABLE, ["source", "id"])

    have = set(bind.execute(sa.select(FEATURES.c.key)).scalars())
    roles = bind.execute(sa.select(ROLES.c.id).where(ROLES.c.name.in_(("PM",)))).scalars().all()
    for row in NEW:
        if row[0] in have:
            continue
        bind.execute(sa.insert(FEATURES).values(
            dict(zip(("key", "app", "label", "description", "levels", "sort_order"), row, strict=True))))
        for role_id in roles:
            bind.execute(sa.insert(GRANTS).values(
                role_id=role_id, feature_key=row[0], level=LEVEL[row[0]], hidden_in_menus=False))
    bind.execute(sa.text("UPDATE access_version SET version = version + 1"))


def downgrade() -> None:
    bind = op.get_bind()
    for table in (GRANTS, OVERRIDES):
        bind.execute(sa.delete(table).where(table.c.feature_key.in_(list(LEVEL))))
    bind.execute(sa.delete(FEATURES).where(FEATURES.c.key.in_(list(LEVEL))))
    op.drop_table(TABLE)
