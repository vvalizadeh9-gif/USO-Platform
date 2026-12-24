"""Shared test helpers.

The important one is :func:`create_schema`. Tests build their database the same
way production does -- by running the Alembic migrations -- rather than by
calling ``Base.metadata.create_all()``. That is the whole point of the schema
consolidation: if the migrations are the only thing that builds a real database,
they must also be the only thing that builds the test database, or the tests
stop being evidence that a deploy will work.
"""
import os
import tempfile
from pathlib import Path

import pytest

# Mark this process as a development machine before anything imports the
# settings. Production refuses to start on the default JWT secret, the default
# admin password or a wildcard CORS list; the test suite deliberately uses all
# three, so it has to say what it is. pytest loads this file before it imports
# any test module, which is what makes setting it here early enough.
os.environ.setdefault("APP_ENV", "development")

# The hourly in-process jobs (UEP-25) stay off; tests call them directly.
os.environ.setdefault("UEP_DAILY_JOBS", "off")

# Session cookies are marked Secure, so the test client (on http://testserver)
# keeps them in its jar but never sends them back. Tests authenticate with the
# Bearer header built from the login response's cookie; the ones that exercise
# the cookie session itself use an https:// client. See test_session_cookies.py.
os.environ.setdefault("SESSION_COOKIE_SECURE", "true")

# Uploaded files are kept in the database (UEP-20). UPLOAD_DIR is pointed at a
# folder that does not exist, so any code path that still touched the disk
# would fail the suite rather than quietly write somewhere (statelessness).
os.environ["UPLOAD_DIR"] = str(Path(tempfile.gettempdir()) / "uep-no-uploads-dir-must-not-be-used")

# The suite runs on SQLite, which is quick and needs nothing installed. CI runs
# it once more on PostgreSQL, the database UEP really uses, with
# UEP_TEST_SUITE_URL. Every module names its own SQLite file before it imports
# the application; here that line is ignored, so the modules stay as they are.
if os.environ.get("UEP_TEST_SUITE_URL"):
    os.environ["DATABASE_URL"] = os.environ["UEP_TEST_SUITE_URL"]
    _set = type(os.environ).__setitem__

    def _keep_database_url(environ, key, value):
        if key != "DATABASE_URL":
            _set(environ, key, value)

    type(os.environ).__setitem__ = _keep_database_url

BACKEND_DIR = Path(__file__).resolve().parent.parent

# A small, synthetic CPM workbook lives in tests/fixtures/ and is committed to
# the repository, so the CPM tests run anywhere without needing real data.
# Point UEP_TEST_CPM_XLSX at a genuine workbook to run them against real data
# instead.
_BUNDLED_SAMPLE = BACKEND_DIR / "tests" / "fixtures" / "sample_cpm.xlsx"


def sample_cpm_path() -> str | None:
    """Return a path to a CPM workbook to import, or None if there isn't one.

    Returning None (rather than a path that does not exist) is what lets a test
    call ``pytest.skip`` correctly.
    """
    override = os.environ.get("UEP_TEST_CPM_XLSX")
    if override:
        return override if os.path.exists(override) else None
    if _BUNDLED_SAMPLE.exists():
        return str(_BUNDLED_SAMPLE)
    return None


@pytest.fixture(autouse=True)
def _fresh_count_cache():
    """Start every test with no remembered queue counts.

    The cache is emptied by commits made through a session, but a test module
    rebuilding the schema, or writing through a bare connection, does neither
    -- and user ids repeat from one module to the next, so a count remembered
    from the previous test could otherwise answer for this one.
    """
    from app.core import count_cache

    count_cache.clear()
    yield


@pytest.fixture(autouse=True)
def _fresh_access_cache():
    """Start every test with no cached feature grants (UEP-25).

    Each module rebuilds the schema and user ids repeat, so grants cached by
    the previous test must not answer for this one. Production re-reads them
    when ``access_version`` changes; a fresh schema can repeat a version."""
    from app.core import access

    access.invalidate()
    yield


@pytest.fixture(autouse=True)
def _ssv_not_required(request, monkeypatch):
    """UEP-52 makes an SSV report per village mandatory. The older drive-test
    tests are about other rules and send a date only, so the rule is off for
    them; test_dt_ssv.py turns it back on (marker ``ssv_required``)."""
    from app.services import dt_ssv
    from app.services.submissions import package, ready

    if not request.node.get_closest_marker("ssv_required"):
        monkeypatch.setattr(dt_ssv, "SSV_REQUIRED", False)
        # UEP-62: Ready = approved in UEP, and a batch needs SSVs with an ICT folder.
        monkeypatch.setattr(ready, "UEP_ONLY", False)
        monkeypatch.setattr(package, "SSV_REQUIRED", False)
    yield


@pytest.fixture
def captcha_on(monkeypatch):
    """Switch the login captcha back on for one test (UEP-26 turned it off).

    The captcha tests describe the behaviour that ``LOGIN_CAPTCHA_ENABLED=true``
    restores, so they run with it set."""
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "login_captcha_enabled", True)
    yield


def create_schema() -> None:
    """Drop everything and rebuild the schema by running the migrations.

    Runs against the engine the application itself is using, so it works with
    whatever throwaway SQLite file the calling test module configured.
    """
    from alembic import command
    from alembic.config import Config
    from sqlalchemy import inspect, text

    from app.core.database import engine

    # Start from nothing: previous modules in the same session share this engine.
    # Foreign-key enforcement is off for the wipe itself: a module that turned
    # it on (test_data_wipe.py) would otherwise refuse to drop a parent table
    # whose children SQLite still counts, and every later module would fail
    # to start. Dropping everything needs no integrity check.
    if engine.dialect.name == "sqlite":
        with engine.connect() as conn:
            conn.exec_driver_sql("PRAGMA foreign_keys=OFF")
            # What is in the file, not what the models imported so far name.
            for name in inspect(conn).get_table_names():
                conn.exec_driver_sql(f'DROP TABLE "{name}"')
            conn.commit()
    else:
        with engine.begin() as conn:
            conn.execute(text("DROP SCHEMA public CASCADE"))
            conn.execute(text("CREATE SCHEMA public"))
    with engine.begin() as conn:
        conn.execute(text("DROP TABLE IF EXISTS alembic_version"))

    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    with engine.begin() as conn:
        # Hand Alembic the live connection so migrations land on this engine
        # (and, for SQLite, this file) rather than on the URL in alembic.ini.
        cfg.attributes["connection"] = conn
        command.upgrade(cfg, "head")


def login_as_role(client, admin_token: str, role_name: str) -> dict:
    """Create a user with *role_name* if needed, sign in, return auth headers.

    Several workflow endpoints are deliberately closed to Admin -- the health
    check is assigned by a Coordinator or PM, and results are submitted by a PM
    or the subcontractor. That separation of duties is the intended design, so
    tests exercising those steps need a user who actually holds the role rather
    than reaching for the admin token.

    Reused across calls: signing in as an existing user is fine, and creating
    the same username twice would fail.
    """
    password = "Test-Role-Passw0rd"
    username = f"test_{role_name.lower()}"
    admin_headers = {"Authorization": f"Bearer {admin_token}"}

    roles = client.get("/api/v1/reference/roles", headers=admin_headers).json()
    role_id = next(r["id"] for r in roles if r["name"] == role_name)

    existing = client.get("/api/v1/admin/users", headers=admin_headers).json()
    if not any(u["username"] == username for u in existing):
        created = client.post(
            "/api/v1/admin/users",
            headers=admin_headers,
            json={
                "username": username,
                "password": password,
                "first_name": "Test", "family_name": role_name,
                "role_id": role_id,
                "sees_all_provinces": True,
                "province_ids": [],
            },
        )
        assert created.status_code == 201, created.text

    response = client.post(
        "/api/v1/auth/login", data=login_form(client, username, password)
    )
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.cookies['uep_session']}"}


def login_form(client, username: str = "admin", password: str = "Admin@12345") -> dict:
    """Build a login form payload, solving a fresh captcha challenge first."""
    challenge = client.get("/api/v1/auth/captcha").json()
    return {
        "username": username,
        "password": password,
        "captcha_token": challenge["token"],
        "captcha_answer": challenge["num1"] + challenge["num2"],
    }


def seed_plan(contractor_id: int, year: int, month: int, count: int, *,
              stream: str = "DT", status: str = "Approved") -> None:
    """Append one version of a contractor's plan, for any month."""
    from app.core.database import SessionLocal
    from app.models.monthly_plan import ContractorMonthlyPlan as Plan

    with SessionLocal() as db:
        old = db.query(Plan).filter_by(contractor_id=contractor_id, stream=stream,
                                       shamsi_year=year, shamsi_month=month).all()
        for p in old:
            p.is_current = False
        db.add(Plan(contractor_id=contractor_id, stream=stream, shamsi_year=year, shamsi_month=month,
                    version=len(old) + 1, is_current=True, committed_count=count, status=status))
        db.commit()
