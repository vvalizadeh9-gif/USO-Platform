"""UEP-98: the backup file an Admin downloads.

* only Admin; making, downloading and deleting are in the history, the password
  is nowhere;
* a file can be downloaded for a week, then it is deleted;
* a file whose server stopped half way is not waited for;
* on PostgreSQL, with its tools: a real file is made, opens with its password
  the way scripts/restore.sh opens it, and leaves out the uploaded documents
  and the backup files themselves.
"""
import os
import shutil
import subprocess
import sys
import time
from datetime import datetime, timedelta, timezone

import pytest

DB = "/tmp/uep_backup_files_pytest.db"
os.environ["DATABASE_URL"] = f"sqlite:///{DB}"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON, Text, cast, func, select, text  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402

from app.core.database import SessionLocal, engine  # noqa: E402
from app.models.acceptance import AuditLog  # noqa: E402
from app.models.backup_file import MAKING, READY, BackupFile, BackupFilePart  # noqa: E402
from app.models.stored_file import StoredFile  # noqa: E402
from app.services import backup_files  # noqa: E402
from tests.conftest import create_schema, login_as_role, login_form  # noqa: E402

URL = "/api/v1/admin/backup-files"
PASSWORD = "kite-orbit-47-lemon"
real = pytest.mark.skipif(
    not (os.environ.get("UEP_TEST_SUITE_URL") and shutil.which("pg_dump") and shutil.which("openssl")),
    reason="needs PostgreSQL and its tools",
)


@pytest.fixture(scope="module")
def client():
    if os.path.exists(DB):
        os.remove(DB)
    create_schema()
    from app.main import app

    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="module")
def token(client):
    return client.post("/api/v1/auth/login", data=login_form(client)).cookies["uep_session"]


@pytest.fixture
def admin(token):
    with SessionLocal() as db:
        db.query(BackupFilePart).delete()
        db.query(BackupFile).delete()
        db.commit()
    return {"Authorization": f"Bearer {token}"}


def _add(age_days=0.0, status=READY, content=(b"first,", b"second")) -> int:
    made = datetime.now(timezone.utc) - timedelta(days=age_days)
    with SessionLocal() as db:
        row = BackupFile(filename="uep-export-2026-12-25_1900.dump.enc", status=status, made_at=made,
                         size_bytes=sum(map(len, content)), expires_at=made + timedelta(days=7))
        db.add(row)
        db.flush()
        db.add_all(BackupFilePart(file_id=row.id, number=i, content=c) for i, c in enumerate(content))
        db.commit()
        return row.id


def _counts() -> tuple[int, int]:
    with SessionLocal() as db:
        return tuple(db.scalar(select(func.count()).select_from(t)) for t in (BackupFile, BackupFilePart))


@pytest.mark.parametrize("role", ["PM", "Viewer", "Coordinator"])
def test_nobody_but_admin(client, admin, token, role):
    file_id = _add()
    who = login_as_role(client, token, role)
    client.cookies.clear()
    assert client.get(URL, headers=who).status_code == 403
    assert client.post(URL, headers=who, json={"password": PASSWORD}).status_code == 403
    assert client.get(f"{URL}/{file_id}/download", headers=who).status_code == 403
    assert client.delete(f"{URL}/{file_id}", headers=who).status_code == 403
    assert client.get(f"{URL}/{file_id}/download").status_code == 401


def test_a_file_downloads_whole_and_that_is_recorded(client, admin):
    file_id = _add()
    r = client.get(f"{URL}/{file_id}/download", headers=admin)
    assert r.status_code == 200 and r.content == b"first,second"
    assert r.headers["content-length"] == "12" and "uep-export-" in r.headers["content-disposition"]
    listed = client.get(URL, headers=admin).json()["files"]
    assert listed[0]["downloaded_at"]
    with SessionLocal() as db:
        last = db.scalar(select(AuditLog).order_by(AuditLog.id.desc()))
    assert last.action == "backup_file.downloaded" and last.user_id and last.entity_id == file_id


def test_after_a_week_it_is_gone(client, admin):
    from app.services import daily_jobs

    old, young = _add(age_days=7.01), _add(age_days=6.9)
    assert client.get(f"{URL}/{old}/download", headers=admin).status_code == 410
    assert [f["id"] for f in client.get(URL, headers=admin).json()["files"]] == [young]
    with SessionLocal() as db:
        daily_jobs.run_once(db)
    assert _counts() == (1, 2)
    assert client.get(f"{URL}/{young}/download", headers=admin).status_code == 200


def test_delete_takes_the_content_too(client, admin):
    file_id = _add()
    assert client.delete(f"{URL}/{file_id}", headers=admin).status_code == 204
    assert _counts() == (0, 0)
    assert client.delete(f"{URL}/{file_id}", headers=admin).status_code == 204


@pytest.mark.parametrize("password", ["short", "password1234", "رمز عبور طولانی فارسی", "two lines\nof password"])
def test_a_password_that_does_not_do(client, admin, password):
    assert client.post(URL, headers=admin, json={"password": password}).status_code == 400
    assert _counts() == (0, 0)


def _wait(client, admin) -> dict:
    for _ in range(300):
        first = client.get(URL, headers=admin).json()["files"][0]
        if first["status"] != MAKING:
            return first
        time.sleep(0.1)
    raise AssertionError("not ready in 30 seconds")


@real
def test_a_real_file_opens_with_its_password(client, admin, tmp_path):
    with SessionLocal() as db:
        db.merge(StoredFile(sha256="a" * 64, extension="pdf", size_bytes=9, content=b"DOCUMENT1", retain=False))
        db.commit()
    assert client.post(URL, headers=admin, json={"password": PASSWORD}).status_code == 202
    made = _wait(client, admin)
    assert made["status"] == READY and made["size_bytes"] > 1024
    content = client.get(f"{URL}/{made['id']}/download", headers=admin).content
    assert len(content) == made["size_bytes"] and content.startswith(b"Salted__")

    sealed, key = tmp_path / "f.enc", tmp_path / "key"
    sealed.write_bytes(content)
    key.write_text(PASSWORD + "\n")
    opened = subprocess.run(  # scripts/backup-lib.sh, unseal
        ["openssl", "enc", "-d", "-aes-256-cbc", "-pbkdf2", "-iter", "600000", "-pass", f"file:{key}", "-in", sealed],
        capture_output=True, check=True).stdout
    listed = subprocess.run(["pg_restore", "--list"], input=opened, capture_output=True, check=True).stdout.decode()
    assert "TABLE DATA public users" in listed and "TABLE DATA public audit_logs" in listed
    assert "TABLE public stored_files" in listed and "TABLE public backup_file_parts" in listed
    assert "TABLE DATA public stored_files" not in listed and "TABLE DATA public backup_file" not in listed
    with SessionLocal() as db:
        assert not db.scalar(select(func.count()).select_from(AuditLog).where(
            cast(AuditLog.new_value, Text).contains(PASSWORD)))




@real
def test_one_at_a_time_and_three_at_most(client, admin):
    with engine.connect() as other:
        other.execute(text("SELECT pg_advisory_lock(:k)"), {"k": backup_files.LOCK_KEY})
        r = client.post(URL, headers=admin, json={"password": PASSWORD})
        assert r.status_code == 409 and "being made" in r.json()["detail"]
        waiting = _add(status=MAKING)
        assert client.get(URL, headers=admin).json()["files"][0]["status"] == MAKING
        assert client.get(f"{URL}/{waiting}/download", headers=admin).status_code == 410
        assert client.delete(f"{URL}/{waiting}", headers=admin).status_code == 409
        other.execute(text("SELECT pg_advisory_unlock(:k)"), {"k": backup_files.LOCK_KEY})
    # Nobody holds the lock: the server that made it stopped.
    assert client.get(URL, headers=admin).json()["files"][0]["status"] == "failed"
    for _ in range(3):
        _add()
    r = client.post(URL, headers=admin, json={"password": PASSWORD})
    assert r.status_code == 409 and "Delete one" in r.json()["detail"]
    # The refusal let go of the lock.
    assert client.get(URL, headers=admin).json()["files"][0]["status"] == READY


@real
def test_a_dump_that_stops_says_failed(client, admin, monkeypatch):
    monkeypatch.setattr(backup_files, "_environment", lambda url, tool: {**os.environ, "PGHOST": "/nowhere"})
    assert client.post(URL, headers=admin, json={"password": PASSWORD}).status_code == 202
    assert _wait(client, admin)["status"] == "failed"
    assert _counts() == (1, 0)
