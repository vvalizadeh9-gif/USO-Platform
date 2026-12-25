"""UEP-98: a backup file to download from Admin.

* ``backup_files`` and ``backup_file_parts``: the file, encrypted, for a week.
* The feature ``backup_files`` (Change), for Admin only on day one.

Revision ID: a9c4e7b1d6f2
Revises: f3c8e0a2b5d7
Create Date: 2026-12-25
"""
import sqlalchemy as sa
from alembic import op

revision = "a9c4e7b1d6f2"
down_revision = "f3c8e0a2b5d7"
branch_labels = None
depends_on = None

KEY = "backup_files"
FEATURES = sa.table("features", *(sa.column(c) for c in ("key", "app", "label", "description", "levels", "sort_order")))
GRANTS = sa.table("role_feature_grants", *(sa.column(c) for c in ("role_id", "feature_key", "level")),
                  sa.column("hidden_in_menus", sa.Boolean))
OVERRIDES = sa.table("user_feature_overrides", sa.column("feature_key"))
ROLES = sa.table("roles", sa.column("id"), sa.column("name"))


def _stamps() -> list[sa.Column]:
    return [sa.Column(name, sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)
            for name in ("created_at", "updated_at")]


def upgrade() -> None:
    bind = op.get_bind()
    # A database first built from the models already has them.
    if not sa.inspect(bind).has_table("backup_files"):
        op.create_table(
            "backup_files",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("filename", sa.String(80), nullable=False),
            sa.Column("status", sa.String(10), nullable=False),
            sa.Column("size_bytes", sa.BigInteger(), nullable=False),
            sa.Column("made_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("made_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("downloaded_at", sa.DateTime(timezone=True), nullable=True),
            *_stamps(),
        )
        op.create_table(
            "backup_file_parts",
            sa.Column("file_id", sa.Integer(), sa.ForeignKey("backup_files.id", ondelete="CASCADE"), primary_key=True),
            sa.Column("number", sa.Integer(), primary_key=True),
            sa.Column("content", sa.LargeBinary(), nullable=False),
            *_stamps(),
        )
    if bind.execute(sa.select(FEATURES.c.key).where(FEATURES.c.key == KEY)).first() is None:
        bind.execute(sa.insert(FEATURES).values(
            key=KEY, app="Admin", label="Backup files",
            description="Make and download a file with everything in UEP", levels="edit", sort_order=415))
        for role_id in bind.execute(sa.select(ROLES.c.id).where(ROLES.c.name == "Admin")).scalars().all():
            bind.execute(sa.insert(GRANTS).values(role_id=role_id, feature_key=KEY, level="edit", hidden_in_menus=False))
    bind.execute(sa.text("UPDATE access_version SET version = version + 1"))


def downgrade() -> None:
    bind = op.get_bind()
    for table in (GRANTS, OVERRIDES):
        bind.execute(sa.delete(table).where(table.c.feature_key == KEY))
    bind.execute(sa.delete(FEATURES).where(FEATURES.c.key == KEY))
    op.drop_table("backup_file_parts")
    op.drop_table("backup_files")
