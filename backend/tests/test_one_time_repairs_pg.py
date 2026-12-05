"""The production upgrade that crashed (UEP-42), on a real PostgreSQL.

A database at ``d2b8f4a6c1e3`` holding an approved in-app drive test is started
the way a pod starts it: ``python -m app.scripts.migrate_with_lock``. Skipped
unless ``UEP_TEST_POSTGRES_URL`` is set (CI sets it).

WARNING: the database named in that URL is emptied by these tests.
"""
import os
import subprocess
import sys
from datetime import date, datetime, timezone

import pytest
import sqlalchemy as sa

from tests.conftest import BACKEND_DIR
from tests.test_migrations import _upgrade, _wipe

PG_URL = os.environ.get("UEP_TEST_POSTGRES_URL")
pytestmark = pytest.mark.skipif(not PG_URL, reason="UEP_TEST_POSTGRES_URL not set")


@pytest.fixture
def engine():
    eng = sa.create_engine(PG_URL)
    _wipe(eng)
    yield eng
    _wipe(eng)
    eng.dispose()


def _seed_approved_drive_test(engine) -> None:
    """Rows at the old schema, by reflection: the ORM is ahead of it."""
    md = sa.MetaData()
    md.reflect(engine)
    now = datetime.now(timezone.utc)

    def add(conn, table, **values):
        t = md.tables[table]
        for col in t.columns:
            if col.name in values or col.nullable or col.server_default or col.primary_key:
                continue
            kind = col.type.python_type
            values[col.name] = {bool: True, str: "x", dict: {}, list: [],
                                date: date.today(), datetime: now}.get(kind, 0)
        return conn.execute(t.insert().values(**values).returning(t.c.id)).scalar()

    with engine.begin() as c:
        province = add(c, "provinces", name="P42")
        contractor = add(c, "contractors", name="C42", type="drive_test")
        site = add(c, "sites", site_code="S42", province_id=province)
        wi = add(c, "work_items", site_id=site, site_type="Target",
                 requested_technology="2G/4G", last_stage="راه_اندازی_دائم",
                 current_stage="Assigned", dt_status="Done")
        add(c, "villages", work_item_id=wi, village_code="V42", village_name="v",
            target_classification="هدف")
        add(c, "assignments", work_item_id=wi, assignment_type="official",
            contractor_id=contractor, is_active=True, assigned_at=now)
        add(c, "drive_tests", work_item_id=wi, status="Approved", is_active=True,
            source="app", execution_date=date.today(), submitted_at=now,
            coordinator_reviewed_at=now)


def _start() -> subprocess.Popen:
    env = {**os.environ, "DATABASE_URL": PG_URL, "APP_ENV": "development",
           "PYTHONIOENCODING": "utf-8"}
    return subprocess.Popen(
        [sys.executable, "-m", "app.scripts.migrate_with_lock"], cwd=BACKEND_DIR, env=env,
        stdout=subprocess.PIPE, stderr=subprocess.STDOUT, encoding="utf-8",
    )


def _finish(process: subprocess.Popen) -> str:
    out, _ = process.communicate(timeout=300)
    assert process.returncode == 0, out
    return out


def _state(engine) -> tuple:
    with engine.connect() as c:
        return tuple(c.execute(sa.text(query)).scalar() for query in (
            "SELECT count(*) FROM audit_logs WHERE reason = 'UEP-34 repair: run'",
            "SELECT count(*) FROM audit_logs",
            "SELECT count(*) FROM acceptance_cases",
            "SELECT dt_sc_contractor_id FROM work_items LIMIT 1",
        ))


def test_the_production_upgrade_repairs_once(engine):
    _upgrade(engine, "d2b8f4a6c1e3")
    _seed_approved_drive_test(engine)

    assert "UEP-34 repair: sites=1, fixed=1, created=2" in _finish(_start())
    after = _state(engine)
    assert after[0] == 1 and after[2] == 2 and after[3] is not None

    assert "UEP-34 repair: already done" in _finish(_start())
    assert _state(engine) == after


def test_an_empty_database_has_nothing_to_repair(engine):
    assert "UEP-34 repair: nothing to do" in _finish(_start())
    assert _state(engine)[0] == 0


def test_two_starts_at_once_repair_once(engine):
    _upgrade(engine, "d2b8f4a6c1e3")
    _seed_approved_drive_test(engine)

    first, second = _start(), _start()
    outputs = _finish(first) + _finish(second)

    assert outputs.count("UEP-34 repair: sites=1") == 1
    assert outputs.count("UEP-34 repair: already done") == 1
    assert _state(engine)[0] == 1
