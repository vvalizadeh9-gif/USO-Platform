"""UEP-84: Admin > Today, the one upload of Admin > Data, and a person's Access
tab saved as one.

* Today lists only what the person may act on; closing a wrong name or keeping
  a quiet account takes it off the list and is in the audit log.
* A file is recognised from its columns; the CPM preview writes nothing and
  says exactly what the import then does.
* A person's levels are saved all or none; the role's own level is no exception.

Run with:  cd backend && pytest tests/test_admin_today.py -q
"""
import io
import os
import sys
from datetime import datetime, timedelta, timezone

import pytest

os.environ["DATABASE_URL"] = "sqlite:////tmp/uep_admin_today_pytest.db"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402
from openpyxl import Workbook, load_workbook  # noqa: E402

from app.core.database import SessionLocal  # noqa: E402
from app.models.acceptance import AuditLog, CpmChangeRequest, CpmImportBatch  # noqa: E402
from app.models.reference import User  # noqa: E402
from app.services import cpm_columns  # noqa: E402
from tests.conftest import create_schema, login_as_role, login_form, sample_cpm_path  # noqa: E402

API = "/api/v1"


@pytest.fixture(scope="module")
def client():
    create_schema()
    from app.main import app

    with TestClient(app) as c:
        yield c


def _token(client):
    return client.post(f"{API}/auth/login", data=login_form(client)).cookies["uep_session"]


@pytest.fixture(scope="module")
def admin(client):
    return {"Authorization": f"Bearer {_token(client)}"}


@pytest.fixture(scope="module")
def pm(client):
    return login_as_role(client, _token(client), "PM")


@pytest.fixture(scope="module")
def viewer(client):
    return login_as_role(client, _token(client), "Viewer")


def _today(client, who) -> dict:
    r = client.get(f"{API}/admin/today", headers=who)
    assert r.status_code == 200, r.text
    return r.json()


def _user(username: str, **change) -> int:
    with SessionLocal() as db:
        user = db.query(User).filter_by(username=username).one()
        for key, value in change.items():
            setattr(user, key, value)
        db.commit()
        return user.id


# ---------------- Today ----------------
def test_today_shows_only_what_the_person_may_act_on(client, admin, pm, viewer):
    mine = _today(client, admin)
    assert mine["password_requests"] == 0 and mine["cpm_changes"] == 0
    assert mine["backup"]["waiting"] is True, "no backup was ever confirmed"
    theirs = _today(client, pm)
    assert theirs["cpm_changes"] == 0
    assert theirs["password_requests"] is theirs["unknown_names"] is theirs["backup"] is None
    assert client.get(f"{API}/admin/today", headers=viewer).status_code == 403


def test_a_wrong_name_waits_until_it_is_closed_or_added(client, admin, pm):
    for _ in range(2):
        client.post(f"{API}/auth/login", data=login_form(client, "field-team-3", "nothing"))
    client.post(f"{API}/auth/login", data=login_form(client, "admin", "not it"))
    names = _today(client, admin)["unknown_names"]
    assert [(n["username"], n["tries"]) for n in names] == [("field-team-3", 2)], "a real account is not unknown"

    url = f"{API}/admin/today/unknown-names/close"
    assert client.post(url, headers=pm, json={"username": "field-team-3"}).status_code == 403
    assert client.post(url, headers=admin, json={"username": "field-team-3"}).status_code == 204
    assert _today(client, admin)["unknown_names"] == []
    client.post(f"{API}/auth/login", data=login_form(client, "field-team-3", "again"))
    assert [n["tries"] for n in _today(client, admin)["unknown_names"]] == [1], "a new try counts again"


def test_quiet_accounts_are_kept_or_switched_off(client, admin, pm, viewer):
    long_ago = datetime.now(timezone.utc) - timedelta(days=41)
    ids = [_user("test_pm", last_login_at=long_ago), _user("test_viewer", last_login_at=long_ago)]
    quiet = _today(client, admin)["quiet_accounts"]
    assert {(q["id"], q["days"]) for q in quiet} == {(i, 41) for i in ids}

    url = f"{API}/admin/today/quiet-accounts"
    assert client.post(url, headers=admin, json={"switch_off": [ids[1], 99999]}).status_code == 404
    with SessionLocal() as db:
        assert db.get(User, ids[1]).status == "Active", "all or none"
    assert client.post(url, headers=admin, json={"keep": [ids[0]], "switch_off": [ids[1]]}).status_code == 204
    assert _today(client, admin)["quiet_accounts"] == []
    with SessionLocal() as db:
        assert db.get(User, ids[0]).status == "Active" and db.get(User, ids[1]).status == "Inactive"
        actions = {a for (a,) in db.query(AuditLog.action).filter(AuditLog.entity_id.in_(ids))}
        assert {"today.account_kept", "USER_DEACTIVATED"} <= actions


# ---------------- One upload ----------------
def _book(edit=None) -> bytes:
    path = sample_cpm_path()
    if path is None:
        pytest.skip("no CPM workbook")
    book = load_workbook(path)
    if edit:
        edit(book[cpm_columns.SHEET_NAME])
    out = io.BytesIO()
    book.save(out)
    return out.getvalue()


def _send(client, who, path, content, name="file.xlsx"):
    return client.post(f"{API}{path}", headers=who, files={"file": (name, content)})


def _sheet(*header) -> bytes:
    book = Workbook()
    book.active.append(header)
    out = io.BytesIO()
    book.save(out)
    return out.getvalue()


def test_a_file_is_recognised_from_its_columns(client, admin, pm):
    kinds = [
        ("cpm", _book()),
        ("mojri", client.get(f"{API}/mojri/template.xlsx", headers=pm).content),
        ("work", client.get(f"{API}/data-import/template", headers=pm).content),
    ]
    for kind, content in kinds:
        r = _send(client, pm, "/admin/files/recognise", content, "some name.xlsx")
        assert r.status_code == 200 and r.json() == {"kind": kind}, r.text
    for content, name in ((_sheet("Name", "City"), "a.xlsx"), (b"not a book", "b.xlsx"), (b"a,b", "c.csv")):
        assert _send(client, admin, "/admin/files/recognise", content, name).status_code == 400


def test_the_cpm_preview_writes_nothing_and_says_what_the_import_does(client, admin, pm):
    assert _send(client, pm, "/admin/cpm/preview", _book()).status_code == 403
    first = _send(client, admin, "/admin/cpm/preview", _book()).json()
    assert first["new_count"] > 0 and first["changes"] == []
    with SessionLocal() as db:
        assert db.query(CpmImportBatch).count() == 0
    assert _send(client, admin, "/admin/cpm/import", _book()).json()["new_count"] == first["new_count"]

    def other_tech(sheet):
        column = cpm_columns.COL["requested_tech"] + 1
        for row in range(cpm_columns.HEADER_ROW + 2, sheet.max_row + 1):
            if sheet.cell(row, column).value:
                sheet.cell(row, column).value = "5G"

    changed = _book(other_tech)
    seen = _send(client, admin, "/admin/cpm/preview", changed).json()
    assert seen["new_count"] == 0 and seen["changes"]
    with SessionLocal() as db:
        assert db.query(CpmChangeRequest).count() == 0
    assert _send(client, admin, "/admin/cpm/import", changed).status_code == 200
    waiting = client.get(f"{API}/admin/cpm/change-requests", headers=admin).json()
    key = ("site_code", "change_type", "old_value", "new_value")
    assert sorted(tuple(map(str, (c[k] for k in key))) for c in waiting) == sorted(
        tuple(map(str, (c[k] for k in key))) for c in seen["changes"])
    assert client.get(f"{API}/admin/cpm/import-history", headers=admin).json()[0]["imported_by_name"]
    assert _send(client, admin, "/admin/cpm/preview", b"junk").status_code == 400


def test_several_changes_are_decided_together_or_not_at_all(client, pm):
    ids = [c["id"] for c in client.get(f"{API}/admin/cpm/change-requests", headers=pm).json()]
    url = f"{API}/admin/cpm/change-requests/decide"
    answers = [{"id": i, "decision": "Accepted" if n else "Ignored"} for n, i in enumerate(ids)]
    assert client.post(url, headers=pm, json={"decisions": [*answers, {"id": 99999, "decision": "Ignored"}]}).status_code == 404
    assert _today(client, pm)["cpm_changes"] == len(ids)
    assert client.post(url, headers=pm, json={"decisions": answers}).status_code == 204
    assert _today(client, pm)["cpm_changes"] == 0


# ---------------- A person's access ----------------
def test_a_persons_levels_are_saved_as_one(client, admin):
    user_id = _user("test_pm")
    url = f"{API}/admin/access/users/{user_id}/overrides"

    def exceptions(body):
        return {f["key"]: f["exception"]["level"] for f in body["features"] if f["exception"]}

    r = client.put(url, headers=admin, json={"levels": {"users": "view", "sla_policies": "edit", "reasons": "none"}})
    assert r.status_code == 200, r.text
    assert exceptions(r.json()) == {"users": "view", "reasons": "none"}, "PM has SLA at edit already"
    r = client.put(url, headers=admin, json={"levels": {"users": "none", "reasons": "nonsense"}})
    assert r.status_code == 422
    assert exceptions(client.get(f"{API}/admin/access/users/{user_id}", headers=admin).json()) == {"users": "view", "reasons": "none"}
    soon = (datetime.now(timezone.utc) + timedelta(days=5)).date().isoformat()
    r = client.put(url, headers=admin, json={"levels": {"users": "view"}, "reason": "Covers for Sara", "expires_on": soon})
    users = next(f for f in r.json()["features"] if f["key"] == "users")
    assert users["exception"]["reason"] == "Covers for Sara" and users["exception"]["expires_at"].startswith(soon)
    r = client.put(url, headers=admin, json={"levels": {"users": "none", "reasons": "view"}})
    assert exceptions(r.json()) == {}


# ---------------- History ----------------
def test_every_entry_of_the_history_has_one_kind(client, admin):
    def total(**params):
        r = client.get(f"{API}/admin/audit-logs", headers=admin, params=params)
        assert r.status_code == 200, r.text
        return r.json()["total_count"]

    kinds = {k: total(kind=k) for k in ("signin", "people", "data", "settings", "work")}
    assert sum(kinds.values()) == total()
    assert kinds["signin"] and kinds["people"] and kinds["data"]
    assert total(search="covers for sara") == 1
    assert total(search="Test PM") > 0, "found by who did it"
