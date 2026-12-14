"""UEP-52: an SSV report per village is mandatory when a contractor sends a drive test.

Run with:  cd backend && pytest tests/test_dt_ssv.py -q
"""
import io
import os
import sys
from datetime import date

import pytest

os.environ["DATABASE_URL"] = "sqlite:////tmp/uep_dt_ssv_pytest.db"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402

from app.core import user_status  # noqa: E402
from app.core.database import SessionLocal  # noqa: E402
from app.core.deps import ADMIN, CONTRACTOR, COORDINATOR, PM as PM_ROLE  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.services import cpm_columns as C  # noqa: E402
from tests.conftest import create_schema, login_form  # noqa: E402

# A one-pixel PNG. The evidence store checks magic bytes, so the content has
# to really be the type its extension claims.
PNG = bytes.fromhex(
    "89504e470d0a1a0a0000000d494844520000000100000001080600000"
    "01f15c4890000000a49444154789c6360000002000100ffff03000006"
    "00057f9d1f0000000049454e44ae426082"
)


@pytest.fixture(scope="module")
def client():
    if os.path.exists("/tmp/uep_dt_ssv_pytest.db"):
        os.remove("/tmp/uep_dt_ssv_pytest.db")
    create_schema()
    from app.main import app

    with TestClient(app) as c:
        yield c


def _login(client, username, password="Owner@12345"):
    r = client.post(
        "/api/v1/auth/login", data=login_form(client, username, password)
    )
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.cookies['uep_session']}"}


def _make_contractor_user(db, *, username, contractor_id):
    from app.models.reference import Role, User

    role = db.query(Role).filter(Role.name == CONTRACTOR).one()
    user = db.query(User).filter(User.username == username).one_or_none()
    if user is None:
        user = User(
            username=username,
            password_hash=hash_password("Owner@12345"),
            first_name="Field", family_name=username,
            role_id=role.id, sees_all_provinces=False,
            contractor_id=contractor_id,
            status=user_status.ACTIVE,
        )
        db.add(user)
    else:
        user.contractor_id = contractor_id
    db.flush()
    return user


def _make_staff_user(db, *, role_name, username):
    from app.models.reference import Role, User

    role = db.query(Role).filter(Role.name == role_name).one()
    if db.query(User).filter(User.username == username).first() is None:
        db.add(User(
            username=username,
            password_hash=hash_password("Owner@12345"),
            first_name=role_name, family_name="User",
            role_id=role.id, sees_all_provinces=True,
            status=user_status.ACTIVE,
        ))


@pytest.fixture(scope="module")
def world(client):
    """Two drive-test contractors, staff users, and a fresh-site factory."""
    from app.models.reference import Contractor, Province

    db = SessionLocal()
    try:
        alpha = db.query(Contractor).filter(Contractor.name == "Alpha DT").one_or_none()
        if alpha is None:
            alpha = Contractor(name="Alpha DT", type="drive_test")
            db.add(alpha)
        beta = db.query(Contractor).filter(Contractor.name == "Beta DT").one_or_none()
        if beta is None:
            beta = Contractor(name="Beta DT", type="drive_test")
            db.add(beta)
        db.flush()

        province = db.query(Province).first()

        _make_staff_user(db, role_name=PM_ROLE, username="my_pm")
        _make_staff_user(db, role_name=COORDINATOR, username="my_coord")
        _make_staff_user(db, role_name=ADMIN, username="my_admin")
        alpha_user = _make_contractor_user(db, username="my_alpha", contractor_id=alpha.id)
        beta_user = _make_contractor_user(db, username="my_beta", contractor_id=beta.id)
        # A contractor account with no company at all.
        no_co_user = _make_contractor_user(db, username="my_noco", contractor_id=None)
        db.commit()

        out = {
            "province_id": province.id if province else None,
            "alpha_id": alpha.id,
            "beta_id": beta.id,
            "alpha_user": alpha_user.id,
            "beta_user": beta_user.id,
            "no_co_user": no_co_user.id,
        }
    finally:
        db.close()
    return out



pytestmark = pytest.mark.ssv_required
PDF = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF"


def _site(world, villages=2):
    from app.models.workitem import Site, WorkItem, Village

    db = SessionLocal()
    try:
        code = f"SSV-{db.query(Site).count():04d}"
        site = Site(site_code=code, province_id=world["province_id"])
        db.add(site)
        db.flush()
        wi = WorkItem(site_id=site.id, site_type="Greenfield", requested_technology="2G", last_stage=C.STAGE_PERM_ONAIR)
        db.add(wi)
        db.flush()
        ids = []
        for n in range(villages):
            v = Village(work_item_id=wi.id, village_code=f"{900 + n}", village_name=f"V{n}", target_classification=C.TARGET_PURE)
            db.add(v)
            db.flush()
            ids.append(v.id)
        db.commit()
        return wi.id, ids
    finally:
        db.close()


def _ready_for_dt(client, world, villages=2):
    wi, ids = _site(world, villages)
    r = client.post("/api/v1/hc/assignments", headers=_login(client, "my_pm"), json={"contractor_id": world["alpha_id"], "work_item_ids": [wi]})
    task = r.json()["tasks"][0]["id"]
    client.post(f"/api/v1/hc/tasks/{task}/result", headers=_login(client, "my_pm"), json={"technology_results": [{"technology": "2G", "result": "Normal"}]})
    client.post(f"/api/v1/hc/tasks/{task}/review", headers=_login(client, "my_pm"), json={"problem_categories": []})
    r = client.post("/api/v1/work-items/assign", headers=_login(client, "my_pm"), json={"work_item_ids": [wi], "contractor_id": world["alpha_id"], "assignment_type": "official"})
    assert r.status_code == 200, r.text
    return wi, ids


def _send(client, wi, pairs, user="my_alpha", comment=None):
    data = {"execution_date": date.today().isoformat(), "village_ids": [str(v) for v, _ in pairs]}
    if comment:
        data["comment"] = comment
    files = [("files", (name, io.BytesIO(PDF if name.endswith(".pdf") else b"x"), "application/octet-stream")) for _, name in pairs]
    return client.post(f"/api/v1/work-items/{wi}/drive-test/upload", headers=_login(client, user), data=data, files=files)


def test_missing_village_is_refused_and_named(client, world):
    wi, (a, b) = _ready_for_dt(client, world)
    r = _send(client, wi, [(a, "a.pdf")])
    assert r.status_code == 422 and "V1" in r.json()["detail"]
    assert _send(client, wi, []).status_code == 422


def test_wrong_type_and_repeated_village_are_refused(client, world):
    wi, (a, b) = _ready_for_dt(client, world)
    assert _send(client, wi, [(a, "a.pdf"), (b, "b.exe")]).status_code == 422
    assert _send(client, wi, [(a, "a.pdf"), (a, "b.pdf")]).status_code == 422
    assert _send(client, wi, [(a, "a.pdf"), (999999, "b.pdf")]).status_code == 422


def test_one_report_per_village_is_accepted_and_listed(client, world):
    wi, (a, b) = _ready_for_dt(client, world)
    r = _send(client, wi, [(a, "a.pdf"), (b, "b.pdf")])
    assert r.status_code == 200, r.text
    dt = r.json()["drive_test_id"]
    rows = client.get(f"/api/v1/drive-tests/{dt}/ssv", headers=_login(client, "my_pm")).json()
    assert sorted(x["village_id"] for x in rows) == sorted([a, b])
    z = client.get(f"/api/v1/drive-tests/{dt}/ssv.zip", headers=_login(client, "my_pm"))
    assert z.status_code == 200 and z.content[:2] == b"PK"


def test_resend_after_send_back_replaces_only_some_villages(client, world):
    wi, (a, b) = _ready_for_dt(client, world)
    dt = _send(client, wi, [(a, "a.pdf"), (b, "b.pdf")]).json()["drive_test_id"]
    r = client.post(f"/api/v1/drive-tests/{dt}/coordinator-review", headers=_login(client, "my_pm"), json={"decision": "Returned", "comment": "wrong report"})
    assert r.status_code == 200, r.text
    assert _send(client, wi, [(b, "b2.pdf")]).status_code == 422  # needs the "what changed" comment
    r = _send(client, wi, [(b, "b2.pdf")], comment="new report for V1")
    assert r.status_code == 200, r.text
    rows = client.get(f"/api/v1/drive-tests/{r.json()['drive_test_id']}/ssv", headers=_login(client, "my_pm")).json()
    assert {x["village_id"]: x["filename"] for x in rows} == {a: "a.pdf", b: "b2.pdf"}


def test_other_contractor_cannot_read_the_reports(client, world):
    wi, (a, b) = _ready_for_dt(client, world)
    dt = _send(client, wi, [(a, "a.pdf"), (b, "b.pdf")]).json()["drive_test_id"]
    assert client.get(f"/api/v1/drive-tests/{dt}/ssv", headers=_login(client, "my_beta")).status_code == 404


def test_sent_back_queue_row_lists_the_villages_whose_report_is_kept(client, world):
    wi, (a, b) = _ready_for_dt(client, world)
    dt = _send(client, wi, [(a, "a.pdf"), (b, "b.pdf")]).json()["drive_test_id"]
    client.post(f"/api/v1/drive-tests/{dt}/coordinator-review", headers=_login(client, "my_pm"), json={"decision": "Returned", "comment": "redo"})
    rows = client.get("/api/v1/drive-tests/my/queue?tab=todo", headers=_login(client, "my_alpha")).json()
    row = next(r for r in rows if r["work_item_id"] == wi)
    assert row["status"] == "sent_back" and row["ssv_kept"] == sorted([a, b])
