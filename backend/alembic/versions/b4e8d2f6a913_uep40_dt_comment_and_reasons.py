"""UEP-40: the contractor's comment on a resent drive test, and Admin › Reasons.

* ``drive_tests.contractor_comment`` (TEXT, NULL): what the contractor changed
  when resending a sent-back drive test. No backfill.
* ``workflow_reasons``: the reasons people pick that were hard-coded until now,
  ``dt_send_back`` (Drive test › Tests, Send back) and ``validation_return``
  (ICT / CRA validation, Return). Seeded with today's lists in today's order;
  "Other" needs a note. Never deleted: ``active`` switches one off.
* Feature ``reasons`` (View, Edit): Admin edits, PM views.

Rejection categories keep their own table (``acceptance_rejection_categories``).

Idempotent: a column, table, row or grant that exists is skipped.
Reversible: the downgrade drops what the upgrade added.

Revision ID: b4e8d2f6a913
Revises: a6d3f1b8c724
Create Date: 2026-12-04
"""
import logging

import sqlalchemy as sa
from alembic import op

revision = "b4e8d2f6a913"
down_revision = "a6d3f1b8c724"
branch_labels = None
depends_on = None

log = logging.getLogger("alembic.runtime.migration")

KINDS = ("dt_send_back", "validation_return")
#: kind -> [(label, needs_note)], in today's order.
SEED = {
    "dt_send_back": [
        ("Route incomplete", False),
        ("Technology missing", False),
        ("Report quality", False),
        ("Wrong site", False),
        ("Measurements out of range", False),
    ],
    "validation_return": [
        ("Letter missing", False),
        ("Attachment missing", False),
        ("Wrong attachment", False),
        ("Other", True),
    ],
}

FEATURE_KEY = "reasons"
#: (key, app, label, description, levels, sort_order)
FEATURE = (
    FEATURE_KEY, "Admin", "Reasons",
    "Rejection categories, drive test send-back and validation return reasons", "view,edit", 345,
)
#: (role, level)
GRANTS = [("Admin", "edit"), ("PM", "view")]


def upgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    if "contractor_comment" not in {c["name"] for c in insp.get_columns("drive_tests")}:
        op.add_column("drive_tests", sa.Column("contractor_comment", sa.Text(), nullable=True))
    if not insp.has_table("workflow_reasons"):
        op.create_table(
            "workflow_reasons",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("kind", sa.String(30), nullable=False),
            sa.Column("label", sa.String(80), nullable=False),
            sa.Column("sort", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("needs_note", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.CheckConstraint("kind IN ('dt_send_back', 'validation_return')", name="ck_workflow_reasons_kind"),
        )
        op.create_index("ix_workflow_reasons_kind_sort", "workflow_reasons", ["kind", "sort"])
    seed_reasons(bind)
    seed_feature(bind)


def seed_reasons(bind) -> None:
    added = 0
    for kind, rows in SEED.items():
        for sort, (label, needs_note) in enumerate(rows, start=1):
            exists = bind.execute(sa.text(
                "SELECT 1 FROM workflow_reasons WHERE kind = :k AND label = :l"
            ), {"k": kind, "l": label}).first()
            if exists is None:
                bind.execute(sa.text(
                    "INSERT INTO workflow_reasons (kind, label, sort, active, needs_note) "
                    "VALUES (:k, :l, :s, :a, :n)"
                ), {"k": kind, "l": label, "s": sort * 10, "a": True, "n": needs_note})
                added += 1
    log.info("UEP-40: %s workflow reasons seeded", added)


def seed_feature(bind) -> None:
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
    if granted:
        bind.execute(sa.text("UPDATE access_version SET version = version + 1"))
    log.info("UEP-40: %s role grants seeded", granted)


def downgrade() -> None:
    bind = op.get_bind()
    bind.execute(sa.text("DELETE FROM role_feature_grants WHERE feature_key = :k"), {"k": FEATURE_KEY})
    bind.execute(sa.text("DELETE FROM user_feature_overrides WHERE feature_key = :k"), {"k": FEATURE_KEY})
    bind.execute(sa.text("DELETE FROM features WHERE key = :k"), {"k": FEATURE_KEY})
    bind.execute(sa.text("UPDATE access_version SET version = version + 1"))
    op.drop_index("ix_workflow_reasons_kind_sort", table_name="workflow_reasons")
    op.drop_table("workflow_reasons")
    with op.batch_alter_table("drive_tests") as batch:
        batch.drop_column("contractor_comment")
