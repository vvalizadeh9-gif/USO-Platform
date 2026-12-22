"""UEP-72: changing a password from the sign-in page, with no session.

``POST /auth/change-password`` starts no session, ends the old ones, shares the
sign-in lockout in both directions, gives one answer for an unknown username
and a wrong password, and leaves a row in the audit log for every outcome.

Run with:  cd backend && pytest tests/test_change_password_public.py -q
"""
import os
import sys

import pytest

os.environ["DATABASE_URL"] = "sqlite:////tmp/uep_change_password_public_pytest.db"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402

from app.core import audit_actions  # noqa: E402
from app.core.config import get_settings  # noqa: E402
from app.core.rate_limit import login_rate_limiter  # noqa: E402
from tests.conftest import create_schema, login_form  # noqa: E402

CHANGE = "/api/v1/auth/change-password"
LOGIN = "/api/v1/auth/login"
PASSWORD = "an old quiet harbour"
NEW_PASSWORD = "a new windy mountain"


@pytest.fixture(scope="module")
def client():
    create_schema()
    from app.main import app

    with TestClient(app) as c:
        yield c


@pytest.fixture
def db(client):
    from app.core.database import SessionLocal

    session = SessionLocal()
    yield session
    session.close()


@pytest.fixture(autouse=True)
def _clear_rate_limiter(db):
    login_rate_limiter.reset(db)
    yield
    login_rate_limiter.reset(db)


@pytest.fixture
def make_user(client):
    """Create a Viewer with ``PASSWORD`` and return the username."""
    signed_in = client.post(LOGIN, data=login_form(client))
    headers = {"Authorization": f"Bearer {signed_in.cookies['uep_session']}"}
    roles = client.get("/api/v1/reference/roles", headers=headers).json()
    role_id = next(r["id"] for r in roles if r["name"] == "Viewer")

    def _make(username: str) -> str:
        created = client.post("/api/v1/admin/users", headers=headers, json={
            "username": username, "password": PASSWORD,
            "first_name": "Change", "family_name": "Test",
            "role_id": role_id, "sees_all_provinces": True, "province_ids": [],
        })
        assert created.status_code == 201, created.text
        return username

    return _make


def _change(client, username, current=PASSWORD, new=NEW_PASSWORD, **extra):
    return client.post(CHANGE, json={
        "username": username, "current_password": current, "new_password": new, **extra,
    })


def _login(client, username, password):
    return client.post(LOGIN, data={"username": username, "password": password})


def _user(db, username):
    from app.models.reference import User

    db.expire_all()
    return db.query(User).filter(User.username == username).one()


def _audit(db, username):
    """This username's PASSWORD_CHANGED rows, oldest first."""
    from app.models.acceptance import AuditLog
    from app.models.reference import User

    db.expire_all()
    user = db.query(User).filter(User.username == username).one_or_none()
    rows = (
        db.query(AuditLog)
        .filter(AuditLog.action == audit_actions.PASSWORD_CHANGED)
        .order_by(AuditLog.id)
        .all()
    )
    return [
        r for r in rows
        if (r.new_value or {}).get("username") == username
        or (user is not None and r.user_id == user.id)
    ]


# --------------------------------------------------------------------------
# Success
# --------------------------------------------------------------------------
def test_a_change_swaps_the_password_ends_sessions_and_starts_none(client, db, make_user):
    username = make_user("cp_success")
    old = {"Authorization": f"Bearer {_login(client, username, PASSWORD).cookies['uep_session']}"}
    assert client.get("/api/v1/auth/me", headers=old).status_code == 200

    response = _change(client, username)

    assert response.status_code == 200, response.text
    assert response.json() == {"status": "ok"}
    assert "set-cookie" not in response.headers
    assert client.get("/api/v1/auth/me", headers=old).status_code == 401
    assert _login(client, username, PASSWORD).status_code == 401
    assert _login(client, username, NEW_PASSWORD).status_code == 200

    (row,) = _audit(db, username)
    assert (row.result, row.reason) == (audit_actions.SUCCESS, "Password changed from the sign-in page")


def test_a_change_clears_the_forced_change_flag(client, db, make_user):
    username = make_user("cp_forced")
    _user(db, username).must_change_password = True
    db.commit()

    assert _change(client, username).status_code == 200
    assert _user(db, username).must_change_password is False


# --------------------------------------------------------------------------
# Refusals
# --------------------------------------------------------------------------
def test_a_wrong_password_and_an_unknown_username_get_the_same_answer(client, db, make_user):
    username = make_user("cp_known")
    wrong = _change(client, username, current="not the password")
    unknown = _change(client, "cp_nobody", current="not the password")

    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json() == {"detail": "Username or password is incorrect."}

    (wrong_row,), (unknown_row,) = _audit(db, username), _audit(db, "cp_nobody")
    assert (wrong_row.result, wrong_row.reason) == (audit_actions.FAILURE, "Incorrect password")
    assert unknown_row.result == audit_actions.FAILURE
    assert unknown_row.user_id is None
    assert wrong_row.new_value == {"username": username}


def test_failures_here_lock_the_sign_in(client, db, make_user):
    username = make_user("cp_locks_login")
    for _ in range(get_settings().login_max_attempts_per_username):
        assert _change(client, username, current="wrong").status_code == 401

    assert _login(client, username, PASSWORD).status_code == 429
    locked = _change(client, username)
    assert locked.status_code == 429
    assert int(locked.headers["retry-after"]) > 0
    assert locked.json()["detail"].startswith("Too many attempts.")
    assert _audit(db, username)[-1].reason == "Locked out after too many failed attempts"


def test_failures_at_sign_in_lock_the_change(client, make_user):
    username = make_user("cp_locked_by_login")
    for _ in range(get_settings().login_max_attempts_per_username):
        assert _login(client, username, "wrong").status_code == 401

    assert _change(client, username).status_code == 429


def test_the_right_password_clears_the_failure_count(client, db, make_user):
    username = make_user("cp_clears")
    for _ in range(get_settings().login_max_attempts_per_username - 1):
        _change(client, username, current="wrong")
    assert _change(client, username).status_code == 200
    assert login_rate_limiter.recent_failures(db, username, "no-such-address") == 0


@pytest.mark.parametrize(("suffix", "new", "code", "audited"), [
    # The schema's own policy answers before the account is looked at.
    ("short", "short", 422, False),
    ("same", PASSWORD, 400, True),
    ("name", "cp_weak_name_2026", 400, True),
])
def test_a_refused_new_password_changes_nothing(
    client, db, make_user, suffix, new, code, audited
):
    username = make_user(f"cp_weak_{suffix}")
    response = _change(client, username, new=new)

    assert response.status_code == code, response.text
    assert _login(client, username, PASSWORD).status_code == 200
    assert [r.result for r in _audit(db, username)] == ([audit_actions.FAILURE] if audited else [])


def test_a_suspended_account_is_named_only_to_who_holds_its_password(client, db, make_user):
    from app.core import user_status

    username = make_user("cp_suspended")
    _user(db, username).status = user_status.SUSPENDED
    db.commit()

    assert _change(client, username, current="wrong").status_code == 401
    refused = _change(client, username)
    assert refused.status_code == 403
    assert refused.json()["detail"] == user_status.sign_in_refusal(user_status.SUSPENDED)
    assert _audit(db, username)[-1].reason == "Account status is Suspended"


@pytest.mark.usefixtures("captcha_on")
def test_the_captcha_is_asked_for_when_it_is_switched_on(client, db, make_user):
    username = make_user("cp_captcha")
    for _ in range(get_settings().login_captcha_after_failures):
        assert _change(client, username, current="wrong").status_code == 401

    refused = _change(client, username)
    assert refused.status_code == 400
    assert refused.headers["x-captcha-required"] == "true"
    assert _audit(db, username)[-1].result == audit_actions.FAILURE

    solved = login_form(client)
    answered = _change(client, username, captcha_token=solved["captcha_token"],
                       captcha_answer=solved["captcha_answer"])
    assert answered.status_code == 200, answered.text


def test_no_password_is_ever_written_to_the_audit_log(client, db, make_user):
    username = make_user("cp_no_leak")
    _change(client, username, current="a secret mistake")
    _change(client, username)
    written = " ".join(f"{r.old_value} {r.new_value} {r.reason}" for r in _audit(db, username))
    for secret in ("a secret mistake", PASSWORD, NEW_PASSWORD):
        assert secret not in written
