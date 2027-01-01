"""UEP-98: a backup file to download from Admin.

* ``backup_files`` and ``backup_file_parts``: the file, encrypted, for a week.
* The feature ``backup_files`` (Change), for Admin only on day one.

Revision ID: a9c4e7b1d6f2
Revises: d7f3b9a5e2c8
Create Date: 2027-01-01
"""
import sqlalchemy as sa
from alembic import op

revision = "a9c4e7b1d6f2"
down_revision = "d7f3b9a5e2c8"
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


#: Children before parents. None has a foreign key outside this list
#: (app/models/backup_file.py says why).
TABLES = ("backup_file_restore_parts", "backup_file_restores", "backup_file_parts", "backup_files", "backup_file_keys")


def _moment(name: str, nullable: bool = False) -> sa.Column:
    return sa.Column(name, sa.DateTime(timezone=True), nullable=nullable)


def _number(name: str, kind=sa.Integer) -> sa.Column:
    return sa.Column(name, kind(), nullable=False)


def _words(name: str, length: int, nullable: bool = False) -> sa.Column:
    return sa.Column(name, sa.String(length), nullable=nullable)


def _columns(table: str) -> list[sa.Column]:
    parts = [sa.Column("number", sa.Integer(), primary_key=True), sa.Column("content", sa.LargeBinary(), nullable=False)]
    if table == "backup_file_parts":
        return [sa.Column("file_id", sa.Integer(), sa.ForeignKey("backup_files.id", ondelete="CASCADE"),
                          primary_key=True), *parts]
    if table == "backup_file_restore_parts":
        return [sa.Column("restore_id", sa.Integer(), sa.ForeignKey("backup_file_restores.id", ondelete="CASCADE"),
                          primary_key=True), *parts]
    own = {
        "backup_file_keys": lambda: [_words("salt", 64), _words("public", 64), _words("set_by", 255, True)],
        "backup_files": lambda: [
            _words("filename", 80), _words("status", 10), _number("size_bytes", sa.BigInteger),
            sa.Column("nightly", sa.Boolean(), nullable=False), _words("made_by", 255, True), _moment("made_at"),
            _moment("documents_until", True), _number("documents"), _moment("expires_at"),
            _moment("downloaded_at", True)],
        "backup_file_restores": lambda: [
            _words("filename", 255), _number("size_bytes", sa.BigInteger), _number("received_bytes", sa.BigInteger),
            _number("parts"), _words("status", 10), _words("message", 500, True), _moment("copy_of", True),
            _words("started_by", 255)],
    }
    return [sa.Column("id", sa.Integer(), primary_key=True), *own[table]()]


def upgrade() -> None:
    bind = op.get_bind()
    # A database first built from the models already has them, and so has one
    # where a copy from before this migration was put back.
    for table in reversed(TABLES):
        if not sa.inspect(bind).has_table(table):
            op.create_table(table, *_columns(table), *_stamps())
    if bind.execute(sa.select(FEATURES.c.key).where(FEATURES.c.key == KEY)).first() is None:
        bind.execute(sa.insert(FEATURES).values(
            key=KEY, app="Admin", label="Copies of UEP",
            description="Download the nightly copy of everything in UEP, and put one back", levels="edit", sort_order=415))
        for role_id in bind.execute(sa.select(ROLES.c.id).where(ROLES.c.name == "Admin")).scalars().all():
            bind.execute(sa.insert(GRANTS).values(role_id=role_id, feature_key=KEY, level="edit", hidden_in_menus=False))
    bind.execute(sa.text("UPDATE access_version SET version = version + 1"))


def downgrade() -> None:
    bind = op.get_bind()
    for table in (GRANTS, OVERRIDES):
        bind.execute(sa.delete(table).where(table.c.feature_key == KEY))
    bind.execute(sa.delete(FEATURES).where(FEATURES.c.key == KEY))
    for table in TABLES:
        op.drop_table(table)
