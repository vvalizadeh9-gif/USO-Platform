"""UEP-62: automatic SSV submission to ICT.

UEP-63: counted as sent only when the Mojri tracker says so; Ready = approved in UEP, the CPM-only list,
"Send to ICT after all", missing ICT folder, the package (Persian folders, ICT
only, Comment = folder), the link (roles, expiry, revoke), the letter text.

Run with:  cd backend && pytest tests/test_ssv_package.py -q
"""
import io
import os
import sys
import zipfile
from datetime import datetime, timedelta, timezone

import pytest

os.environ["DATABASE_URL"] = "sqlite:////tmp/uep_ssv_package_pytest.db"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON, func, select  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402
from openpyxl import load_workbook  # noqa: E402

from app.core.database import SessionLocal  # noqa: E402
from app.services.submissions.package import folder  # noqa: E402
from tests.conftest import create_schema, sample_cpm_path  # noqa: E402
from tests.test_submissions import _login, _user  # noqa: E402

pytestmark = pytest.mark.ssv_required

DB_FILE = "/tmp/uep_ssv_package_pytest.db"
API = "/api/v1/submissions"
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
TEHRAN = "تهران"
V: dict[str, int] = {}


def _zip(**files: str) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for name, text in files.items():
            z.writestr(name.replace("__", "/"), text)
    return buf.getvalue()


def _cpm_import(client, admin):
    path = sample_cpm_path()
    if path is None:
        return None
    with open(path, "rb") as f:
        r = client.post("/api/v1/admin/cpm/import", headers=admin,
                        files={"file": ("CPM.xlsx", f.read(), XLSX)})
    assert r.status_code == 200, r.text
    return r


@pytest.fixture(scope="module")
def client():
    if os.path.exists(DB_FILE):
        os.remove(DB_FILE)
    create_schema()
    from app.main import app

    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="module")
def who(client):
    admin = _login(client, "admin", "Admin@12345")
    first = _cpm_import(client, admin)  # the first import: the cut-over
    _seed()
    pm, _ = _user(client, admin, "pmuser", "PM")
    owner, owner_id = _user(client, admin, "amir", "Coordinator")
    other, _ = _user(client, admin, "tehranco", "Coordinator", provinces=[TEHRAN])
    assert client.put(f"{API}/owner", headers=pm, json={"user_id": owner_id}).status_code == 200
    return {"admin": admin, "pm": pm, "owner": owner, "other": other, "imported": first is not None}


def _seed() -> None:
    """``ict`` and ``noict`` approved in UEP with SSVs; ``cpm`` DT done in CPM only."""
    from app.models.reference import Province
    from app.models.workitem import DriveTest, DriveTestEvidence, Site, Village, WorkItem
    from app.services import evidence_store

    db = SessionLocal()
    try:
        tehran = db.execute(select(Province.id).where(Province.name == TEHRAN)).scalar()

        def site(label, ssv=None):
            s = Site(site_code=f"S-{label}", province_id=tehran)
            db.add(s)
            db.flush()
            wi = WorkItem(site_id=s.id, site_type="New Site", dt_status="Done", current_stage="New")
            db.add(wi)
            db.flush()
            v = Village(work_item_id=wi.id, village_code=f"{label}-0", village_name=f"آبادی {label}",
                        target_classification="هدف")
            db.add(v)
            db.flush()
            V[label] = v.id
            if ssv is not None:
                dt = DriveTest(work_item_id=wi.id, status="Approved", is_active=True)
                db.add(dt)
                db.flush()
                stored = evidence_store.store(db, f"{label}.zip", ssv)
                db.add(DriveTestEvidence(drive_test_id=dt.id, village_id=v.id, sha256=stored["sha256"],
                                         stored_path=stored["stored_path"], original_filename=f"{label}.zip",
                                         content_type="application/zip", size_bytes=stored["size_bytes"],
                                         uploaded_at=datetime.now(timezone.utc)))

        site("ict", _zip(**{"X__Ict__a.txt": "ict", "X__Ict__logs__b.txt": "log", "X__CRA__c.txt": "cra"}))
        site("noict", _zip(**{"X__CRA__c.txt": "cra"}))
        site("cpm")
        site("notdt")
        db.query(WorkItem).filter(WorkItem.id == db.get(Village, V["notdt"]).work_item_id).update(
            {"dt_status": "Ongoing"})
        db.commit()
    finally:
        db.close()


def _counted() -> int:
    from app.models.workitem import Village

    with SessionLocal() as db:
        return db.execute(select(func.count()).where(Village.counted_as_sent_import_id.isnot(None))).scalar()


def test_folder_names_are_persian_and_windows_safe():
    assert folder("كرمانشاه") == "کرمانشاه"
    assert folder("آذربايجان\u200cغربی") == "آذربایجان\u200cغربی"
    assert folder(' a/b\\c:*?"<>|d ') == "abcd"


def test_first_cpm_import_counts_nothing(client, who):
    assert _counted() == 0


def _tracker(village_ids):
    """A Mojri import run listing ``village_ids`` on the ICT side; returns what apply did."""
    from app.models.mojri import IN_TRACKER, MojriImportRun, MojriTrackerStatus
    from app.services.submissions import mojri_link

    with SessionLocal() as db:
        db.query(MojriTrackerStatus).delete()
        run = MojriImportRun(filename="m.xlsx", file_date=datetime.now().date())
        db.add(run)
        db.flush()
        for vid in village_ids:
            db.add(MojriTrackerStatus(village_id=vid, ict_status=IN_TRACKER, cra_status="not_in_tracker",
                                      source_import_id=run.id))
        db.flush()
        out = mojri_link.apply(db, set(village_ids), run.file_date, run.id)
        db.commit()
        return out


def _ready_ids(client, who):
    return {v["id"] for s in client.get(f"{API}/ready", headers=who["pm"]).json()["sites"] for v in s["villages"]}


def test_counted_as_sent_follows_the_mojri_tracker(client, who):
    from app.models.submission import SubmissionItem

    assert V["ict"] in _ready_ids(client, who)  # not in the tracker: Ready
    out = _tracker([V["ict"], V["cpm"], V["notdt"]])
    assert (out["outside_uep"], out["mismatch"]) == (2, 1)
    assert V["ict"] not in _ready_ids(client, who)  # in the tracker: not Ready
    with SessionLocal() as db:  # a flag only: no item, no sent date, aging unchanged
        assert db.execute(select(func.count(SubmissionItem.id))).scalar() == 0
    cpm = client.get(f"{API}/cpm-only", headers=who["pm"]).json()
    assert {r["village_id"]: r["counted"] for r in cpm["rows"]}[V["cpm"]] is True
    assert [r["village_id"] for r in cpm["mismatch"]] == [V["notdt"]]
    out = _tracker([V["cpm"]])  # re-import re-computes
    assert (out["counted"], out["uncounted"]) == (1, 1)
    assert V["ict"] in _ready_ids(client, who)
    r = client.post(f"{API}/counted/clear", headers=who["owner"], json={"village_ids": [V["cpm"]]})
    assert r.json() == {"cleared": 1} and _counted() == 0
    _tracker([])


def test_ready_holds_only_villages_approved_in_uep_with_their_ssv(client, who):
    sites = client.get(f"{API}/ready", headers=who["pm"]).json()["sites"]
    ssv = {v["id"]: v["ssv"] for s in sites for v in s["villages"]}
    assert ssv == {V["ict"]: True, V["noict"]: True}
    cpm = client.get(f"{API}/cpm-only", headers=who["pm"]).json()
    assert {r["village_id"]: r["counted"] for r in cpm["rows"]}[V["cpm"]] is False


def test_a_village_without_ict_folder_cannot_enter_a_batch(client, who):
    r = client.post(f"{API}/batches", headers=who["owner"], json={"village_ids": [V["noict"]]})
    assert r.status_code == 422 and "SSV has no ICT folder" in r.json()["detail"]
    r = client.post(f"{API}/batches", headers=who["owner"], json={"village_ids": [V["cpm"]]})
    assert r.status_code == 409  # not Ready


def test_the_package_link_streams_ict_files_only_in_persian_folders(client, who):
    number = client.post(f"{API}/batches", headers=who["owner"], json={"village_ids": [V["ict"]]}).json()["number"]
    assert client.post(f"{API}/batches/{number}/link", headers=who["other"]).status_code == 403
    link = client.post(f"{API}/batches/{number}/link", headers=who["owner"]).json()
    detail = client.get(f"{API}/batches/{number}", headers=who["pm"]).json()
    assert detail["link"]["token"] == link["token"]
    assert f"بسته شماره {number}" in detail["letter_text"] and f"استان {TEHRAN}: 1 سایت، 1 روستا" in detail["letter_text"]

    assert client.get(f"{API}/packages/{link['token']}", headers=who["other"]).status_code == 403
    r = client.get(f"{API}/packages/{link['token']}", headers=who["pm"])
    assert r.status_code == 200, r.text
    z = zipfile.ZipFile(io.BytesIO(r.content))
    base = f"{TEHRAN}/S-ict/ICT/ict-0/"
    assert sorted(z.namelist()) == sorted([
        f"MTN_Irancell_Drive_Test_{number}.xlsx", "README.txt", base + "a.txt", base + "logs/b.txt"])
    assert z.read(base + "a.txt") == b"ict"
    sheet = load_workbook(io.BytesIO(z.read(f"MTN_Irancell_Drive_Test_{number}.xlsx"))).active
    assert sheet.cell(2, 18).value == base

    from app.models.acceptance import AuditLog

    with SessionLocal() as db:
        assert db.execute(select(func.count(AuditLog.id)).where(
            AuditLog.action == "EVIDENCE_DOWNLOADED", AuditLog.module == "Submissions")).scalar() == 1


def test_the_link_expires_and_can_be_revoked(client, who):
    from app.models.submission import SubmissionPackageLink

    number = client.get(f"{API}/batches", headers=who["pm"]).json()["rows"][0]["number"]
    token = client.post(f"{API}/batches/{number}/link", headers=who["owner"]).json()["token"]
    with SessionLocal() as db:
        link = db.execute(select(SubmissionPackageLink).where(SubmissionPackageLink.token == token)).scalar_one()
        link.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
        db.commit()
    assert client.get(f"{API}/packages/{token}", headers=who["pm"]).status_code == 410
    token = client.post(f"{API}/batches/{number}/link", headers=who["owner"]).json()["token"]
    assert client.delete(f"{API}/batches/{number}/link", headers=who["owner"]).json() == {"revoked": 1}
    assert client.get(f"{API}/packages/{token}", headers=who["pm"]).status_code == 410
