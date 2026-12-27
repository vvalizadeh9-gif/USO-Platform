"""UEP-104: comments only where a result is rejected, the CPM history of ICT
and CRA, correcting a recorded result, and the Excel file of every page.

Run with:  cd backend && pytest tests/test_uep104_acceptance_history.py -q
"""
import io
import os
import sys
from datetime import date, datetime, timedelta, timezone
from uuid import uuid4

import pytest

DB_PATH = "/tmp/uep104_pytest.db"
os.environ["DATABASE_URL"] = f"sqlite:///{DB_PATH}"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402
from openpyxl import load_workbook  # noqa: E402

from app.core.database import SessionLocal  # noqa: E402
from app.models.acceptance import Acceptance, CpmImportBatch  # noqa: E402
from app.models.acceptance_case import AcceptanceCase, AcceptanceCaseEvent  # noqa: E402
from app.models.cpm_acceptance import CpmAcceptanceRecord  # noqa: E402
from app.models.reference import Contractor, Province  # noqa: E402
from app.models.workitem import Site, Village, WorkItem  # noqa: E402
from app.services import cpm_acceptance_history as cpm_history  # noqa: E402
from tests.conftest import create_schema, login_form  # noqa: E402

API = "/api/v1/acceptance"
PASSWORD = "Test-Fixture-Passphrase"
ONAIR = "راه_اندازی_دائم"
IDS: dict[str, int] = {}


@pytest.fixture(scope="module")
def client():
    if os.path.exists(DB_PATH):
        os.remove(DB_PATH)
    create_schema()
    from app.main import app

    with TestClient(app) as c:
        with SessionLocal() as db:
            p1, p2 = Province(name="HistProv1"), Province(name="HistProv2")
            ca, cb = (Contractor(name=n, type="drive_test") for n in ("Hist A", "Hist B"))
            db.add_all([p1, p2, ca, cb])
            db.commit()
            IDS.update(p1=p1.id, p2=p2.id, ca=ca.id, cb=cb.id)
        yield c


def _login(client, username, password=PASSWORD) -> dict:
    r = client.post("/api/v1/auth/login", data=login_form(client, username, password))
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.cookies['uep_session']}"}


@pytest.fixture(scope="module")
def who(client):
    admin = _login(client, "admin", "Admin@12345")
    roles = {r["name"]: r["id"] for r in client.get("/api/v1/reference/roles", headers=admin).json()}

    def user(username, role, provinces=None, contractor_id=None):
        r = client.post("/api/v1/admin/users", headers=admin, json={
            "username": username, "password": PASSWORD, "first_name": username.title(), "family_name": role,
            "role_id": roles[role], "contractor_id": contractor_id, "sees_all_provinces": provinces is None,
            "province_ids": provinces or []})
        assert r.status_code == 201, r.text
        return _login(client, username)

    return {
        "pm": user("histpm", "PM"), "coord": user("histcoord", "Coordinator", [IDS["p1"]]),
        "other": user("histother", "Coordinator", [IDS["p2"]]),
        "co": user("histco", "Contractor", contractor_id=IDS["ca"]),
        "power": user("histpower", "CpgPower"),
    }


def _village(label, tech="2G4G", province="p1") -> int:
    with SessionLocal() as db:
        site = Site(site_code=f"HS-{label}", province_id=IDS[province])
        village = Village(village_code=f"H-{label}", village_name=f"روستا {label}", target_classification="هدف",
                          ict_status="NotFiled")
        village.work_item = WorkItem(
            site=site, site_type="Target", requested_technology=tech, dt_status="Done", last_stage=ONAIR,
            dt_sc_contractor_id=IDS["ca"], dt_date_gregorian=date(2020, 1, 1), current_stage="DT Done")
        db.add(village)
        db.commit()
        return village.id


def _said(status, cells=(None, None), no=None, day=None, comment=None) -> cpm_history.Statement:
    return cpm_history.Statement(status, {"2G": cells[0], "3G": None, "4G": cells[1]}, no, day, comment)


def _cpm(village_id, said, days_ago=30) -> int:
    """One CPM file that says ``said`` of the village's ICT."""
    at = datetime.now(timezone.utc) - timedelta(days=days_ago)
    with SessionLocal() as db:
        batch = CpmImportBatch(filename="CPM.xlsx")
        db.add(batch)
        db.flush()
        added = cpm_history.record(db, batch, at, {(village_id, "ICT"): (said, ["2G", "4G"])})
        db.commit()
        return added


def _cpm_result(village_id, status, **statement) -> int:
    """A result that came with a CPM file, as the import leaves it."""
    with SessionLocal() as db:
        db.get(Village, village_id).ict_status = status
        for tech in ("2G", "4G"):
            db.add(Acceptance(village_id=village_id, technology=tech, ict_status=status, cra_status="Pending"))
        db.commit()
    assert _cpm(village_id, _said(status, **statement)) == 1
    with SessionLocal() as db:
        return -db.query(CpmAcceptanceRecord).filter_by(village_id=village_id).one().id


def _sync(client, who):
    return client.get(f"{API}/inbox", headers=who["pm"], params={"authority": "ICT", "view": "villages"}).json()


def _file(client, h, items, comment="") -> dict:
    return client.post(f"{API}/cases/update", headers=h, json={
        "authority": "ICT", "comment": comment, "letter_no": "7001", "letter_date": "1405/08/21", "items": items})


def _filings(client, h, **params) -> dict:
    r = client.get(f"{API}/filings", headers=h, params={"authority": "ICT", "month": "all", **params})
    assert r.status_code == 200, r.text
    return r.json()


def _detail(client, h, filing_id) -> dict:
    r = client.get(f"{API}/filings/{filing_id}", headers=h)
    assert r.status_code == 200, r.text
    return r.json()


def _correct(client, h, filing_id, **body):
    return client.post(f"{API}/filings/{filing_id}/correct", headers=h, json={
        "techs": {"2G": "approved", "4G": "approved"}, "letter_no": "7001", "letter_date": "2026-11-12",
        "reason": "Typed wrong", "request_id": uuid4().hex, **body})


def _fields(response) -> list[str]:
    return [e["field"] for e in response.json()["detail"]["errors"]]


# --------------------------------------------------------------------------
# Comments
# --------------------------------------------------------------------------
def test_an_approved_village_needs_no_comment_and_a_rejected_one_does(client, who):
    good, bad = _village("c1"), _village("c2")
    _sync(client, who)
    items = [{"village_id": good, "techs": {"2G": "approved", "4G": "approved"}},
             {"village_id": bad, "techs": {"2G": "approved", "4G": "rejected"}, "category": "ict_route"}]
    refused = _file(client, who["co"], items)
    assert refused.status_code == 400
    assert [(e["field"], e["village_id"]) for e in refused.json()["detail"]["errors"]] == [("comment", bad)]
    items[0]["comment"], items[1]["comment"] = "Signed on site", "4G route is not complete"
    assert _file(client, who["co"], items).status_code == 200
    rows = {r["village_id"]: r for r in _filings(client, who["co"])["rows"]}
    assert _detail(client, who["co"], rows[good]["submission_id"])["comment"] == "Signed on site"
    assert _detail(client, who["co"], rows[bad]["submission_id"])["comment"] == "4G route is not complete"


def test_a_filing_without_a_comment_is_in_the_history_and_not_applied_twice(client, who):
    village = _village("c3")
    _sync(client, who)
    body = {"authority": "ICT", "village_ids": [village], "choice": "approved", "letter_no": "7002",
            "letter_date": "1405/08/21", "request_id": "same"}
    first = client.post(f"{API}/cases/update", headers=who["co"], json=body)
    assert first.status_code == 200 and first.json()["in_validation"] == [village]
    assert client.post(f"{API}/cases/update", headers=who["co"], json=body).json()["replayed"] is True
    steps = client.get(f"{API}/cases/{village}/history", headers=who["co"], params={"authority": "ICT"}).json()["steps"]
    assert "filed" in [s["kind"] for s in steps]


# --------------------------------------------------------------------------
# The CPM history
# --------------------------------------------------------------------------
def test_a_file_that_says_the_same_adds_nothing_whatever_the_order():
    village = _village("h1")
    rejected, approved = _said("Reject", no="1"), _said("Approved", ("2G", "4G"), no="2")
    assert [_cpm(village, rejected, 60), _cpm(village, rejected, 50), _cpm(village, approved, 40)] == [1, 0, 1]
    # An older file, read later, says what the first one said: that began earlier.
    assert _cpm(village, rejected, 90) == 0
    assert _cpm(village, _said(None), 10) == 0
    with SessionLocal() as db:
        rows = db.query(CpmAcceptanceRecord).filter_by(village_id=village).order_by("recorded_at").all()
        assert [r.letter_number for r in rows] == ["1", "2"]
        assert (datetime.now() - rows[0].recorded_at.replace(tzinfo=None)).days >= 89


def test_a_cpm_row_is_read_word_for_word():
    from app.services.cpm_import import cpm_letter_day

    row = {"ict_status": " Reject  - ReDrive ", "ict_2g": "2G", "ict_3g": 0, "ict_4g": "Reject",
           "ict_letter_number": 512.0, "ict_letter_date": "1405/08/21", "ict_comment": 0}
    said = cpm_history.read_row(row.get, "ICT", cpm_letter_day)
    assert (said.status, said.letter_number, said.letter_date, said.comment) == (
        "Reject - ReDrive", "512", date(2026, 11, 12), None)
    assert said.techs(["2G", "4G"]) == {"2G": "Approved", "4G": "Rejected"}


def test_history_holds_cpm_results_next_to_uep_work(client, who):
    village = _village("h2")
    _cpm(village, _said("Pending"), 60)
    _cpm(village, _said("Reject", ("2G", None), no="88", comment="Route"), 40)
    _sync(client, who)
    assert _file(client, who["co"], [{"village_id": village, "techs": {"2G": "approved", "4G": "approved"}}]).status_code == 200
    page = _filings(client, who["pm"], q="H-h2")
    # A pending file is no result, so it is not a row.
    assert [(r["source"], r["status"], r["filed_by"] == "CPM file") for r in page["rows"]] == [
        ("uep", "waiting", False), ("cpm", "confirmed", True)]
    assert page["counts"] == {"waiting": 1, "confirmed": 1, "returned": 0} and page["total"] == 2
    cpm_row = page["rows"][1]
    assert cpm_row["submission_id"] < 0 and cpm_row["letter_no"] == "88"
    assert cpm_row["techs"] == [{"tech": "2G", "result": "approved"}, {"tech": "4G", "result": "rejected"}]
    story = _detail(client, who["pm"], cpm_row["submission_id"])["chain"]
    assert [s["title"] for s in story] == ["Pending in the CPM file", "Rejected in the CPM file", "Result filed"]
    assert story == _detail(client, who["pm"], page["rows"][0]["submission_id"])["chain"]
    assert _filings(client, who["other"], q="H-h2")["rows"] == []
    assert client.get(f"{API}/filings/{cpm_row['submission_id']}", headers=who["other"]).status_code == 404


def test_the_kept_files_are_read_once(client, monkeypatch):
    from app.services import daily_jobs, evidence_store

    village = _village("h3")
    with SessionLocal() as db:
        db.add(CpmImportBatch(filename="old.xlsx", source_sha256="a" * 64))
        db.add(CpmImportBatch(filename="broken.xlsx", source_sha256="b" * 64))
        db.commit()
    monkeypatch.setattr(evidence_store, "read_digest", lambda _db, sha: sha.encode())

    def statements(content, _villages):
        if content.startswith(b"b"):
            raise ValueError("not a workbook")
        return {(village, "ICT"): (_said("Approved", ("2G", "4G")), ["2G", "4G"])}

    monkeypatch.setattr(cpm_history, "_file_statements", statements)
    with SessionLocal() as db:
        assert daily_jobs.read_kept_cpm_files(db) == 2
        assert daily_jobs.read_kept_cpm_files(db) == 0
        assert db.query(CpmAcceptanceRecord).filter_by(village_id=village).count() == 1


# --------------------------------------------------------------------------
# Corrections
# --------------------------------------------------------------------------
def test_who_may_correct(client, who):
    village = _village("k1")
    result = _cpm_result(village, "Approved", cells=("2G", "4G"), no="7001", day=date(2026, 11, 12))
    _sync(client, who)
    assert _detail(client, who["pm"], result)["can_correct"] and _detail(client, who["coord"], result)["can_correct"]
    assert not _detail(client, who["co"], result)["can_correct"]
    change = {"letter_no": "7009"}
    assert _correct(client, who["co"], result, **change).status_code == 403
    assert _correct(client, who["other"], result, **change).status_code == 404
    assert _correct(client, who["power"], result, **change).status_code == 403
    assert _correct(client, who["coord"], result, **change).status_code == 200


def test_a_cpm_approval_corrected_to_rejected_goes_back_to_work(client, who):
    village = _village("k2")
    result = _cpm_result(village, "Approved", cells=("2G", "4G"), no="7001", day=date(2026, 11, 12))
    _sync(client, who)
    techs = {"2G": "approved", "4G": "rejected"}
    assert _fields(_correct(client, who["pm"], result, techs=techs)) == ["comment"]
    assert _fields(_correct(client, who["pm"], result, techs=techs, comment="No 4G")) == ["category"]
    assert _fields(_correct(client, who["pm"], result, letter_no="1", reason=" ")) == ["reason"]
    assert _fields(_correct(client, who["pm"], result, letter_date="2036-01-01")) == ["letter_date"]
    assert _fields(_correct(client, who["pm"], result)) == ["nothing"]
    body = {"techs": techs, "comment": "No 4G", "category": "ict_route", "request_id": "once"}
    assert _correct(client, who["pm"], result, **body).status_code == 200
    assert _correct(client, who["pm"], result, **body).status_code == 200  # a retry

    with SessionLocal() as db:
        case = db.query(AcceptanceCase).filter_by(village_id=village, authority="ICT").one()
        assert (case.state, case.basket_role, case.category.code) == ("rejected", "Contractor", "ict_route")
        assert db.get(Village, village).ict_status == "Rejected"
        assert {a.technology: (a.ict_status, a.ict_source) for a in db.query(Acceptance).filter_by(village_id=village)} == {
            "2G": ("Approved", "App"), "4G": ("Rejected", "App")}
        assert db.query(AcceptanceCaseEvent).filter_by(case_id=case.id, kind="corrected").count() == 1
    detail = _detail(client, who["pm"], result)
    assert detail["corrected"] and detail["comment"] == "No 4G" and detail["why"] == {"reason": "Route", "owner": "Contractor"}
    first, corrected = detail["chain"]
    assert first["title"] == "Approved in the CPM file" and first["sub"] == "2G approved, 4G approved"
    assert corrected["title"].startswith("Corrected by") and corrected["note"] == "Typed wrong"
    assert {"name": "4G", "from": "Approved", "to": "Rejected"} in corrected["changes"]
    row = next(r for r in _sync(client, who)["rows"] if r["village_id"] == village)
    assert row["status_bucket"] == "rejected" and row["rejected"]["comment"] == "No 4G"
    # The next file still says approved: UEP's own result stays, and nothing is added.
    assert _cpm(village, _said("Approved", ("2G", "4G"), no="7001", day=date(2026, 11, 12)), 1) == 0


def test_only_the_newest_result_can_be_corrected_and_not_while_one_waits(client, who):
    village = _village("k3")
    _sync(client, who)
    rejected = [{"village_id": village, "techs": {"2G": "approved", "4G": "rejected"},
                 "category": "ict_route", "comment": "No 4G"}]
    assert _file(client, who["pm"], rejected).status_code == 200
    first = _filings(client, who["pm"], q="H-k3")["rows"][0]["submission_id"]
    assert _detail(client, who["pm"], first)["can_correct"]
    assert _file(client, who["co"], [{"village_id": village, "techs": {"4G": "approved"}}]).status_code == 200
    assert not _detail(client, who["pm"], first)["can_correct"]
    assert _correct(client, who["pm"], first, letter_no="1").status_code == 409


def test_a_uep_rejection_corrected_to_approved_leaves_the_work(client, who):
    village = _village("k4")
    _sync(client, who)
    assert _file(client, who["pm"], [{"village_id": village, "techs": {"2G": "approved", "4G": "rejected"},
                                      "category": "ict_route", "comment": "No 4G"}]).status_code == 200
    filing = _filings(client, who["pm"], q="H-k4")["rows"][0]["submission_id"]
    assert _correct(client, who["coord"], filing, comment="").status_code == 200
    assert village not in {r["village_id"] for r in _sync(client, who)["rows"]}
    detail = _detail(client, who["pm"], filing)
    assert detail["why"] is None and detail["comment"] is None
    assert [s["title"].split(" by ")[0] for s in detail["chain"]] == ["Result recorded", "Corrected"]
    assert detail["chain"][0]["sub"].endswith("2G approved, 4G rejected")
    steps = client.get(f"{API}/cases/{village}/history", headers=who["pm"], params={"authority": "ICT"}).json()["steps"]
    assert steps[-1]["kind"] == "corrected" and steps[-1]["changes"]


# --------------------------------------------------------------------------
# Export
# --------------------------------------------------------------------------
def _sheet(client, h, **params) -> tuple[list, list[list]]:
    r = client.get(f"{API}/village-list/export.xlsx", headers=h, params={"authority": "ICT", **params})
    assert r.status_code == 200, r.text
    rows = [list(row) for row in load_workbook(io.BytesIO(r.content)).active.iter_rows(min_row=5, values_only=True)]
    return rows[0], rows[1:]


def test_every_page_exports_the_villages_it_shows(client, who):
    shown = _sync(client, who)["rows"]
    head, rows = _sheet(client, who["pm"], view="todo")
    assert head[:5] == ["Village ID", "Village", "Site ID", "Province", "DT contractor"] and "From" not in head
    assert [r[0] for r in rows] == [r["village_code"] for r in shown]
    _head, rejected = _sheet(client, who["pm"], view="todo", bucket="rejected")
    assert {r[0] for r in rejected} == {r["village_code"] for r in shown if r["status_bucket"] == "rejected"}
    row = next(dict(zip(head, r, strict=True)) for r in rejected if r[0] == "H-k2")
    assert (row["4G"], row["Letter number"], row["Why rejected"], row["Comment"]) == ("Rejected", "7001", "Route", "No 4G")

    head, rows = _sheet(client, who["pm"], view="history", month="all")
    assert head[-1] == "From" and len(rows) == _filings(client, who["pm"])["total"]
    assert {r[-1] for r in rows} == {"CPM file", "UEP"} and all(r[4] == "Hist A" for r in rows)

    _head, rows = _sheet(client, who["pm"], view="validation")
    assert {r[0] for r in rows} == {"H-c1", "H-c2", "H-c3", "H-h2", "H-k3"}
    _head, rows = _sheet(client, who["coord"], view="validation", part="rejection")
    assert {r[0] for r in rows} == {"H-c2"}


def test_an_export_is_checked_and_recorded(client, who):
    from app.models.acceptance import AuditLog

    ask = lambda h, **p: client.get(f"{API}/village-list/export.xlsx", headers=h, params={"authority": "ICT", **p}).status_code  # noqa: E731
    assert ask(who["co"], view="validation") == 403
    assert ask(who["pm"], view="nothing") == 400 and ask(who["pm"], view="history", status="nothing") == 400
    assert ask(who["coord"], view="validation", region_id=1) == 403
    with SessionLocal() as db:
        last = db.query(AuditLog).filter_by(module="Acceptance", entity_type="report").order_by(AuditLog.id.desc()).first()
        assert last.new_value["report"] == "Acceptance villages"
