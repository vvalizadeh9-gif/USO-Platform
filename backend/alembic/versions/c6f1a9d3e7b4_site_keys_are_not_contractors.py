"""Contractors named after a site ("YZ01-New Site") are not companies.

An import read them from a wrong CPM column. They leave their sites, and are
deleted; one that a person or work in UEP still points to is only put away.
A site contractor that also does drive tests becomes a drive test contractor.

Revision ID: c6f1a9d3e7b4
Revises: b2e8d4f6a1c9
Create Date: 2026-12-26
"""
import logging
import re

import sqlalchemy as sa
from alembic import op

revision = "c6f1a9d3e7b4"
down_revision = "b2e8d4f6a1c9"
branch_labels = None
depends_on = None

log = logging.getLogger("alembic.runtime.migration")

SITE_COLUMNS = ("dt_sc_contractor_id", "site_contractor_id")
#: Everything else that points to a contractor.
KEEPERS = ("users", "assignments", "hc_assignments", "contractor_monthly_plans", "snapshot_contractor_completions")


def _is_site_key(name: str, codes: set[str], types: set[str]) -> bool:
    """A site ID, alone or before a separator. Sites erased since the import
    are known by the site type after it."""
    text = " ".join((name or "").split()).lower()
    if text in codes:
        return any(ch.isdigit() for ch in text)
    for cut in re.finditer(r"[\W_]+", text):
        head, tail = text[:cut.start()], text[cut.end():]
        if any(ch.isdigit() for ch in head) and (head in codes or (" " not in head and tail in types)):
            return True
    return False


def _lower(bind, sql: str) -> set[str]:
    return {" ".join(v.split()).lower() for v in bind.execute(sa.text(sql)).scalars() if v and v.strip()}


def upgrade() -> None:
    bind = op.get_bind()
    codes = _lower(bind, "SELECT site_code FROM sites")
    types = _lower(bind, "SELECT DISTINCT site_type FROM work_items")
    rows = bind.execute(sa.text("SELECT id, name FROM contractors")).all()
    wrong = [{"c": cid} for cid, name in rows if _is_site_key(name, codes, types)]
    if wrong:
        for column in SITE_COLUMNS:
            bind.execute(sa.text(f"UPDATE work_items SET {column} = NULL WHERE {column} = :c"), wrong)
        # The date CPM gave the wrong name; the next import writes it again.
        bind.execute(sa.text(
            "DELETE FROM assignments WHERE contractor_id = :c AND source = 'import' AND remarks = 'CPM import' "
            "AND NOT EXISTS (SELECT 1 FROM assignment_villages v WHERE v.assignment_id = assignments.id)"
        ), wrong)
        bind.execute(sa.text(
            "UPDATE contractors SET active = false, show_in_hc = false, show_in_dt = false, "
            "show_in_acceptance = false, show_in_plan = false WHERE id = :c"
        ), wrong)
        unused = " AND ".join(f"NOT EXISTS (SELECT 1 FROM {t} x WHERE x.contractor_id = contractors.id)" for t in KEEPERS)
        bind.execute(sa.text(f"DELETE FROM contractors WHERE id = :c AND {unused}"), wrong)
    log.info("%s contractors named after a site removed", len(wrong))
    bind.execute(sa.text(
        "UPDATE contractors SET type = 'drive_test' WHERE type = 'site' "
        "AND id IN (SELECT dt_sc_contractor_id FROM work_items WHERE dt_sc_contractor_id IS NOT NULL)"
    ))


def downgrade() -> None:
    """Nothing: the wrong names are never wanted back."""
