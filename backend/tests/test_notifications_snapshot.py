"""The notification bell, captured (UEP-43b).

Daybook shares its raw source queries with the bell
(``services/activity/sources.py``). The bell's behaviour must not change, so
this test freezes what it shows on the shared fixture -- for a PM, a
coordinator and both contractors -- *before* the queries were moved, and
compares it after. If the shared queries ever change what the bell shows,
this is the test that says so.

To re-record after an intended change to the bell:
    UEP_WRITE_GOLDEN=1 pytest tests/test_notifications_snapshot.py
"""
import json
import os
import sys
from pathlib import Path

import pytest

os.environ["DATABASE_URL"] = "sqlite:////tmp/uep_bell_snapshot_pytest.db"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402

from app.core.database import SessionLocal  # noqa: E402
from tests import activity_fixture as fx  # noqa: E402
from tests.conftest import create_schema, login_as_role  # noqa: E402

DB_FILE = "/tmp/uep_bell_snapshot_pytest.db"
GOLDEN = Path(__file__).parent / "fixtures" / "bell_snapshot.json"
WHO = ("test_pm", "test_coordinator", "db_alpha", "db_beta")


@pytest.fixture(scope="module")
def world():
    if os.path.exists(DB_FILE):
        os.remove(DB_FILE)
    create_schema()
    from app.main import app

    with TestClient(app) as client:
        admin_h = fx.admin(client)
        token = admin_h["Authorization"].split()[1]
        login_as_role(client, token, "PM")
        login_as_role(client, token, "Coordinator")
        ids = fx.make_contractors()
        fx.contractor_account(client, admin_h, ids["alpha"], "db_alpha")
        fx.contractor_account(client, admin_h, ids["beta"], "db_beta")
        yield fx.seed(ids)


def _bell(username: str) -> list[dict]:
    from app.models.reference import User
    from app.services.notifications import feed

    db = SessionLocal()
    try:
        user = db.query(User).filter(User.username == username).one()
        return [i.out() for i in feed.items(db, user, now=fx.NOW)]
    finally:
        db.close()


def test_the_bell_is_unchanged_by_the_shared_queries(world):
    current = {name: _bell(name) for name in WHO}
    if os.environ.get("UEP_WRITE_GOLDEN"):
        GOLDEN.parent.mkdir(exist_ok=True)
        GOLDEN.write_text(json.dumps(current, indent=1, ensure_ascii=False, sort_keys=True) + "\n",
                          encoding="utf-8", newline="\n")
    expected = json.loads(GOLDEN.read_text(encoding="utf-8"))
    assert current == expected
    # The snapshot is not vacuous: each audience hears something.
    assert all(current[name] for name in WHO)
