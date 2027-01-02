"""UEP-130: fixes that move straight to the next team, one file for a site in
the health check, and repeat drive tests.

* ``hc_fix_moves``: every owner a fix had, with the reason. It replaces the
  request columns of ``hc_remediations``. A request that still waits for the PM
  is carried out, as the new rule does; one that cannot move goes to the PM.
* ``hc_tasks.file_*``: the contractor's file for the whole site.
* ``repeat_drive_tests`` with its villages, ``work_items.repeat_test_open`` and
  ``villages.awaiting_test``.

Revision ID: b4d8f2a6c9e3
Revises: a9c4e7b1d6f2
Create Date: 2027-01-02
"""
from datetime import datetime, timedelta, timezone

import sqlalchemy as sa
from alembic import op

revision = "b4d8f2a6c9e3"
down_revision = "a9c4e7b1d6f2"
branch_labels = None
depends_on = None

FILE = (("file_sha256", sa.String(64)), ("file_path", sa.String(500)),
        ("file_name", sa.String(255)), ("file_size", sa.Integer()))
REQUEST = ("reroute_to_category_id", "reroute_reason", "reroute_by", "reroute_at")
OPEN = sa.text("closed_at IS NULL")
#: How long the PM has for a fix that a team could not place.
PM_DAYS = 3
DEFAULT_DAYS = 7


def _stamps() -> list[sa.Column]:
    return [sa.Column(name, sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)
            for name in ("created_at", "updated_at")]


def _moment(name: str, nullable: bool = True) -> sa.Column:
    return sa.Column(name, sa.DateTime(timezone=True), nullable=nullable)


def _ref(name: str, target: str, nullable: bool = True, **more) -> sa.Column:
    return sa.Column(name, sa.Integer(), sa.ForeignKey(target, **more), nullable=nullable)


def _tables() -> dict:
    return {
        "hc_fix_moves": lambda: [
            sa.Column("id", sa.Integer(), primary_key=True),
            _ref("hc_remediation_id", "hc_remediations.id", False, ondelete="CASCADE"),
            sa.Column("kind", sa.String(10), nullable=False),
            _ref("from_category_id", "problem_categories.id", False), _ref("from_role_id", "roles.id"),
            _ref("to_category_id", "problem_categories.id", False), _ref("to_role_id", "roles.id"),
            _moment("received_at", False), _moment("moved_at", False), _ref("moved_by", "users.id"),
            sa.Column("comment", sa.Text())],
        "repeat_drive_tests": lambda: [
            sa.Column("id", sa.Integer(), primary_key=True),
            _ref("work_item_id", "work_items.id", False, ondelete="CASCADE"),
            _moment("opened_at", False), sa.Column("villages_before", sa.Integer(), nullable=False),
            sa.Column("first_test_on", sa.Date()), _ref("first_contractor_id", "contractors.id"),
            _moment("closed_at"), sa.Column("second_test_on", sa.Date()),
            _ref("contractor_id", "contractors.id"), _ref("drive_test_id", "drive_tests.id")],
        "repeat_drive_test_villages": lambda: [
            sa.Column("repeat_id", sa.Integer(), sa.ForeignKey("repeat_drive_tests.id", ondelete="CASCADE"), primary_key=True),
            sa.Column("village_id", sa.Integer(), sa.ForeignKey("villages.id", ondelete="CASCADE"), primary_key=True),
            sa.Column("was_aghmari", sa.Boolean(), nullable=False)],
    }


#: table -> (index name, columns, options)
INDEXES = {
    "hc_fix_moves": [("ix_hc_fix_moves_hc_remediation_id", ["hc_remediation_id"], {}),
                     ("ix_hc_fix_moves_from_role_id", ["from_role_id"], {})],
    "repeat_drive_tests": [
        ("ix_repeat_drive_tests_work_item_id", ["work_item_id"], {}),
        ("uq_repeat_drive_test_open", ["work_item_id"],
         {"unique": True, "postgresql_where": OPEN, "sqlite_where": OPEN})],
}


def _columns(bind, table: str) -> set[str]:
    return {c["name"] for c in sa.inspect(bind).get_columns(table)}


def _add_missing(bind, table: str, columns: list[sa.Column]) -> None:
    have = _columns(bind, table)
    with op.batch_alter_table(table) as batch:
        for column in columns:
            if column.name not in have:
                batch.add_column(column)


def _carry_out_requests(bind) -> None:
    fixes = sa.Table("hc_remediations", sa.MetaData(), autoload_with=bind)
    moves = sa.Table("hc_fix_moves", sa.MetaData(), autoload_with=bind)
    categories = sa.Table("problem_categories", sa.MetaData(), autoload_with=bind)
    roles = sa.Table("roles", sa.MetaData(), autoload_with=bind)
    pm = bind.execute(sa.select(roles.c.id).where(roles.c.name == "PM")).scalar()
    known = {c.id: c for c in bind.execute(sa.select(categories))}
    now = datetime.now(timezone.utc)
    for fix in bind.execute(sa.select(fixes).where(fixes.c.closed_at.is_(None), fixes.c.reroute_to_category_id.isnot(None))).all():
        target = known.get(fix.reroute_to_category_id)
        clash = bind.execute(sa.select(fixes.c.id).where(
            fixes.c.hc_task_id == fix.hc_task_id, fixes.c.closed_at.is_(None), fixes.c.id != fix.id,
            fixes.c.problem_category_id == fix.reroute_to_category_id)).first()
        moves_on = target is not None and target.owner_role_id is not None and clash is None
        category = target.id if moves_on else fix.problem_category_id
        role = target.owner_role_id if moves_on else pm
        days = (target.sla_days or DEFAULT_DAYS) if moves_on else PM_DAYS
        bind.execute(moves.insert().values(
            hc_remediation_id=fix.id, kind="passed" if moves_on else "asked",
            from_category_id=fix.problem_category_id, from_role_id=fix.owner_role_id,
            to_category_id=category, to_role_id=role, received_at=fix.opened_at,
            moved_at=fix.reroute_at or now, moved_by=fix.reroute_by, comment=fix.reroute_reason))
        bind.execute(fixes.update().where(fixes.c.id == fix.id).values(
            problem_category_id=category, owner_role_id=role, opened_at=now, due_at=now + timedelta(days=days)))


def upgrade() -> None:
    bind = op.get_bind()
    for table, columns in _tables().items():
        if sa.inspect(bind).has_table(table):
            continue
        op.create_table(table, *columns(), *_stamps())
        for name, on, options in INDEXES.get(table, []):
            op.create_index(name, table, on, **options)
    _add_missing(bind, "hc_tasks", [sa.Column(name, kind) for name, kind in FILE])
    for table, name in (("work_items", "repeat_test_open"), ("villages", "awaiting_test")):
        if name not in _columns(bind, table):
            op.add_column(table, sa.Column(name, sa.Boolean(), server_default=sa.false(), nullable=False))
    if "reroute_to_category_id" in _columns(bind, "hc_remediations"):
        _carry_out_requests(bind)
        for name in REQUEST:
            _drop_request_column(bind, name)


def _drop_request_column(bind, name: str) -> None:
    if bind.dialect.name == "postgresql":
        op.drop_column("hc_remediations", name)
        return
    # SQLite refuses to drop a column that has a foreign key of its own.
    with op.batch_alter_table("hc_remediations", recreate="always") as batch:
        batch.drop_column(name)


def downgrade() -> None:
    op.add_column("hc_remediations", sa.Column("reroute_to_category_id", sa.Integer()))
    op.add_column("hc_remediations", sa.Column("reroute_reason", sa.Text()))
    op.add_column("hc_remediations", sa.Column("reroute_by", sa.Integer()))
    op.add_column("hc_remediations", sa.Column("reroute_at", sa.DateTime(timezone=True)))
    if op.get_bind().dialect.name == "postgresql":
        op.create_foreign_key(None, "hc_remediations", "problem_categories", ["reroute_to_category_id"], ["id"])
        op.create_foreign_key(None, "hc_remediations", "users", ["reroute_by"], ["id"])
    op.drop_column("villages", "awaiting_test")
    op.drop_column("work_items", "repeat_test_open")
    with op.batch_alter_table("hc_tasks") as batch:
        for name, _kind in FILE:
            batch.drop_column(name)
    for table in reversed(_tables()):
        op.drop_table(table)
