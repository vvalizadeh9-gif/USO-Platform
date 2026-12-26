"""UEP-31: Admin > Contractors, and which contractors Drive test offers.

* GET lists drive-test contractors only; POST adds one by hand (shown, source
  manual), 409 on a duplicate name whatever its case and spaces; PATCH switches
  it, and both are audit-logged.
* PM and Admin edit, Viewer reads, every other role gets 403.
* The CPM import creates a new drive-test name hidden, except on an empty
  system; an existing name is never changed.
* The migration hides only drive-test contractors with no work in 180 days.

Run with:  cd backend && pytest tests/test_contractors_admin.py -q
"""
import os
import sys

import pytest

os.environ["DATABASE_URL"] = "sqlite:////tmp/uep_contractors_admin_pytest.db"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402

from app.core.database import SessionLocal  # noqa: E402
from tests.conftest import create_schema, login_as_role, login_form  # noqa: E402

API = "/api/v1"
URL = f"{API}/admin/contractors"


@pytest.fixture(scope="module")
def client():
    create_schema()
    from app.main import app

    with TestClient(app) as c:
        yield c


def _admin_token(client):
    return client.post(f"{API}/auth/login", data=login_form(client)).cookies["uep_session"]


@pytest.fixture(scope="module")
def admin(client):
    return {"Authorization": f"Bearer {_admin_token(client)}"}


@pytest.fixture(scope="module")
def pm(client):
    return login_as_role(client, _admin_token(client), "PM")


ALL_JOBS = {"hc": True, "dt": True, "acceptance": True, "plan": True}


def _contractor(name, kind="drive_test", shown=True):
    from app.models.reference import Contractor

    db = SessionLocal()
    try:
        c = Contractor(name=name, type=kind, active=True, show_in_hc=shown, show_in_dt=shown, show_in_acceptance=shown, show_in_plan=shown)
        db.add(c)
        db.commit()
        return c.id
    finally:
        db.close()


def test_get_lists_drive_test_contractors_only(client, pm):
    dt = _contractor("Pars Rayan")
    site = _contractor("Site Builder Co", kind="site")
    r = client.get(URL, headers=pm)
    assert r.status_code == 200, r.text
    rows = {c["id"]: c for c in r.json()}
    assert dt in rows and site not in rows
    assert set(rows[dt]) == {
        "id", "name", "source", "jobs", "created_at", "open_hc", "open_dt", "provinces", "sites",
    }
    assert rows[dt]["source"] == "cpm" and rows[dt]["open_hc"] == 0


def test_post_adds_a_shown_manual_contractor_that_is_offered_at_once(client, pm):
    r = client.post(URL, headers=pm, json={"name": "  Ariana   Telecom "})
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["name"] == "Ariana Telecom"
    assert body["source"] == "manual" and body["jobs"] == ALL_JOBS and body["created_at"]
    for url in ("/hc/contractors/load", "/drive-test/contractors/load"):
        names = [c["name"] for c in client.get(f"{API}{url}", headers=pm).json()]
        assert "Ariana Telecom" in names


def test_post_refuses_a_duplicate_name_whatever_its_case_and_spaces(client, pm):
    assert client.post(URL, headers=pm, json={"name": "Kavir Net"}).status_code == 201
    r = client.post(URL, headers=pm, json={"name": " kavir   NET"})
    assert r.status_code == 409
    assert r.json()["detail"] == "A contractor with this name already exists."


def test_post_offers_a_company_known_only_as_a_site_contractor(client, pm):
    cid = _contractor("Dena Build", kind="site")
    r = client.post(URL, headers=pm, json={"name": "dena build"})
    assert r.status_code == 201, r.text
    assert (r.json()["id"], r.json()["name"]) == (cid, "Dena Build")
    assert cid in {c["id"] for c in client.get(URL, headers=pm).json()}


def test_patch_switches_and_audits(client, pm):
    from app.core import audit_actions
    from app.models.acceptance import AuditLog

    cid = _contractor("Zagros Link")
    r = client.patch(f"{URL}/{cid}", headers=pm, json={"jobs": {"hc": False}})
    assert r.status_code == 200 and r.json()["jobs"] == {**ALL_JOBS, "hc": False}
    db = SessionLocal()
    try:
        entry = (
            db.query(AuditLog)
            .filter(AuditLog.entity_type == "contractor", AuditLog.entity_id == cid)
            .order_by(AuditLog.id.desc())
            .first()
        )
        assert entry.action == audit_actions.CONTRACTOR_VISIBILITY_CHANGED
        assert entry.old_value == {"jobs": ALL_JOBS}
        assert entry.new_value == {"jobs": {**ALL_JOBS, "hc": False}}
    finally:
        db.close()
    assert client.patch(f"{URL}/999999", headers=pm, json={"jobs": {"hc": True}}).status_code == 404


def test_admin_edits_viewer_reads_others_are_refused(client, admin):
    token = _admin_token(client)
    viewer = login_as_role(client, token, "Viewer")
    coordinator = login_as_role(client, token, "Coordinator")
    cid = _contractor("Toos Net")

    assert client.patch(f"{URL}/{cid}", headers=admin, json={"jobs": {"hc": False}}).status_code == 200
    assert client.get(URL, headers=viewer).status_code == 200
    assert client.post(URL, headers=viewer, json={"name": "Viewer Co"}).status_code == 403
    assert client.patch(f"{URL}/{cid}", headers=viewer, json={"jobs": {"hc": True}}).status_code == 403
    assert client.get(URL, headers=coordinator).status_code == 403


def test_cpm_import_creates_a_new_name_hidden_except_on_an_empty_system(client):
    from app.models.reference import Contractor
    from app.services.cpm_import import CpmImportService

    db = SessionLocal()
    try:
        # Not empty: drive-test contractors are already shown.
        svc = CpmImportService(db, None)
        svc._load_reference_caches()
        new = svc._contractor("Mehvar   Tel", kind="drive_test")
        site = svc._contractor("Brand New Builder", kind="site")
        existing = svc._contractor("pars rayan", kind="drive_test")
        db.flush()
        assert not (new.show_in_hc or new.show_in_dt or new.show_in_acceptance or new.show_in_plan) and new.source == "cpm" and new.created_at
        assert site.show_in_dt is True
        assert existing.show_in_dt is True and existing.source == "cpm"

        # Empty: nothing shown yet, so the first import's names are shown.
        db.query(Contractor).update({Contractor.show_in_hc: False, Contractor.show_in_dt: False})
        svc = CpmImportService(db, None)
        svc._load_reference_caches()
        assert svc._contractor("Arvand Link", kind="drive_test").show_in_dt is True
    finally:
        db.rollback()
        db.close()


def _names(client, headers, path, **params) -> list[str]:
    r = client.get(f"{API}{path}", headers=headers, params=params)
    assert r.status_code == 200, r.text
    rows = r.json()
    rows = rows["contractors"] if isinstance(rows, dict) else rows
    return [c.get("name") or c.get("contractor_name") for c in rows]


@pytest.mark.parametrize("job, path, params", [
    ("hc", "/hc/contractors/load", {}),
    ("dt", "/drive-test/contractors/load", {}),
    ("dt", "/reference/contractors", {"job": "dt"}),
    ("plan", "/pip/board", {"year": 1405, "month": 9}),
])
def test_a_contractor_is_hidden_from_one_job_and_offered_for_the_others(client, pm, job, path, params):
    name = f"Only {job} {path}"
    cid = _contractor(name)
    assert name in _names(client, pm, path, **params)
    client.patch(f"{URL}/{cid}", headers=pm, json={"jobs": {j: False for j in ALL_JOBS if j != job}})
    assert name in _names(client, pm, path, **params), "hidden for other jobs only"
    client.patch(f"{URL}/{cid}", headers=pm, json={"jobs": {job: False}})
    assert name not in _names(client, pm, path, **params)
    assert name in _names(client, pm, "/reference/contractors"), "still a contractor, with their work"
