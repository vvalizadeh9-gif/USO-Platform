"""UEP-98: the weekly copy of everything in UEP, and putting one back.

* the file format: only the password opens it, and any damage is noticed;
* only Admin; every step is in the history, the password is nowhere;
* a copy can be downloaded for two weeks, then it is deleted;
* on PostgreSQL, with its tools: everything is erased and comes back from the
  downloaded file exactly as it was, and a bad file changes nothing.
"""
import hashlib
import os
import shutil
import sys
import time
from datetime import datetime, timedelta, timezone

import pytest

DB = "/tmp/uep_backup_files_pytest.db"
os.environ["DATABASE_URL"] = f"sqlite:///{DB}"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON, Text, cast, select, text  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402

from app.core.database import SessionLocal, engine  # noqa: E402
from app.models.acceptance import AuditLog  # noqa: E402
from app.models.backup_file import (  # noqa: E402
    DONE,
    FAILED,
    MAKING,
    READY,
    BackupFile,
    BackupFileKey,
    BackupFilePart,
)
from app.models.reference import User  # noqa: E402
from app.models.stored_file import StoredFile  # noqa: E402
from app.services import backup_files, backup_restore, backup_seal  # noqa: E402
from tests.conftest import create_schema, login_as_role, login_form, sample_cpm_path  # noqa: E402

URL = "/api/v1/admin/backup-files"
PASSWORD = "kite-orbit-47-lemon"
CPM = sample_cpm_path()
SATURDAY = datetime(2027, 1, 2, 0, 0, tzinfo=timezone.utc)  # 03:30 in Tehran
real = pytest.mark.skipif(
    not (os.environ.get("UEP_TEST_SUITE_URL") and shutil.which("pg_dump")), reason="needs PostgreSQL and its tools")


@pytest.fixture(scope="module")
def client():
    if os.path.exists(DB):
        os.remove(DB)
    create_schema()
    from app.main import app

    with TestClient(app) as c:
        yield c


@pytest.fixture
def admin(client):
    with SessionLocal() as db:
        for model in (BackupFilePart, BackupFile, BackupFileKey):
            db.query(model).delete()
        db.commit()
    return _sign_in(client)


def _sign_in(client):
    return {"Authorization": f"Bearer {client.post('/api/v1/auth/login', data=login_form(client)).cookies['uep_session']}"}


def _row(**values):
    now = datetime.now(timezone.utc)
    with SessionLocal() as db:
        row = BackupFile(**{"filename": "uep-x.uepcopy", "status": READY, "size_bytes": 3, "made_at": now,
                            "documents_until": now, "expires_at": now + timedelta(days=7), **values})
        db.add(row)
        db.commit()
        return row.id


# ---------------- The format ----------------
def _sealed(content: bytes, password=PASSWORD) -> bytes:
    return b"".join(backup_seal.Section(*backup_seal.new_key(password), {"kind": "x"}).write([content]))


def _opened(sealed: bytes, password=PASSWORD) -> bytes:
    return b"".join(backup_seal.read_section(backup_seal.Source([sealed]), password)[1])


@pytest.mark.parametrize("size", [0, 1, backup_seal.FRAME, backup_seal.FRAME + 1, 3 * backup_seal.FRAME])
def test_a_section_comes_back_and_has_the_size_that_was_promised(size):
    content = os.urandom(size)
    section = backup_seal.Section(*backup_seal.new_key(PASSWORD), {"kind": "x"})
    sealed = b"".join(section.write([content]))
    assert len(sealed) == backup_seal.sealed_size(section.heading, size)
    assert _opened(sealed) == content


def test_only_the_password_opens_it_and_damage_is_noticed():
    sealed = _sealed(os.urandom(2 * backup_seal.FRAME + 5))
    with pytest.raises(backup_seal.WrongPassword):
        _opened(sealed, "another-password-9")
    changed = bytearray(sealed)
    changed[-40] ^= 1
    for bad in (bytes(changed), sealed[:-1], sealed[: backup_seal.FRAME + 400]):
        with pytest.raises(backup_seal.NotACopy):
            _opened(bad)


# ---------------- Who, and what is written down ----------------
def test_only_an_admin_gets_near_it(client, admin):
    pm = login_as_role(client, admin["Authorization"].split()[1], "PM")
    for method, path in (("get", ""), ("post", ""), ("get", "/1/download"), ("delete", "/1"), ("delete", "/restore")):
        assert getattr(client, method)(f"{URL}{path}", headers=pm).status_code == 403


def test_the_password_is_not_kept(client, admin):
    assert client.get(URL, headers=admin).json()["password"] is None
    assert client.put(f"{URL}/password", json={"password": "short"}, headers=admin).status_code == 400
    assert client.put(f"{URL}/password", json={"password": PASSWORD}, headers=admin).status_code == 204
    assert client.get(URL, headers=admin).json()["password"]["set_by"]
    with SessionLocal() as db:
        kept = backup_files.key(db)
        assert PASSWORD not in f"{kept.salt}{kept.public}"
        assert not db.scalar(select(AuditLog.id).where(cast(AuditLog.new_value, Text).contains(PASSWORD)))
        assert db.scalar(select(AuditLog.id).where(AuditLog.action == "backup_file.password_set"))


def test_two_weeks_and_then_it_is_gone(client, admin):
    now = datetime.now(timezone.utc)
    old = _row(expires_at=now - timedelta(seconds=1))
    _row()
    assert client.get(f"{URL}/{old}/download", headers=admin).status_code == 410
    assert len(client.get(URL, headers=admin).json()["files"]) == 1
    with SessionLocal() as db:
        backup_files.delete_expired(db, now)
        db.commit()
        assert db.query(BackupFile).count() == 1


def test_what_today_asks(admin, monkeypatch):
    monkeypatch.setattr(backup_files, "available", lambda: True)
    now = datetime.now(timezone.utc)
    with SessionLocal() as db:
        assert backup_files.waiting(db, now) == {"kind": "password"}
        db.add(BackupFileKey(salt="00", public="00"))
        db.commit()
        assert backup_files.waiting(db, now) is None  # the first is still to come
        file_id = _row()
        assert backup_files.waiting(db, now)["kind"] == "download"
        db.get(BackupFile, file_id).downloaded_at = now
        db.commit()
        assert backup_files.waiting(db, now) is None
        assert backup_files.waiting(db, now + timedelta(days=7)) is None
        assert backup_files.waiting(db, now + timedelta(days=9))["kind"] == "late"


def test_one_copy_a_week_from_saturday(admin, monkeypatch):
    monkeypatch.setattr(backup_files, "available", lambda: True)
    monkeypatch.setattr(backup_files, "_tell", lambda *_: None)
    made = []
    monkeypatch.setattr(backup_files, "make", lambda db, user, wait: made.append(1))
    hours = {"first, on a Tuesday": (-4 * 24, 1), "Friday": (-24, 0), "Saturday 00:30": (-3, 0), "Saturday 03:30": (0, 1),
             "Sunday": (24, 0), "next Friday": (6 * 24, 0), "next Saturday": (7 * 24, 1)}
    with SessionLocal() as db:
        assert backup_files.make_weekly(db, SATURDAY) is None and not made  # no password yet
        db.add(BackupFileKey(salt="00", public="00"))
        db.commit()
        for name, (hour, count) in hours.items():
            made.clear()
            backup_files.make_weekly(db, SATURDAY + timedelta(hours=hour))
            assert len(made) == count, name
            if made:
                _row(nightly=True, made_at=SATURDAY + timedelta(hours=hour))
        _row(made_at=SATURDAY + timedelta(days=14))  # one made by hand does not count
        made.clear()
        backup_files.make_weekly(db, SATURDAY + timedelta(days=14, hours=1))
        assert made


# ---------------- Real copies ----------------
def _wait(client, admin, until, seconds=60):
    for _ in range(seconds * 5):
        answer = client.get(URL, headers=admin)
        if answer.status_code == 200 and until(answer.json()):
            return answer.json()
        time.sleep(0.2)
    raise AssertionError(answer.text)


def _everything() -> dict:
    """Every row of every table, as one sum for each table."""
    with engine.connect() as c:
        tables = c.scalars(text("SELECT tablename FROM pg_tables WHERE schemaname = 'public' "
                                "AND tablename NOT LIKE 'backup\\_file%' ORDER BY 1")).all()
        return {t: c.execute(text(f'SELECT count(*), md5(string_agg(md5(x::text), \'\' ORDER BY md5(x::text))) '
                                  f'FROM "{t}" x')).one()._tuple() for t in tables}


def _document(content: bytes, **values) -> str:
    sha = hashlib.sha256(content).hexdigest()
    with SessionLocal() as db:
        db.add(StoredFile(sha256=sha, extension="pdf", size_bytes=len(content), content=content, **values))
        db.commit()
    return sha


@pytest.fixture
def copy(client, admin):
    """A week's copy of a UEP with data, downloaded; and UEP as it was then."""
    with SessionLocal() as db:
        db.query(StoredFile).filter(StoredFile.extension != "xlsx").delete()
        backup_files.set_password(db, db.scalar(select(User).order_by(User.id)), PASSWORD)
        db.commit()
    with open(CPM, "rb") as book:
        sent = client.post("/api/v1/admin/cpm/import", headers=admin, files={"file": ("cpm.xlsx", book)})
    assert sent.status_code == 200, sent.text
    _document(os.urandom(3 * backup_seal.FRAME), retain=True)
    for i in range(5):
        _document(f"letter {i}".encode() * 1000)
    sent = []
    with SessionLocal() as db:
        mailer = type("M", (), {"send": lambda _, m: sent.append(m)})()
        db.query(User).filter(User.username == login_form(client)["username"]).update({"email": "admin@example.com"})
        db.commit()
        before = _everything()
        row = backup_files.make_weekly(db, SATURDAY, mailer)
        assert row.status == READY and row.documents == 7
    assert len(sent) == 1 and "/admin/system?view=backup" in sent[0].text
    answer = client.get(f"{URL}/{row.id}/download", headers=admin)
    assert answer.status_code == 200 and len(answer.content) == int(answer.headers["content-length"])
    return answer.content, before


def _send(client, admin, content: bytes, password=PASSWORD):
    size = 1024 * 1024
    made = client.post(f"{URL}/restore", json={"filename": "a.uepcopy", "size": len(content)}, headers=admin)
    number = made.json()["id"]
    for i in range(0, len(content), size):
        for _ in range(2):  # a part sent twice counts once
            part = client.put(f"{URL}/restore/{number}/parts/{i // size}", content=content[i:i + size], headers=admin)
            assert part.status_code == 204, part.text
    return client.post(f"{URL}/restore/{number}/start", headers=admin,
                       json={"password": password, "confirm": backup_restore.PHRASE})


def _erase_everything():
    with engine.begin() as c:
        c.execute(text("TRUNCATE users, sites, audit_logs, stored_files, provinces, contractors CASCADE"))


def _after_restore():
    for _ in range(300):
        try:
            with SessionLocal() as db:
                found = backup_restore.state(db)
            if found["status"] in (DONE, FAILED):
                return found
        except Exception:  # noqa: BLE001 - the tables are being replaced
            pass
        time.sleep(0.2)
    raise AssertionError("the restore did not end")


@real
def test_everything_erased_comes_back(client, admin, copy):
    content, before = copy
    assert before["users"][0] and before["stored_files"][0] == 7 and before["role_feature_grants"][0]
    with SessionLocal() as db:
        admin_row = db.scalar(select(User).order_by(User.id))
        name, secret = admin_row.username, admin_row.password_hash
    assert before["sites"][0] and before["villages"][0]
    wiped = client.post("/api/v1/admin/wipe-all-data", json={"confirm": "ERASE ALL DATA"}, headers=admin)
    assert wiped.status_code == 200, wiped.text
    with SessionLocal() as db:
        db.execute(text("DELETE FROM problem_categories"))
        db.execute(text("UPDATE users SET username = 'somebody', password_hash = 'x' WHERE id <> :i"), {"i": admin_row.id})
        db.commit()
    gone = _everything()
    assert gone["sites"][0] == gone["villages"][0] == gone["stored_files"][0] == 0
    started = _send(client, admin, content)
    assert started.status_code == 202, started.text
    assert _after_restore()["status"] == DONE
    after = _everything()
    # Two things are newer than the copy, on purpose: the history says who put it
    # back, and everyone's access is read again.
    assert after.pop("audit_logs")[0] == before["audit_logs"][0] + 1
    assert {t: v for t, v in after.items() if t != "access_version"} == \
        {t: v for t, v in before.items() if t not in ("audit_logs", "access_version")}
    with SessionLocal() as db:
        again = db.scalar(select(User).order_by(User.id))
        assert (again.username, again.password_hash) == (name, secret)
        assert all(hashlib.sha256(f.content).hexdigest() == f.sha256 for f in db.scalars(select(StoredFile)))
    _sign_in(client)


@real
def test_an_empty_uep_is_filled(client, admin, copy):
    """The server was lost: a new UEP with only its first admin gets the file."""
    content, before = copy
    with SessionLocal() as db:
        user = db.scalar(select(User).order_by(User.id))
        row = backup_restore.begin(db, user, "a.uepcopy", len(content))
        backup_restore.receive(db, row.id, 0, content)
        db.commit()
    _erase_everything()
    assert _everything()["users"][0] == _everything()["stored_files"][0] == 0
    backup_restore._check(row.id, PASSWORD)
    _, _, dump = backup_restore._open(row.id, PASSWORD)
    backup_restore._replace(dump, 0)
    engine.dispose()
    assert _everything() == before


@real
def test_a_bad_file_changes_nothing(client, admin, copy):
    content, _ = copy
    assert _send(client, admin, content, "another-password-9").status_code == 409
    assert _send(client, admin, b"PK" + content[2:]).status_code == 409
    before = _everything()["users"]
    for bad in (content[:-5], content[: len(content) // 2], content[:9000] + b"\0\0\0\0" + content[9004:]):
        assert _send(client, admin, bad).status_code == 202
        ended = _after_restore()
        assert ended["status"] == FAILED and "Nothing was changed" in ended["message"]
        assert _everything()["users"] == before


@real
def test_a_dump_that_stops_half_way_leaves_the_old_uep(client, admin, copy):
    content, _ = copy
    before = _everything()["users"]
    source = backup_seal.Source([content])
    backup_seal.read_magic(source)
    dump = b"".join(backup_seal.read_section(source, PASSWORD)[1])
    with pytest.raises(RuntimeError):
        backup_restore._replace(iter([dump[: len(dump) * 2 // 3]]), 0)
    engine.dispose()
    assert _everything()["users"] == before


@real
def test_a_copy_whose_server_stopped_is_not_waited_for(client, admin):
    _row(status=MAKING)
    assert client.get(URL, headers=admin).json()["files"][0]["status"] == FAILED
