"""UEP-83: letter files after sending, sharing chosen villages, the
contractor's own submissions.

Run with:  cd backend && pytest tests/test_uep83_submissions.py -q
"""
import io
import os
import sys
import zipfile
from datetime import date, datetime, timedelta, timezone

import pytest

os.environ["DATABASE_URL"] = "sqlite:////tmp/uep83_submissions_pytest.db"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON, select  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402
from openpyxl import load_workbook  # noqa: E402

from app.core import jalali  # noqa: E402
from app.core.database import SessionLocal  # noqa: E402
from tests.conftest import create_schema  # noqa: E402
from tests.test_submissions import _login, _user  # noqa: E402

DB_FILE = "/tmp/uep83_submissions_pytest.db"
API = "/api/v1/submissions"
TEHRAN, FARS, HADAF = "تهران", "فارس", "هدف"
PDF = b"%PDF-1.4\n%letter\n"
#: label -> village id; label -> work item id; company -> contractor id
V: dict[str, int] = {}
W: dict[str, int] = {}
C: dict[str, int] = {}


def _ssv(*names: str) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for name in names:
            z.writestr(name, name)
    return buf.getvalue()


#: site: (province, company, the SSV file of each village or None)
SITES = {
    "a": (TEHRAN, "Alpha", [("a0.zip", _ssv("x/ICT/log.txt", "x/CRA/no.txt")), ("a1.zip", _ssv("ict/one.txt"))]),
    "b": (TEHRAN, "Alpha", [("b0.pdf", PDF), None]),
    "c": (FARS, "Beta", [("c0.zip", _ssv("ICT/c.txt"))]),
}


@pytest.fixture(scope="module")
def client():
    if os.path.exists(DB_FILE):
        os.remove(DB_FILE)
    create_schema()
    from app.main import app

    with TestClient(app) as c:
        _seed()
        yield c


def _seed() -> None:
    from app.models.reference import Contractor, Province
    from app.models.workitem import Assignment, DriveTest, DriveTestEvidence, Site, Village, WorkItem
    from app.services import evidence_store

    now = datetime.now(timezone.utc)
    with SessionLocal() as db:
        provinces = {p.name: p.id for p in db.query(Province).all()}
        for name in ("Alpha", "Beta"):
            row = Contractor(name=name, type="drive_test")
            db.add(row)
            db.flush()
            C[name] = row.id
        for label, (province, company, files) in SITES.items():
            site = Site(site_code=f"S-{label}", province_id=provinces[province])
            db.add(site)
            db.flush()
            wi = WorkItem(site_id=site.id, site_type="New Site", dt_status="Done", current_stage="DT Done",
                          dt_date_gregorian=date(2026, 9, 1))
            db.add(wi)
            db.flush()
            W[label] = wi.id
            db.add(Assignment(work_item_id=wi.id, assignment_type="official", contractor_id=C[company],
                              assigned_at=now - timedelta(days=60), is_active=True))
            dt = DriveTest(work_item_id=wi.id, status="Approved", is_active=True)
            db.add(dt)
            db.flush()
            for n, file in enumerate(files):
                v = Village(work_item_id=wi.id, village_code=f"{label}-{n}", village_name=f"آبادی {label}{n}",
                            target_classification=HADAF)
                db.add(v)
                db.flush()
                V[f"{label}{n}"] = v.id
                if file:
                    stored = evidence_store.store(db, *file)
                    db.add(DriveTestEvidence(
                        drive_test_id=dt.id, village_id=v.id, sha256=stored["sha256"],
                        stored_path=stored["stored_path"], original_filename=file[0],
                        size_bytes=stored["size_bytes"], uploaded_at=now))
        # Site a was first given to Beta, then to Alpha.
        db.add(Assignment(work_item_id=W["a"], assignment_type="official", contractor_id=C["Alpha"],
                          assigned_at=now, is_active=True))
        db.query(Assignment).filter(Assignment.work_item_id == W["a"], Assignment.assigned_at < now).update(
            {"contractor_id": C["Beta"], "is_active": False})
        db.commit()


def _contractor(client, admin, username, company):
    roles = client.get("/api/v1/reference/roles", headers=admin).json()
    r = client.post("/api/v1/admin/users", headers=admin, json={
        "username": username, "password": "Test-Role-Passw0rd", "first_name": company, "family_name": "User",
        "role_id": next(x["id"] for x in roles if x["name"] == "Contractor"),
        "contractor_id": C[company], "sees_all_provinces": False, "province_ids": [],
    })
    assert r.status_code == 201, r.text
    return _login(client, username)


@pytest.fixture(scope="module")
def who(client):
    admin = _login(client, "admin", "Admin@12345")
    pm, _ = _user(client, admin, "pmuser", "PM")
    owner, owner_id = _user(client, admin, "amir", "Coordinator")
    other, _ = _user(client, admin, "tehranco", "Coordinator", provinces=[TEHRAN])
    assert client.put(f"{API}/owner", headers=pm, json={"user_id": owner_id}).status_code == 200
    return {"pm": pm, "owner": owner, "other": other,
            "alpha": _contractor(client, admin, "alpha1", "Alpha"),
            "beta": _contractor(client, admin, "beta1", "Beta")}


def _ids(*labels):
    return [V[x] for x in labels]


def _share(client, h, path, labels, **more):
    return client.post(f"{API}/share{path}", headers=h, json={"village_ids": _ids(*labels), **more})


def _names(content: bytes) -> set[str]:
    return set(zipfile.ZipFile(io.BytesIO(content)).namelist())


# ----- Share chosen villages -------------------------------------------------


def test_the_panel_counts_reports_and_offers_the_rows(client, who):
    r = _share(client, who["pm"], "", ["a0", "a1", "b0", "b1", "c0"])
    assert r.status_code == 200, r.text
    body = r.json()
    assert (body["villages"], body["sites"], body["reports"]) == (5, 3, 3)
    assert body["excel_name"].startswith("SSV_5_villages_14")
    assert len(body["table"]) == 6 and len(body["table"][0]) == 18
    assert body["link"] is None


@pytest.mark.parametrize("labels", [["a0"], ["a0", "a1", "c0"], ["a0", "a1", "b0", "b1", "c0"]])
def test_excel_rows_are_the_chosen_villages(client, who, labels):
    r = _share(client, who["pm"], "/excel", labels)
    assert r.status_code == 200, r.text
    rows = list(load_workbook(io.BytesIO(r.content)).active.iter_rows(min_row=2, values_only=True))
    assert [x[1] for x in rows] == [f"{x[0]}-{x[1]}" for x in labels]


def test_zip_holds_only_the_chosen_villages_and_names_those_without_files(client, who):
    r = _share(client, who["owner"], "/zip", ["a0", "b0", "b1"])
    assert r.status_code == 200, r.text
    names = _names(r.content)
    assert f"{TEHRAN}/S-a/ICT/a-0/log.txt" in names
    assert not any("a-1" in n or "CRA" in n for n in names)
    readme = zipfile.ZipFile(io.BytesIO(r.content)).read("README.txt").decode()
    assert "b-0" in readme and "b-1" in readme and "a-0" not in readme


def test_a_village_outside_the_scope_refuses_the_whole_request(client, who):
    for path in ("", "/excel"):
        assert _share(client, who["other"], path, ["a0"]).status_code == 200
        assert _share(client, who["other"], path, ["a0", "c0"]).status_code == 404
    r = client.post(f"{API}/share", headers=who["pm"], json={"village_ids": [999999]})
    assert r.status_code == 404


def test_only_who_acts_in_submissions_shares_files(client, who):
    for path in ("/link", "/zip"):
        assert _share(client, who["other"], path, ["a0"]).status_code == 403
    for path in ("", "/link", "/excel", "/zip"):
        assert _share(client, who["alpha"], path, ["a0"]).status_code == 403


def test_a_village_link_opens_its_villages_expires_and_can_be_turned_off(client, who):
    from app.models.submission import SubmissionPackageLink

    first = _share(client, who["owner"], "/link", ["a1", "c0"]).json()
    assert _share(client, who["pm"], "", ["c0", "a1"]).json()["link"]["token"] == first["token"]
    assert _share(client, who["pm"], "", ["a1"]).json()["link"] is None
    r = client.get(f"{API}/packages/{first['token']}", headers=who["pm"])
    assert r.status_code == 200 and r.headers["content-disposition"].count("SSV_2_villages_") == 1
    assert {n for n in _names(r.content) if "/" in n} == {
        f"{TEHRAN}/S-a/ICT/a-1/one.txt", f"{FARS}/S-c/ICT/c-0/c.txt"}

    second = _share(client, who["owner"], "/link", ["a1", "c0"]).json()  # turns the first off
    assert client.get(f"{API}/packages/{first['token']}", headers=who["pm"]).status_code == 410
    assert client.delete(f"{API}/share/link/{second['id']}", headers=who["other"]).status_code == 403
    assert client.delete(f"{API}/share/link/{second['id']}", headers=who["owner"]).status_code == 200
    assert client.get(f"{API}/packages/{second['token']}", headers=who["pm"]).status_code == 410

    third = _share(client, who["owner"], "/link", ["a1", "c0"]).json()
    with SessionLocal() as db:
        db.get(SubmissionPackageLink, third["id"]).expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
        db.commit()
    assert client.get(f"{API}/packages/{third['token']}", headers=who["pm"]).status_code == 410


# ----- Letters ---------------------------------------------------------------


def _file(client, h, number, kind, name="letter.pdf", content=PDF):
    return client.post(f"{API}/batches/{number}/letters/{kind}/file", headers=h,
                       files={"file": (name, content, "application/pdf")})


@pytest.fixture(scope="module")
def batch(client, who):
    """A batch with a village whose report has no ICT folder, as old batches have."""
    from app.services.submissions import package

    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(package, "SSV_REQUIRED", False)
        r = client.post(f"{API}/batches", headers=who["owner"], json={"village_ids": _ids("a0", "a1", "b0")})
    assert r.status_code == 201, r.text
    return r.json()["number"]


def test_a_whole_batch_is_shared_under_its_own_name(client, who, batch):
    labels = ["a0", "a1", "b0"]
    link = _share(client, who["owner"], "/link", labels, batch=batch).json()
    detail = client.get(f"{API}/batches/{batch}", headers=who["pm"]).json()
    assert detail["link"]["token"] == link["token"]
    assert _share(client, who["pm"], "", labels, batch=batch).json()["excel_name"] == (
        f"MTN_Irancell_Drive_Test_{batch}.xlsx")
    assert _share(client, who["pm"], "", ["a0"], batch=batch).status_code == 409


def test_removing_a_village_turns_the_draft_link_off(client, who):
    number = client.post(f"{API}/batches", headers=who["owner"],
                         json={"village_ids": _ids("b1", "c0")}).json()["number"]
    link = client.post(f"{API}/batches/{number}/link", headers=who["owner"]).json()
    assert client.delete(f"{API}/batches/{number}/villages/{V['c0']}", headers=who["owner"]).status_code == 200
    assert client.get(f"{API}/packages/{link['token']}", headers=who["pm"]).status_code == 410
    assert client.post(f"{API}/batches/{number}/cancel", headers=who["owner"]).status_code == 200


def test_a_letter_file_needs_a_sent_batch_but_no_date(client, who, batch):
    assert _file(client, who["owner"], batch, "mtn").status_code == 409  # still a draft
    r = client.post(f"{API}/batches/{batch}/send", headers=who["owner"],
                    data={"mtn_letter_no": "1405/1", "mtn_letter_date": date.today().isoformat()})
    assert r.status_code == 200, r.text
    letters = client.get(f"{API}/batches/{batch}", headers=who["pm"]).json()["letters"]
    assert letters["mtn"]["file_id"] is None and letters["mtn"]["file_name"] is None
    for kind in ("ict", "cra"):
        assert _file(client, who["owner"], batch, kind).status_code == 200  # UEP-120: before its date
        r = client.post(f"{API}/batches/{batch}/letters/{kind}", headers=who["owner"],
                        data={"no": "9", "date": date.today().isoformat()})
        assert r.status_code == 200, r.text
    assert _file(client, who["owner"], batch, "other").status_code == 404


@pytest.mark.parametrize("kind", ["mtn", "ict", "cra"])
def test_a_letter_file_is_added_replaced_and_audited(client, who, batch, kind):
    from app.models.acceptance import AuditLog

    first = _file(client, who["owner"], batch, kind, "one.pdf").json()["file_id"]
    second = _file(client, who["pm"], batch, kind, "two.pdf", PDF + b"2").json()["file_id"]
    letter = client.get(f"{API}/batches/{batch}", headers=who["pm"]).json()["letters"][kind]
    assert (letter["file_id"], letter["file_name"], letter["date"]) == (second, "two.pdf", date.today().isoformat())
    # The replaced file stays stored.
    assert client.get(f"{API}/files/{first}", headers=who["pm"]).content == PDF
    column = f"{kind}_letter_file_id"
    with SessionLocal() as db:
        entry = db.execute(
            select(AuditLog).where(AuditLog.module == "Submissions").order_by(AuditLog.id.desc()).limit(1)
        ).scalar_one()
        assert (entry.old_value[column], entry.new_value[column]) == (first, second)


def test_a_wrong_or_large_file_and_the_wrong_person_are_refused(client, who, batch, monkeypatch):
    assert _file(client, who["owner"], batch, "mtn", "a.zip", _ssv("a")).status_code == 400
    assert _file(client, who["owner"], batch, "mtn", "a.pdf", b"not a pdf").status_code == 400
    from app.core.config import get_settings

    limit = get_settings().max_upload_mb
    assert _file(client, who["owner"], batch, "mtn", "a.pdf", PDF + b"0" * (limit * 1024 * 1024)).status_code == 400
    assert _file(client, who["other"], batch, "mtn").status_code == 403
    assert _file(client, who["alpha"], batch, "mtn").status_code == 403


# ----- The contractor's own list ----------------------------------------------


def test_a_contractor_sees_only_its_company_and_no_letter(client, who, batch):
    r = client.get(f"{API}/mine", headers=who["alpha"])
    assert r.status_code == 200, r.text
    assert "1405/1" not in r.text and "file" not in r.text
    sites = {s["site_code"]: s for s in r.json()["sites"]}
    assert set(sites) == {"S-a", "S-b"}
    assert (sites["S-a"]["submitted"], sites["S-a"]["total"]) == (2, 2)
    assert (sites["S-b"]["submitted"], sites["S-b"]["total"]) == (1, 2)
    assert r.json()["submitted"] == 1
    village = sites["S-a"]["villages"][0]
    assert (village["batch_number"], village["letter_date"]) == (batch, date.today().isoformat())
    # Beta once held S-a; its drive test is Alpha's now.
    assert {s["site_code"] for s in client.get(f"{API}/mine", headers=who["beta"]).json()["sites"]} == {"S-c"}


def test_a_village_found_in_mojri_counts_as_submitted(client, who):
    from app.models.mojri import IN_TRACKER, MojriImportRun, MojriTrackerStatus

    with SessionLocal() as db:
        run = MojriImportRun(filename="m.xlsx", file_date=date.today())
        db.add(run)
        db.flush()
        db.add(MojriTrackerStatus(village_id=V["b1"], ict_status=IN_TRACKER, cra_status="not_in_tracker",
                                  source_import_id=run.id))
        db.commit()
    assert client.get(f"{API}/mine", headers=who["alpha"]).json()["submitted"] == 2


def test_mine_is_the_contractors_page_and_the_rest_stays_closed(client, who):
    assert client.get(f"{API}/mine", headers=who["owner"]).status_code == 403
    for path in ("summary", "ready", "batches", "follow-up"):
        assert client.get(f"{API}/{path}", headers=who["alpha"]).status_code == 403
    assert client.get(f"{API}/files/99999", headers=who["alpha"]).status_code == 404


# ----- The submission part of a site's history ---------------------------------


def _history(client, h, label):
    r = client.get(f"/api/v1/hc/sites/{W[label]}/history", headers=h)
    assert r.status_code == 200, r.text
    return r.json()


def test_history_goes_on_to_ict_with_the_letter_also_for_a_contractor(client, who, batch):
    staff, theirs = _history(client, who["pm"], "a"), _history(client, who["alpha"], "a")
    sent = next(e for e in staff if e["kind"] == "submitted")
    assert sent["title"] == f"2 villages submitted in batch #{batch}" and sent["detail"] == "Letter 1405/1"
    assert (sent["phase"], sent["subject"]) == ("submission", "2")
    # UEP-120: a contractor may see the letters.
    assert next(e for e in theirs if e["kind"] == "submitted")["detail"] == "Letter 1405/1"


def test_raise_and_send_again_are_on_record(client, who, batch):
    from app.models.submission import SubmissionBatch, SubmissionItem

    long_ago = date.today() - timedelta(days=90)
    with SessionLocal() as db:
        row = db.execute(select(SubmissionBatch).where(SubmissionBatch.number == batch)).scalar_one()
        item = db.execute(select(SubmissionItem).where(SubmissionItem.village_id == V["b0"])).scalar_one()
        row.mtn_letter_date = item.sent_at = long_ago
        item_id = item.id
        db.commit()
    body = {"item_ids": [item_id], "note": "Call 1405/77"}
    assert client.post(f"{API}/follow-up/raise", headers=who["owner"], json=body).status_code == 200
    assert client.post(f"{API}/follow-up/resend", headers=who["owner"],
                       json={"item_ids": [item_id]}).status_code == 200
    kinds = [e["kind"] for e in _history(client, who["pm"], "b") if e["phase"] == "submission"]
    assert set(kinds) == {"submitted", "raised", "resent"} and kinds[-1] == "submitted"
    assert "1405/77" in str(_history(client, who["pm"], "b"))
    assert "1405/77" not in str(_history(client, who["alpha"], "b"))


# ----- UEP-120: sent before the letter ------------------------------------------


def _detail(client, who, number):
    return client.get(f"{API}/batches/{number}", headers=who["pm"]).json()


def _letter(client, who, number, kind, no, day):
    r = client.post(f"{API}/batches/{number}/letters/{kind}", headers=who["owner"], data={"no": no, "date": day.isoformat()})
    assert r.status_code == 200, r.text


def _explorer(client, h, **params):
    r = client.get("/api/v1/explorer/sites", headers=h, params=params)
    assert r.status_code == 200, r.text
    return {row["site_code"]: row["ssv"] for row in r.json()["items"]}


@pytest.fixture(scope="module")
def unsigned(client, who):
    """A batch marked as sent before MTN signed its letter."""
    number = client.post(f"{API}/batches", headers=who["owner"], json={"village_ids": _ids("c0")}).json()["number"]
    assert _explorer(client, who["pm"])["S-c"] == "none"
    r = client.post(f"{API}/batches/{number}/send", headers=who["owner"])
    assert r.status_code == 200 and r.json()["status"] == "sent", r.text
    return number


def test_a_batch_goes_without_its_letter(client, who, unsigned):
    today = jalali.tehran_today().isoformat()
    detail = _detail(client, who, unsigned)
    assert (detail["status"], detail["days_since_sent"]) == ("sent", 0)
    assert (detail["letters"]["sent_on"], detail["letters"]["mtn"]["date"]) == (today, None)
    row = next(b for b in client.get(f"{API}/batches", headers=who["pm"]).json()["rows"] if b["number"] == unsigned)
    assert (row["letters"]["sent_on"], row["letters_recorded"]) == (today, 0)
    cycle = client.get(f"{API}/summary", headers=who["pm"]).json()["cycle"]
    assert (cycle["last_number"], cycle["last_date"], cycle["day"]) == (unsigned, today, 0)
    assert client.post(f"{API}/batches/{unsigned}/send", headers=who["owner"]).json()["status"] == "already_sent"


def test_the_pdf_opens_for_the_contractor_of_its_sites_only(client, who, unsigned):
    file_id = _file(client, who["owner"], unsigned, "mtn").json()["file_id"]
    assert client.get(f"{API}/files/{file_id}", headers=who["beta"]).content == PDF
    assert client.get(f"{API}/files/{file_id}", headers=who["alpha"]).status_code == 404
    [send] = client.get(f"/api/v1/explorer/sites/{W['c']}", headers=who["beta"]).json()["journey"]["sent_to_ict"]
    assert send["mtn"] == {"no": None, "date": None, "file_id": file_id}


def test_the_letters_date_is_the_day_it_went(client, who, unsigned):
    from app.models.submission import SubmissionItem

    signed = jalali.tehran_today() - timedelta(days=5)
    _letter(client, who, unsigned, "mtn", "1405/9", signed)
    detail = _detail(client, who, unsigned)
    assert (detail["letters"]["mtn"]["no"], detail["letters"]["sent_on"], detail["days_since_sent"]) == (
        "1405/9", signed.isoformat(), 5)
    with SessionLocal() as db:
        assert db.execute(select(SubmissionItem.sent_at).where(
            SubmissionItem.village_id == V["c0"], SubmissionItem.superseded_at.is_(None))).scalar_one() == signed


def test_explorer_shows_finds_and_sorts_by_who_has_the_letter(client, who, unsigned):
    pm, today = who["pm"], jalali.tehran_today()
    assert _explorer(client, pm)["S-c"] == "ict_hq"
    _letter(client, who, unsigned, "ict", "77", today)
    assert _explorer(client, pm, ssv="ict") == {"S-c": "ict"}
    _letter(client, who, unsigned, "cra", "78", today)
    assert _explorer(client, who["beta"], ssv="cra")["S-c"] == "cra"
    ranks = [("none", "ict_hq", "ict", "cra").index(p) for p in _explorer(client, pm, sort="ssv", dir="desc").values()]
    assert ranks == sorted(ranks, reverse=True) and ranks[0] == 3
    # The cursor goes over the same order.
    first = client.get("/api/v1/explorer/sites", headers=pm, params={"sort": "ssv", "limit": 1}).json()
    rest = client.get("/api/v1/explorer/sites", headers=pm, params={"sort": "ssv", "cursor": first["next_cursor"]}).json()
    assert len(first["items"] + rest["items"]) == first["total"]


def test_a_village_sent_again_is_not_late_in_its_old_batch(client, who, batch):
    detail = _detail(client, who, batch)
    assert (detail["mojri"]["resent"], detail["mojri"]["follow_up"]) == (1, 0)
    assert detail["status"] == "sent"
