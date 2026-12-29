"""UEP-52: an SSV report per village is mandatory when a contractor sends a drive test.
UEP-85: each is uploaded on its own and has to pass Resolution 283 first.

Run with:  cd backend && pytest tests/test_dt_ssv.py -q
"""
import io
import os
import sys
import zipfile
from datetime import date, datetime, timezone

import pytest
from openpyxl import load_workbook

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
from app.models.workitem import DriveTestReport  # noqa: E402
from app.services import cpm_columns as C  # noqa: E402
from tests.conftest import create_schema, login_form  # noqa: E402
from tests.report_fixture import report, ssv_zip  # noqa: E402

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

def _site(world, villages=2):
    from app.models.workitem import Site, WorkItem, Village

    db = SessionLocal()
    try:
        code = f"SSV-{db.query(Site).count():04d}"
        site = Site(site_code=code, province_id=world["province_id"])
        db.add(site)
        db.flush()
        wi = WorkItem(site_id=site.id, site_type="Greenfield", requested_technology="2G3G4G", last_stage=C.STAGE_PERM_ONAIR)
        db.add(wi)
        db.flush()
        ids = []
        for n in range(villages):
            v = Village(work_item_id=wi.id, village_code=f"{252416 + n}", village_name=f"V{n}", target_classification=C.TARGET_PURE)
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
    client.post(f"/api/v1/hc/tasks/{task}/result", headers=_login(client, "my_pm"), json={"technology_results": [{"technology": t, "result": "Normal"} for t in ("2G", "3G", "4G")]})
    client.post(f"/api/v1/hc/tasks/{task}/review", headers=_login(client, "my_pm"), json={"problem_categories": []})
    r = client.post("/api/v1/work-items/assign", headers=_login(client, "my_pm"), json={"work_item_ids": [wi], "contractor_id": world["alpha_id"], "assignment_type": "official"})
    assert r.status_code == 200, r.text
    return wi, ids


def _put(client, wi, village, name="report.xlsx", user="my_alpha", code=252416, content=None, **made):
    content = report(f"SSV_{code}_V", **made) if content is None else content
    return client.put(f"/api/v1/work-items/{wi}/villages/{village}/report", headers=_login(client, user),
                      files={"file": (name, io.BytesIO(content), "application/octet-stream")})


def _send(client, wi, comment=None, user="my_alpha"):
    body = {"execution_date": date.today().isoformat(), **({"comment": comment} if comment else {})}
    return client.post(f"/api/v1/work-items/{wi}/drive-test", headers=_login(client, user), json=body)


def _both(client, wi, a, b):
    assert _put(client, wi, a, "a.xlsx").status_code == 200
    assert _put(client, wi, b, "b.zip", code=252417, content=ssv_zip(report("SSV_252417_V"))).status_code == 200


def _todo(client, wi, user="my_alpha"):
    rows = client.get("/api/v1/drive-tests/my/queue?tab=todo", headers=_login(client, user)).json()
    return next(r for r in rows if r["work_item_id"] == wi)


def test_missing_village_is_refused_and_named(client, world):
    wi, (a, b) = _ready_for_dt(client, world)
    assert _send(client, wi).status_code == 422
    assert _put(client, wi, a).status_code == 200
    r = _send(client, wi)
    assert r.status_code == 422 and "V1" in r.json()["detail"] and "V0" not in r.json()["detail"]


def test_a_red_report_says_why_and_does_not_count(client, world):
    wi, (a, b) = _ready_for_dt(client, world)
    _both(client, wi, a, b)
    r = _put(client, wi, a, counts={"RSCP": (900, 0, 100, 0)})
    assert r.status_code == 200 and r.json()["status"] == "red"
    assert [c["label"] for c in r.json()["criteria"] if not c["ok"]] == ["3G signal level"]
    # It replaced the green one, so the village needs a report again.
    assert [x["village_id"] for x in _todo(client, wi)["ssv_ready"]] == [b]
    assert _send(client, wi).status_code == 422


def test_what_cannot_be_checked_is_refused(client, world):
    wi, (a, b) = _ready_for_dt(client, world)
    assert _put(client, wi, a, "a.pdf", content=b"%PDF-1.4").status_code == 422
    # The village a report names is not compared for now.
    assert _put(client, wi, b).json()["status"] == "green"
    assert _put(client, wi, 999999).status_code == 404
    assert _put(client, wi, a, user="my_beta").status_code in (403, 404)


def test_a_report_over_the_limit_is_refused(client, world, monkeypatch):
    from app.core.config import get_settings

    wi, (a, _) = _ready_for_dt(client, world)
    monkeypatch.setattr(get_settings(), "max_report_mb", 1)
    r = _put(client, wi, a, content=b"PK\x03\x04" + b"0" * (1024 * 1024))
    assert r.status_code == 422 and "1 MB" in r.json()["detail"]


def test_files_with_the_drive_test_do_not_go_around_the_check(client, world):
    wi, _ = _ready_for_dt(client, world)
    r = client.post(f"/api/v1/work-items/{wi}/drive-test/upload", headers=_login(client, "my_alpha"),
                    data={"execution_date": date.today().isoformat()}, files=[("files", ("a.png", io.BytesIO(PNG), "image/png"))])
    assert r.status_code == 422


def test_checked_reports_wait_for_the_form_and_can_be_taken_back(client, world):
    wi, (a, b) = _ready_for_dt(client, world)
    _both(client, wi, a, b)
    ready = _todo(client, wi)["ssv_ready"]
    assert {r["village_id"]: r["name"] for r in ready} == {a: "a.xlsx", b: "b.zip"}
    assert all(r["check"]["status"] == "green" for r in ready)
    assert client.delete(f"/api/v1/work-items/{wi}/villages/{a}/report", headers=_login(client, "my_alpha")).status_code == 204
    assert [r["village_id"] for r in _todo(client, wi)["ssv_ready"]] == [b]


def test_a_report_of_an_earlier_assignment_does_not_count(client, world):
    from app.models.workitem import DriveTestReport

    wi, (a, b) = _ready_for_dt(client, world)
    _both(client, wi, a, b)
    with SessionLocal() as db:
        db.query(DriveTestReport).filter(DriveTestReport.village_id == a).update(
            {"uploaded_at": datetime(2020, 1, 1, tzinfo=timezone.utc)})
        db.commit()
    assert [r["village_id"] for r in _todo(client, wi)["ssv_ready"]] == [b]
    assert _send(client, wi).status_code == 422


def test_green_reports_are_sent_with_their_result(client, world):
    from app.models.workitem import DriveTestReport

    wi, (a, b) = _ready_for_dt(client, world)
    _both(client, wi, a, b)
    r = _send(client, wi)
    assert r.status_code == 200, r.text
    dt = r.json()["drive_test_id"]
    rows = client.get(f"/api/v1/drive-tests/{dt}/ssv", headers=_login(client, "my_pm")).json()
    assert {x["village_id"]: x["check"]["passed"] for x in rows} == {a: 12, b: 12}
    listed = client.get("/api/v1/drive-test/tests?tab=review", headers=_login(client, "my_pm")).json()["rows"]
    row = next(x for x in listed if x["work_item_id"] == wi)
    # CPM writes them in one word, "2G3G4G"; the review draws one line for each.
    assert row["technologies"] == ["2G", "3G", "4G"]
    assert [x["check"]["status"] for x in row["reports"]] == ["green", "green"]
    with SessionLocal() as db:
        assert db.query(DriveTestReport).filter(DriveTestReport.work_item_id == wi).count() == 0
    z = client.get(f"/api/v1/drive-tests/{dt}/ssv.zip", headers=_login(client, "my_pm"))
    assert z.status_code == 200
    assert zipfile.ZipFile(io.BytesIO(z.content)).namelist() == [f"{a}_a.xlsx", f"{b}_b.zip"]
    audit = rows[0]["check"]["audit"]
    assert audit["sent_by"] and audit["checked_at"] and "Resolution 283" in audit["rules"] and len(audit["sha256"]) == 64
    sheet = client.get(f"/api/v1/drive-tests/{dt}/result.xlsx", headers=_login(client, "my_pm"))
    assert sheet.status_code == 200, sheet.text
    book = load_workbook(io.BytesIO(sheet.content))
    reports = list(book["Reports"].iter_rows(min_row=2, values_only=True))
    assert [r[2:5] for r in reports] == [("Passed", 12, 12)] * 2 and reports[0][10] == audit["sha256"]
    assert len(list(book["Items"].iter_rows(min_row=2))) == 24
    # Nothing can be added while it waits for approval.
    assert _put(client, wi, a).status_code == 409


def test_resend_after_send_back_replaces_only_some_villages(client, world):
    wi, (a, b) = _ready_for_dt(client, world)
    _both(client, wi, a, b)
    dt = _send(client, wi).json()["drive_test_id"]
    r = client.post(f"/api/v1/drive-tests/{dt}/coordinator-review", headers=_login(client, "my_pm"), json={"decision": "Returned", "comment": "wrong report"})
    assert r.status_code == 200, r.text
    row = _todo(client, wi)
    assert row["status"] == "sent_back" and row["ssv_kept"] == sorted([a, b]) and row["ssv_ready"] == []
    assert _put(client, wi, b, "b2.xlsx", code=252417).status_code == 200
    assert _send(client, wi).status_code == 422  # needs the "what changed" comment
    r = _send(client, wi, comment="new report for V1")
    assert r.status_code == 200, r.text
    rows = client.get(f"/api/v1/drive-tests/{r.json()['drive_test_id']}/ssv", headers=_login(client, "my_pm")).json()
    assert {x["village_id"]: x["filename"] for x in rows} == {a: "a.xlsx", b: "b2.xlsx"}


def test_an_earlier_report_that_was_never_checked_is_asked_for_again(client, world):
    from app.models.workitem import DriveTestEvidence

    wi, (a, b) = _ready_for_dt(client, world)
    _both(client, wi, a, b)
    dt = _send(client, wi).json()["drive_test_id"]
    with SessionLocal() as db:
        db.query(DriveTestEvidence).filter(DriveTestEvidence.village_id == a).update({"report_check": None})
        db.commit()
    client.post(f"/api/v1/drive-tests/{dt}/coordinator-review", headers=_login(client, "my_pm"), json={"decision": "Returned", "comment": "redo"})
    assert _todo(client, wi)["ssv_kept"] == [b]


def test_other_contractor_cannot_read_the_reports(client, world):
    wi, (a, b) = _ready_for_dt(client, world)
    _both(client, wi, a, b)
    dt = _send(client, wi).json()["drive_test_id"]
    assert client.get(f"/api/v1/drive-tests/{dt}/ssv", headers=_login(client, "my_beta")).status_code == 404
    assert client.get(f"/api/v1/drive-tests/{dt}/result.xlsx", headers=_login(client, "my_beta")).status_code == 404


def test_only_the_villages_the_form_lists_need_a_report(client, world):
    """A site can have more villages than the drive test's targets: one that is
    not a target, and one listed again for another technology."""
    from app.models.workitem import Village

    wi, (target,) = _ready_for_dt(client, world, villages=1)
    with SessionLocal() as db:
        db.add_all([
            Village(work_item_id=wi, village_code="999001", village_name="Not a target", target_classification="هدف (Verbally)"),
            Village(work_item_id=wi, village_code="252416", village_name="V0", target_classification=C.TARGET_PURE),
        ])
        db.commit()
        extra = [v.id for v in db.query(Village).filter(Village.work_item_id == wi, Village.id != target)]
    listed = [v["id"] for v in _todo(client, wi)["villages"]]
    record = client.get(f"/api/v1/explorer/sites/{wi}", headers=_login(client, "my_pm")).json()
    assert listed == [target] == [v["id"] for v in record["workflow"]["ssv_villages"]]
    assert all(_put(client, wi, village).status_code == 404 for village in extra)
    assert _put(client, wi, target).status_code == 200
    r = _send(client, wi)
    assert r.status_code == 200, r.text


def test_a_site_without_a_target_village_still_needs_its_reports(client, world):
    from app.models.workitem import Village

    wi, (village,) = _ready_for_dt(client, world, villages=1)
    with SessionLocal() as db:
        db.get(Village, village).target_classification = None
        db.commit()
    assert [v["id"] for v in _todo(client, wi)["villages"]] == [village]
    assert _send(client, wi).status_code == 422
    assert _put(client, wi, village).status_code == 200
    assert _send(client, wi).status_code == 200


# -- one ZIP for the whole site --------------------------------------------

GOOD, FAILS = report(), report(averages={"LTE-FTP-DL": 100})


def _site_zip(codes, *, reports=None, leave_out=(), ict="ICT", named=lambda c: f"{c}_Gel") -> bytes:
    """``leave_out``: (village code, folder) pairs that the ZIP does not have."""
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as archive:
        archive.writestr("E1/MTN/secret.txt", b"mtn only")
        for code in codes:
            for folder, name, content in (("Log file", "drive.nmf", b"log"), ("KML", "route.kml", b"kml"),
                                          ("Report", f"{named(code)}.xlsx", (reports or {}).get(code, GOOD))):
                if (code, folder) not in leave_out:
                    archive.writestr(f"E1/{ict}/{named(code)}/{folder}/{name}", content)
    return out.getvalue()


def _send_zip(client, wi, content, user="my_alpha", size=4096):
    who, base = _login(client, user), f"/api/v1/work-items/{wi}/site-zip"
    parts = []
    for at in range(0, len(content), size):
        r = client.post(f"{base}/parts", files={"file": ("part", content[at:at + size])}, headers=who)
        if r.status_code != 200:
            return r, parts
        parts.append(r.json()["part"])
    return client.post(base, json={"parts": parts}, headers=who), parts


def _results(response):
    assert response.status_code == 200, response.text
    return {v["village_id"]: v["error"] or v["check"]["status"] for v in response.json()["villages"]}


def test_a_site_zip_checks_every_village_and_waits_to_be_sent(client, world):
    from app.models.stored_file import StoredFile
    from app.services import evidence_store

    wi, (a, b) = _ready_for_dt(client, world)
    r, parts = _send_zip(client, wi, _site_zip(["252416", "252417"]))
    assert _results(r) == {a: "green", b: "green"}
    with SessionLocal() as db:
        assert not db.query(StoredFile).filter(StoredFile.sha256.in_(parts)).count()
        rows = evidence_store.sizes(db, [x.sha256 for x in db.query(DriveTestReport).filter_by(work_item_id=wi)])
        assert len(rows) == 2
    assert [x["name"] for x in _todo(client, wi)["ssv_ready"]] == ["252416_Gel.zip", "252417_Gel.zip"]
    assert _send(client, wi).status_code == 200


def test_each_village_keeps_its_own_files_and_no_mtn_folder(client, world):
    from app.services import evidence_store
    from app.services.submissions import package

    wi, (a, _b) = _ready_for_dt(client, world)
    assert _send_zip(client, wi, _site_zip(["252416", "252417"]))[0].status_code == 200
    with SessionLocal() as db:
        kept = db.query(DriveTestReport).filter_by(village_id=a).one()
        with zipfile.ZipFile(io.BytesIO(evidence_store.read(db, kept.stored_path))) as archive:
            assert sorted(archive.namelist()) == [
                "ict/252416_Gel/KML/route.kml", "ict/252416_Gel/Log file/drive.nmf", "ict/252416_Gel/Report/252416_Gel.xlsx"]
            assert sorted(rel for rel, _ in package.ict_files(archive))[0] == "252416_Gel/KML/route.kml"
        assert package._own_folder(kept) == "252416_Gel"


@pytest.mark.parametrize("made, expected", [
    ({"leave_out": [("252417", "KML")]}, "KML folder missing"),
    ({"leave_out": [("252417", "Log file")]}, "Log file folder missing"),
    ({"leave_out": [("252417", "Report")]}, "Report folder missing"),
    ({"reports": {"252417": FAILS}}, "red"),
    ({"reports": {"252417": b"not a workbook"}}, "No drive test report found in this file. Upload the regulator's Excel form, or the ZIP that has it."),
])
def test_one_bad_village_keeps_nothing(client, world, made, expected):
    wi, (a, b) = _ready_for_dt(client, world)
    assert _results(_send_zip(client, wi, _site_zip(["252416", "252417"], **made))[0]) == {a: "green", b: expected}
    assert _todo(client, wi)["ssv_ready"] == []
    assert _send(client, wi).status_code == 422


def test_a_village_folder_must_start_with_the_village_id(client, world):
    wi, (a, b) = _ready_for_dt(client, world)
    content = _site_zip(["252416", "252417"], named=lambda c: f"Gel_{c}" if c == "252417" else c)
    assert _results(_send_zip(client, wi, content)[0]) == {a: "green", b: "Wrong folder name"}


@pytest.mark.parametrize("content, said", [
    (b"PK not really", "ZIP cannot be opened"),
    (_site_zip(["252416"], ict="other"), "ICT folder missing"),
])
def test_a_zip_that_cannot_be_used(client, world, content, said):
    wi, _ = _ready_for_dt(client, world)
    r, _parts = _send_zip(client, wi, content)
    assert r.status_code == 422 and r.json()["detail"] == said


def test_limits_and_unknown_parts(client, world, monkeypatch):
    from app.core.config import get_settings

    wi, _ = _ready_for_dt(client, world)
    r = client.post(f"/api/v1/work-items/{wi}/site-zip", json={"parts": ["0" * 64]}, headers=_login(client, "my_alpha"))
    assert r.status_code == 409
    monkeypatch.setattr(get_settings(), "max_site_zip_mb", 1)
    r, _parts = _send_zip(client, wi, b"x" * (2 * 1024 * 1024), size=1024 * 1024)
    assert r.status_code == 422 and r.json()["detail"] == "ZIP larger than 1 MB"


def test_another_contractor_cannot_upload_a_zip(client, world):
    wi, _ = _ready_for_dt(client, world)
    r, parts = _send_zip(client, wi, _site_zip(["252416", "252417"]), user="my_beta")
    assert r.status_code in (403, 404) and parts == []


def _rar(name: str) -> bytes:
    """``site.rar`` is ``_site_zip(["252416", "252417"])`` with folders named ``<code>_ده``,
    packed by WinRAR (RAR5, solid); ``site-password.rar`` is the same with a password."""
    with open(os.path.join(os.path.dirname(__file__), "fixtures", name), "rb") as held:
        return held.read()


def test_a_site_rar_is_kept_as_each_village_zip(client, world):
    from app.services import evidence_store

    wi, (a, b) = _ready_for_dt(client, world)
    assert _results(_send_zip(client, wi, _rar("site.rar"))[0]) == {a: "green", b: "green"}
    with SessionLocal() as db:
        kept = db.query(DriveTestReport).filter_by(village_id=a).one()
        assert kept.original_filename == "252416_ده.zip"
        with zipfile.ZipFile(io.BytesIO(evidence_store.read(db, kept.stored_path))) as archive:
            assert sorted(archive.namelist()) == [
                "ict/252416_ده/KML/route.kml", "ict/252416_ده/Log file/drive.nmf", "ict/252416_ده/Report/252416_ده.xlsx"]
    assert _send(client, wi).status_code == 200


@pytest.mark.parametrize("content", [_rar("site-password.rar"), _rar("site.rar")[:2000], b"Rar!\x1a\x07\x01\x00" + b"junk" * 100])
def test_a_rar_that_cannot_be_opened(client, world, content):
    wi, _ = _ready_for_dt(client, world)
    r, _parts = _send_zip(client, wi, content)
    assert r.status_code == 422 and r.json()["detail"] == "RAR cannot be opened"


def test_rar_limits(client, world, monkeypatch):
    from app.core.config import get_settings
    from app.services import dt_site_zip

    wi, _ = _ready_for_dt(client, world)
    monkeypatch.setattr(dt_site_zip, "MAX_REZIPPED", 0)
    r, _parts = _send_zip(client, wi, _rar("site.rar"))
    assert r.status_code == 422 and r.json()["detail"] == "RAR is too large when opened"
    monkeypatch.setattr(get_settings(), "max_site_zip_mb", 1)
    r, _parts = _send_zip(client, wi, _rar("site.rar")[:8] + b"x" * (2 * 1024 * 1024), size=1024 * 1024)
    assert r.status_code == 422 and r.json()["detail"] == "ZIP larger than 1 MB"
