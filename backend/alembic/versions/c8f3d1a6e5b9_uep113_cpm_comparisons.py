"""UEP-113: what each CPM file changed against the file before it.

* ``cpm_comparisons``, ``cpm_comparison_totals``, ``cpm_changes``: empty here.
  The hourly job fills them for the workbooks that are already kept
  (services/cpm_comparison/store.py).
* One feature, ``cpm_changes`` (See): Admin, PM and Coordinator on day one.

The downgrade drops the history; the CPM files stay.

Revision ID: c8f3d1a6e5b9
Revises: b5e2c8f4a7d1
Create Date: 2026-12-29
"""
import sqlalchemy as sa
from alembic import op

revision = "c8f3d1a6e5b9"
down_revision = "b5e2c8f4a7d1"
branch_labels = None
depends_on = None

COMPARISONS, TOTALS, CHANGES = "cpm_comparisons", "cpm_comparison_totals", "cpm_changes"
KEY = "cpm_changes"
FEATURE = {
    "key": KEY, "app": "Admin", "label": "What the CPM changed",
    "description": "Each CPM file against the one before it", "levels": "view", "sort_order": 374,
}
ROLES_WITH_IT = ("Admin", "PM", "Coordinator")

FEATURES = sa.table("features", *(sa.column(c) for c in FEATURE))
GRANTS = sa.table("role_feature_grants", *(sa.column(c) for c in ("role_id", "feature_key", "level")),
                  sa.column("hidden_in_menus", sa.Boolean))
OVERRIDES = sa.table("user_feature_overrides", sa.column("feature_key"))
ROLES = sa.table("roles", sa.column("id"), sa.column("name"))


def _stamps() -> list[sa.Column]:
    return [sa.Column(name, sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)
            for name in ("created_at", "updated_at")]


def _of_comparison() -> sa.Column:
    return sa.Column("comparison_id", sa.Integer(), sa.ForeignKey(f"{COMPARISONS}.id", ondelete="CASCADE"), nullable=False)


def _create_comparisons() -> None:
    op.create_table(
        COMPARISONS,
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("import_batch_id", sa.Integer(), nullable=True),
        sa.Column("filename", sa.String(255), nullable=False),
        sa.Column("source_sha256", sa.String(64), nullable=False),
        sa.Column("imported_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("imported_by", sa.String(255), nullable=True),
        sa.Column("previous_filename", sa.String(255), nullable=True),
        *_stamps(),
        sa.UniqueConstraint("import_batch_id", name="uq_cpm_comparison_batch"),
    )
    op.create_index("ix_cpm_comparisons_imported_at", COMPARISONS, ["imported_at"])


def _create_totals() -> None:
    op.create_table(
        TOTALS,
        sa.Column("id", sa.Integer(), primary_key=True),
        _of_comparison(),
        sa.Column("entity", sa.String(10), nullable=False),
        sa.Column("type", sa.String(80), nullable=False),
        sa.Column("province", sa.String(100), nullable=True),
        *(sa.Column(name, sa.Integer(), nullable=False)
          for name in ("before", "added", "removed", "moved_in", "moved_out", "now")),
        *_stamps(),
    )
    op.create_index("ix_cpm_comparison_totals_comparison", TOTALS, ["comparison_id"])


def _create_changes() -> None:
    op.create_table(
        CHANGES,
        sa.Column("id", sa.Integer(), primary_key=True),
        _of_comparison(),
        sa.Column("entity", sa.String(10), nullable=False),
        sa.Column("kind", sa.String(10), nullable=False),
        sa.Column("site_code", sa.String(80), nullable=False),
        sa.Column("site_type", sa.String(80), nullable=False),
        sa.Column("type", sa.String(80), nullable=False),
        sa.Column("province", sa.String(100), nullable=True),
        sa.Column("village_code", sa.String(50), nullable=True),
        sa.Column("village_name", sa.String(255), nullable=True),
        sa.Column("field", sa.String(30), nullable=True),
        sa.Column("old", sa.Text(), nullable=True),
        sa.Column("new", sa.Text(), nullable=True),
        sa.Column("note", sa.String(255), nullable=True),
        sa.Column("state", sa.String(12), nullable=False),
        sa.Column("change_request_id", sa.Integer(), nullable=True),
        *_stamps(),
    )
    for name, column in (("comparison", "comparison_id"), ("site", "site_code"),
                         ("village", "village_code"), ("request", "change_request_id")):
        op.create_index(f"ix_cpm_changes_{name}", CHANGES, [column])


def _add_feature() -> None:
    bind = op.get_bind()
    if bind.execute(sa.select(FEATURES.c.key).where(FEATURES.c.key == KEY)).first():
        return
    bind.execute(sa.insert(FEATURES).values(FEATURE))
    for role_id in bind.execute(sa.select(ROLES.c.id).where(ROLES.c.name.in_(ROLES_WITH_IT))).scalars().all():
        bind.execute(sa.insert(GRANTS).values(role_id=role_id, feature_key=KEY, level="view", hidden_in_menus=False))
    bind.execute(sa.text("UPDATE access_version SET version = version + 1"))


def upgrade() -> None:
    # A database that was built from the models before Alembic has the tables.
    has = sa.inspect(op.get_bind()).has_table
    for name, create in ((COMPARISONS, _create_comparisons), (TOTALS, _create_totals), (CHANGES, _create_changes)):
        if not has(name):
            create()
    _add_feature()


def downgrade() -> None:
    bind = op.get_bind()
    for table in (GRANTS, OVERRIDES):
        bind.execute(sa.delete(table).where(table.c.feature_key == KEY))
    bind.execute(sa.delete(FEATURES).where(FEATURES.c.key == KEY))
    for name in (CHANGES, TOTALS, COMPARISONS):
        op.drop_table(name)
