"""UEP-82's migration, up and down, on a database with open and closed cases.

SQLite always; PostgreSQL too where ``UEP_TEST_POSTGRES_URL`` is set (CI).
"""
import os
from datetime import date, datetime, timezone

import pytest
import sqlalchemy as sa

PG_URL = os.environ.get("UEP_TEST_POSTGRES_URL")
BEFORE, THIS = "a7d3c1e9f4b2", "c5e8b2d7f1a3"


@pytest.fixture(params=["sqlite", "postgresql"])
def engine(request, tmp_path):
    if request.param == "postgresql" and not PG_URL:
        pytest.skip("UEP_TEST_POSTGRES_URL not set")
    eng = sa.create_engine(PG_URL if request.param == "postgresql" else f"sqlite:///{tmp_path / 'uep82.db'}")
    if request.param == "postgresql":
        with eng.begin() as conn:
            conn.execute(sa.text("DROP SCHEMA public CASCADE"))
            conn.execute(sa.text("CREATE SCHEMA public"))
    yield eng
    eng.dispose()


def _migrate(engine, action: str, revision: str) -> None:
    from alembic import command
    from alembic.config import Config

    from tests.conftest import BACKEND_DIR

    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    with engine.begin() as conn:
        cfg.attributes["connection"] = conn
        getattr(command, action)(cfg, revision)


def _table(conn, name: str) -> sa.Table:
    return sa.Table(name, sa.MetaData(), autoload_with=conn)


def _add(conn, table: str, **values) -> int:
    return conn.execute(_table(conn, table).insert().values(**values)).inserted_primary_key[0]


def _seed_old_cases(engine) -> dict[str, int]:
    """One rejected case per old category, one with none, one approved."""
    ids = {}
    with engine.begin() as conn:
        province = _add(conn, "provinces", name="Old North")
        site = _add(conn, "sites", site_code="OLD-1", province_id=province)
        item = _add(conn, "work_items", site_id=site, site_type="Target", current_stage="DT Done")
        categories = conn.execute(sa.text(
            "SELECT id, code, basket_role FROM acceptance_rejection_categories ORDER BY id")).all()
        wanted = [(code, "rejected", cid, role) for cid, code, role in categories]
        for code, state, category, role in [*wanted, ("none", "rejected", None, None), ("done", "approved", None, None)]:
            village = _add(conn, "villages", work_item_id=item, village_code=f"O-{code}")
            ids[code] = _add(conn, "acceptance_cases", village_id=village, authority="ICT", state=state,
                             category_id=category, basket_role=role, state_since=date(2026, 11, 1), legacy=False)
    return ids


def _case(engine, case_id: int) -> dict:
    with engine.connect() as conn:
        cases = _table(conn, "acceptance_cases")
        return dict(conn.execute(sa.select(cases).where(cases.c.id == case_id)).mappings().one())


def test_old_open_cases_keep_their_owner_and_reason(engine):
    _migrate(engine, "upgrade", BEFORE)
    ids = _seed_old_cases(engine)
    before = {k: _case(engine, i) for k, i in ids.items()}

    _migrate(engine, "upgrade", THIS)
    for key, case_id in ids.items():
        after = _case(engine, case_id)
        assert after.pop("recovery_since") is None
        assert after == before[key], key
    with engine.connect() as conn:
        rows = conn.execute(sa.text(
            "SELECT code, authority, active FROM acceptance_rejection_categories")).all()
    assert all(not active for code, authority, active in rows if authority is None)
    assert sum(1 for _c, authority, active in rows if authority == "ICT" and active) == 7
    assert sum(1 for _c, authority, active in rows if authority == "CRA" and active) == 5


def test_down_and_up_again_lose_no_case(engine):
    _migrate(engine, "upgrade", BEFORE)
    ids = _seed_old_cases(engine)
    _migrate(engine, "upgrade", THIS)
    case_id = ids["none"]
    with engine.begin() as conn:
        reasons = dict(conn.execute(sa.text("SELECT code, id FROM acceptance_rejection_categories")).all())
        cases, events = _table(conn, "acceptance_cases"), _table(conn, "acceptance_case_events")
        now = datetime(2026, 12, 20, tzinfo=timezone.utc)
        conn.execute(cases.update().where(cases.c.id == case_id).values(
            category_id=reasons["ict_coverage"], basket_role="NwgPlanning", recovery_since=now))
        for kind in ("recovered", "recovery_returned"):
            conn.execute(events.insert().values(case_id=case_id, kind=kind, comment="x", created_at=now))

    _migrate(engine, "downgrade", BEFORE)
    old = _case(engine, case_id)
    assert old["state"] == "rejected" and old["basket_role"] == "NwgPlanning" and "recovery_since" not in old
    with engine.connect() as conn:
        role, active = conn.execute(sa.text(
            "SELECT basket_role, active FROM acceptance_rejection_categories WHERE id = :i"),
            {"i": old["category_id"]}).one()
        assert role == "NwgPlanning" and active
        assert {k for (k,) in conn.execute(sa.text("SELECT DISTINCT kind FROM acceptance_case_events"))} == {"comment"}
        assert conn.execute(sa.text("SELECT count(*) FROM acceptance_rejection_categories")).scalar() == 7

    _migrate(engine, "upgrade", "head")
    assert _case(engine, case_id)["basket_role"] == "NwgPlanning"
