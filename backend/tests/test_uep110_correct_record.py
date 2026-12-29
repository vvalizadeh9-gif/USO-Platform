"""UEP-110: Correct record. A PM or a coordinator corrects a site's drive test,
ICT and CRA results with their files, and the values that came from CPM.

Run with:  cd backend && pytest tests/test_uep110_correct_record.py -q
"""
import os
import sys
from datetime import date, datetime, timedelta, timezone

import pytest

DB_FILE = "/tmp/uep_correct110_pytest.db"
os.environ["DATABASE_URL"] = f"sqlite:///{DB_FILE}"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON, select  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402

from app.core import jalali  # noqa: E402
from tests.conftest import create_schema  # noqa: E402
from tests.report_fixture import report  # noqa: E402

URL = "/api/v1/explorer/corrections"
PDF = b"%PDF-1.4\n% a letter\n"
TESTED = jalali.tehran_today() - timedelta(days=60)
LETTER = jalali.format_shamsi(TESTED + timedelta(days=10))
NEXT_LETTER = jalali.format_shamsi(TESTED + timedelta(days=20))


def _moment(day: date) -> datetime:
    return datetime(day.year, day.month, day.day, 8, tzinfo=timezone.utc)


@pytest.fixture(scope="module")
def world():
    if os.path.exists(DB_FILE):
        os.remove(DB_FILE)
    create_schema()
    from app.core.bootstrap import init_db

    init_db()
    from app.core import user_status
    from app.core.database import SessionLocal
    from app.core.deps import CONTRACTOR, COORDINATOR, PM, VIEWER
    from app.core.security import create_access_token
    from app.main import app
    from app.models.reference import Contractor, Province, Role, User

    db = SessionLocal()
    provinces = db.query(Province).order_by(Province.id).limit(2).all()
    companies = [Contractor(name=n, type="drive_test") for n in ("Raad", "Infinitel")]
    db.add_all(companies)
    db.flush()
    tokens, ids = {}, {}
    for key, role, company in (("pm", PM, None), ("coordinator", COORDINATOR, None), ("viewer", VIEWER, None),
                               ("raad", CONTRACTOR, companies[0]), ("infinitel", CONTRACTOR, companies[1])):
        user = User(username=f"c110-{key}", first_name=key.title(), family_name="Test",
                    email=f"c110-{key}@example.test", role_id=db.scalar(select(Role.id).where(Role.name == role)),
                    status=user_status.ACTIVE, password_hash="x", contractor_id=company.id if company else None,
                    sees_all_provinces=key in ("pm", "viewer"))
        db.add(user)
        db.flush()
        tokens[key], ids[key] = create_access_token(user.id), user.id
    coordinator = db.get(User, ids["coordinator"])
    coordinator.provinces = provinces[:1]
    db.commit()
    with TestClient(app) as client:
        yield {"client": client, "db": db, "tokens": tokens, "users": ids, "provinces": provinces,
               "companies": companies, "n": 0}
    db.close()


class Site:
    """One site of a test, and the calls on it."""

    def __init__(self, world, *, done=True, villages=1, province=0, technology="4G", contractor=0):
        from app.models.acceptance import Acceptance
        from app.models.workitem import Assignment, Village, WorkItem
        from app.models.workitem import Site as SiteRow
        from app.services.acceptance_cases import sync

        self.world, self.db = world, world["db"]
        world["n"] += 1
        self.code = f"C{world['n']:04d}"
        site = SiteRow(site_code=self.code, province_id=world["provinces"][province].id, county="Ahar")
        self.db.add(site)
        self.db.flush()
        wi = WorkItem(site_id=site.id, site_type="Greenfield", requested_technology=technology,
                      dt_sc_contractor_id=world["companies"][contractor].id, last_stage="راه_اندازی_دائم",
                      power_status="Permanent", dt_status="Done" if done else None,
                      dt_date_gregorian=TESTED if done else None)
        self.db.add(wi)
        self.db.flush()
        self.id, self.codes, self.villages = wi.id, [], []
        for i in range(villages):
            v = Village(work_item_id=wi.id, village_code=f"{world['n']}{i:03d}", village_name=f"V{i}",
                        target_classification="هدف", ict_status="Pending", cra_status="Pending")
            v.acceptances = [Acceptance(technology=t, ict_status="Pending", cra_status="Pending")
                             for t in ("2G", "3G", "4G") if t in technology]
            self.db.add(v)
            self.db.flush()
            self.villages.append(v.id)
            self.codes.append(v.village_code)
        if not done:
            self.db.add(Assignment(work_item_id=wi.id, assignment_type="official", round_no=1, is_active=True,
                                   contractor_id=world["companies"][contractor].id, assigned_by=world["users"]["pm"],
                                   assigned_at=_moment(TESTED - timedelta(days=5))))
        self.db.flush()
        sync.ensure_cases(self.db, work_item_ids=[wi.id])
        self.db.commit()

    def _as(self, who):
        return {"Authorization": f"Bearer {self.world['tokens'][who]}"}

    def read(self, who="pm"):
        r = self.world["client"].get(URL, params={"ids": self.id}, headers=self._as(who))
        assert r.status_code == 200, r.text
        return r.json()["sites"][0]

    def side(self, authority="ict", village=0):
        return self.read()["villages"][village][authority]

    def post(self, *changes, reason="The CPM file was wrong", who="pm"):
        body = {"changes": [{"site": self.id, **c} for c in changes], "reason": reason}
        r = self.world["client"].post(URL, json=body, headers=self._as(who))
        self.db.expire_all()
        return r

    def save(self, *changes, **kw):
        r = self.post(*changes, **kw)
        assert r.status_code == 200, r.text
        return r

    def refused(self, *changes, status=422, **kw):
        r = self.post(*changes, **kw)
        assert r.status_code == status, r.text
        return r.json()["detail"]["message"]

    def upload(self, name, content=PDF, who="pm", **data):
        return self.world["client"].post(f"{URL}/files", files={"file": (name, content)},
                                         data={"kind": "letter", **data}, headers=self._as(who))

    def token(self, name, content=PDF, **kw):
        r = self.upload(name, content, **kw)
        assert r.status_code == 200, r.text
        return r.json()["token"]

    def answer(self, authority="ict", village=0, techs=None, **value):
        said = {"techs": techs or {"4G": "Approved"}, "no": "ICT-1", "date": LETTER, **value}
        return {"part": authority, "village": self.villages[village], "value": said}

    def rejection(self, **kw):
        reason = self.world["client"].get(URL, params={"ids": self.id}, headers=self._as("pm")) \
            .json()["lists"]["reasons"]["ict"][0]
        return self.answer(**{"techs": {"4G": "Rejected"}, "category": reason["label"], "owner": reason["owner"],
                              "comment": "Weak signal", **kw})

    def history(self):
        r = self.world["client"].get(f"/api/v1/explorer/sites/{self.id}/history", headers=self._as("pm"))
        assert r.status_code == 200, r.text
        return r.json()

    def corrections(self):
        return [e for e in self.history() if e["event"] == "record_corrected"]

    def record(self, who="pm"):
        return self.world["client"].get(f"/api/v1/explorer/sites/{self.id}", headers=self._as(who))

    def case(self, authority="ICT", village=0):
        from app.models.acceptance_case import AcceptanceCase

        return self.db.scalar(select(AcceptanceCase).where(
            AcceptanceCase.village_id == self.villages[village], AcceptanceCase.authority == authority))

    def names(self, authority="ict", village=0):
        return [f["name"] for f in self.side(authority, village)["files"]]


def dt(**values):
    return [{"part": "dt", "key": k, "value": v} for k, v in values.items()]


def site_value(key, value):
    return {"part": "site", "key": key, "value": value}


# --------------------------------------------------------------------------
# Who may
# --------------------------------------------------------------------------
def test_a_coordinator_corrects_only_the_own_provinces(world):
    own, other = Site(world), Site(world, province=1)
    own.save(site_value("county", "Tabriz"), who="coordinator")
    assert "own provinces" in other.refused(site_value("county", "Tabriz"), who="coordinator", status=403)
    assert own.record("coordinator").json()["may_correct"] is True
    assert other.record("pm").json()["may_correct"] is True


@pytest.mark.parametrize("who", ["viewer", "raad"])
def test_nobody_else_corrects(world, who):
    site = Site(world)
    assert site.post(site_value("county", "X"), who=who).status_code == 403
    assert site.upload("a.pdf", who=who).status_code == 403
    assert site.record(who).json().get("may_correct", False) is False


def test_a_reason_and_a_change_are_needed(world):
    site = Site(world)
    assert site.refused(site_value("county", "Tabriz"), reason="  ") == "Write why it is corrected."
    assert site.refused(site_value("county", "Ahar")) == "Nothing is changed yet."
    assert site.refused(site_value("site_code", "X")) == "This value cannot be corrected."


# --------------------------------------------------------------------------
# CPM values
# --------------------------------------------------------------------------
def test_a_corrected_cpm_value_says_so_and_can_go_back(world):
    site = Site(world)
    assert site.read()["site"]["county"] == {"value": "Ahar", "source": "cpm"}
    site.save(site_value("county", "Tabriz"))
    assert site.read()["site"]["county"] == {"value": "Tabriz", "source": "corrected", "cpm": "Ahar"}
    site.save(site_value("county", "Ahar"))
    assert site.read()["site"]["county"] == {"value": "Ahar", "source": "cpm"}
    line = site.corrections()[0]
    assert line["changes"] == [{"name": "County", "from": "Ahar", "to": "Tabriz"}]
    assert (line["user"], line["reason"], line["block"]) == ("Pm Test", "The CPM file was wrong", "correction")


def test_village_values_and_their_checks(world):
    site = Site(world)
    change = {"part": "village", "village": site.villages[0]}
    site.save({**change, "key": "population", "value": "۱۲۰"}, {**change, "key": "name", "value": "Kandovan"})
    info = site.read()["villages"][0]["info"]
    assert (info["population"]["value"], info["name"]["value"]) == ("120", "Kandovan")
    assert "number" in site.refused({**change, "key": "lat", "value": "north"})
    other = Site(world)
    assert "no longer" in site.refused({**change, "village": other.villages[0], "key": "name", "value": "X"}, status=409)


def test_all_or_nothing(world):
    site = Site(world)
    site.refused(site_value("county", "Tabriz"), site_value("lat", "999"))
    assert site.read()["site"]["county"]["value"] == "Ahar" and site.corrections() == []


def test_more_technology_makes_an_approved_village_wait(world):
    site = Site(world)
    site.save(site.answer())
    assert site.case().state == "approved"
    site.save(site_value("technology", ["3G", "4G"]))
    assert site.side()["techs"] == {"3G": "Waiting", "4G": "Approved"}
    assert site.case().state == "waiting"


# --------------------------------------------------------------------------
# Drive test
# --------------------------------------------------------------------------
def test_a_new_contractor_takes_the_site_and_its_open_results(world):
    site = Site(world)
    assert site.record("infinitel").status_code == 403
    site.save(*dt(contractor="Infinitel"))
    assert site.read()["dt"]["contractor"] == {"value": "Infinitel", "source": "corrected", "cpm": "Raad"}
    assert site.record("infinitel").status_code == 200
    assert site.corrections()[-1]["changes"] == [{"name": "DT contractor", "from": "Raad", "to": "Infinitel"}]


def test_an_ongoing_site_moves_to_the_new_contractor(world):
    from app.models.workitem import Assignment

    site = Site(world, done=False)
    assert site.read()["dt"]["result"]["value"] == "Ongoing"
    site.save(*dt(contractor="Infinitel"))
    active = site.db.scalars(select(Assignment).where(Assignment.work_item_id == site.id, Assignment.is_active)).all()
    assert [a.contractor.name for a in active] == ["Infinitel"]


def test_done_opens_ict_and_cra_and_undone_stops_them(world):
    site = Site(world, done=False)
    assert "drive test is done" in site.refused(site.answer())
    assert "date" in site.refused(*dt(result="Done"))
    site.save(*dt(result="Done", date=jalali.format_shamsi(TESTED)))
    assert site.case().state == "waiting"
    site.save(site.answer())
    site.save(*dt(result="Problematic", category=site.db.scalar(select(_problem()))))
    now = site.read()
    assert (now["dt"]["result"]["value"], now["dt"]["date"]["value"]) == ("Problematic", "")
    assert "drive test is done" in site.refused(site.answer(no="ICT-9"))
    site.save(*dt(result="Done", date=jalali.format_shamsi(TESTED)))
    assert site.side()["techs"] == {"4G": "Approved"}  # nothing of it was lost


def _problem():
    from app.models.reference import ProblemCategory

    return ProblemCategory.name


def test_a_future_drive_test_is_refused(world):
    site = Site(world)
    ahead = jalali.format_shamsi(jalali.tehran_today() + timedelta(days=1))
    assert "later than today" in site.refused(*dt(date=ahead))


# --------------------------------------------------------------------------
# ICT and CRA
# --------------------------------------------------------------------------
def test_waiting_to_approved_to_rejected_to_waiting(world):
    site = Site(world)
    site.save(site.answer())
    side = site.side()
    assert (side["techs"], side["no"], side["date"]) == ({"4G": "Approved"}, "ICT-1", LETTER)
    assert site.case().state == "approved"

    site.save(site.rejection())
    side = site.side()
    assert (side["techs"], side["comment"], site.case().state) == ({"4G": "Rejected"}, "Weak signal", "rejected")
    assert side["owner"] == site.case().basket_role

    site.save(site.answer(techs={"4G": "Waiting"}, no="", date=""))
    side = site.side()
    assert (side["techs"], side["no"], side["files"]) == ({"4G": "Waiting"}, "", [])
    assert site.case().state == "waiting"
    assert {c["name"]: c["to"] for c in site.corrections()[-1]["changes"]}[f"ICT, {site.codes[0]}"] == "Waiting"


@pytest.mark.parametrize("gone, says", [("no", "letter number"), ("date", "letter date"),
                                        ("category", "pick why"), ("comment", "write why")])
def test_a_rejection_needs_everything(world, gone, says):
    site = Site(world)
    assert says in site.refused(site.rejection(**{gone: ""}))


def test_the_other_authority_and_village_are_left_alone(world):
    site = Site(world, villages=2)
    site.save(site.answer("cra", village=1, no="CRA-1"))
    assert site.side("cra", 1)["no"] == "CRA-1"
    assert site.side("cra", 0)["techs"] == site.side("ict", 1)["techs"] == {"4G": "Waiting"}


def test_one_technology_with_a_later_letter_keeps_the_first_letter(world):
    from app.models.acceptance_workflow import AcceptanceSubmission

    site = Site(world, technology="3G4G")
    site.save(site.answer(techs={"3G": "Approved", "4G": "Waiting"}))
    assert site.case().state == "waiting"
    site.save(site.answer(techs={"3G": "Approved", "4G": "Approved"}, no="ICT-2", date=NEXT_LETTER))
    s = AcceptanceSubmission
    rounds = site.db.scalars(select(s).where(s.village_id == site.villages[0]).order_by(s.round_no)).all()
    assert [(r.letter_number, [t.technology for t in r.technologies]) for r in rounds] == [
        ("ICT-1", ["3G"]), ("ICT-2", ["4G"])]
    assert site.case().state == "approved"


def test_something_in_validation_is_decided_there_first(world):
    from app.models.acceptance_workflow import AcceptanceSubmission, AcceptanceSubmissionTech

    site = Site(world)
    s = AcceptanceSubmission(village_id=site.villages[0], authority="ICT", round_no=1, letter_number="F-1",
                             letter_date=TESTED, source="Contractor", review_status="Pending",
                             submitted_by=world["users"]["raad"], submitted_at=_moment(TESTED))
    s.technologies = [AcceptanceSubmissionTech(technology="4G", claimed_status="Approved")]
    site.db.add(s)
    site.db.commit()
    assert "Validation" in site.refused(site.answer(), status=409)


def test_a_correction_is_one_line_of_the_site_history(world):
    site = Site(world)
    site.save(site.answer())
    site.save(site.answer(no="ICT-7"))
    events = [e["event"] for e in site.history()]
    assert events.count("record_corrected") == 2 and "result_corrected" not in events
    assert site.corrections()[-1]["changes"] == [
        {"name": f"ICT letter, {site.codes[0]}", "from": "ICT-1", "to": "ICT-7"}]


# --------------------------------------------------------------------------
# Files
# --------------------------------------------------------------------------
def test_letter_files_are_added_replaced_and_removed(world):
    site = Site(world)
    site.save(site.answer(files={"add": [site.token("one.pdf")]}))
    assert site.names() == ["one.pdf"]
    old = site.side()["files"][0]

    two = site.token("two.pdf", PDF + b"2")
    site.save(site.answer(files={"remove": [old["id"]], "add": [two]}))
    assert site.names() == ["two.pdf"]
    assert site.corrections()[-1]["changes"] == [
        {"name": f"ICT files, {site.codes[0]}", "from": "one.pdf", "to": "two.pdf"}]
    held = site.side()["files"][0]["id"]
    seen = world["client"].get(f"/api/v1/explorer/sites/{site.id}/letters/files/{held}", headers=site._as("pm"))
    assert seen.status_code == 200

    site.save(site.answer(files={"remove": [held]}))
    assert site.names() == [] and site.side()["no"] == "ICT-1"


def test_a_file_belongs_to_every_village_of_its_letter(world):
    site = Site(world, villages=2)
    token = site.token("shared.pdf", PDF + b"shared")
    site.save(*(site.answer(village=i, files={"add": [token]}) for i in (0, 1)))
    assert site.names(village=0) == site.names(village=1) == ["shared.pdf"]
    site.save(site.answer(files={"remove": [site.side()["files"][0]["id"]]}))
    assert site.names(village=0) == site.names(village=1) == []


def test_files_that_are_refused(world):
    site = Site(world)
    assert site.upload("run.exe", b"MZ").status_code == 422
    assert "too old" in site.refused(site.answer(files={"add": ["not a token"]}))
    assert "no letter" in site.refused(
        site.answer(techs={"4G": "Waiting"}, no="", date="", files={"add": [site.token("x.pdf")]}))
    tokens = [site.token(f"{i}.pdf", PDF + bytes([65 + i])) for i in range(10)]
    site.save(site.answer(files={"add": tokens}))
    assert "up to 10" in site.refused(site.answer(files={"add": [site.token("more.pdf", PDF + b"more")]}))


def test_a_token_works_only_for_who_uploaded_it(world):
    site = Site(world)
    token = site.token("mine.pdf", PDF + b"mine")
    assert "too old" in site.refused(site.answer(files={"add": [token]}), who="coordinator")


def _ssv(site, village=0, **made):
    return report(f"SSV_{site.codes[village]}_V", **made)


def _report(site, village=0, **value):
    return {"part": "report", "village": site.villages[village], "value": value}


def test_ssv_reports_are_added_replaced_and_removed(world):
    site = Site(world)
    token = site.token("first.xlsx", _ssv(site), kind="report", village=site.villages[0])
    site.save(_report(site, add=token))
    assert site.read()["villages"][0]["report"]["name"] == "first.xlsx"
    assert site.read()["dt"]["result"]["value"] == "Done"

    token = site.token("second.xlsx", _ssv(site), kind="report", village=site.villages[0])
    site.save(_report(site, add=token, remove=True))
    held = site.read()["villages"][0]["report"]
    assert held["name"] == "second.xlsx"
    seen = world["client"].get(f"/api/v1/drive-tests/evidence/{held['id']}/download", headers=site._as("pm"))
    assert seen.status_code == 200

    site.save(_report(site, remove=True))
    assert site.read()["villages"][0]["report"] is None
    assert site.corrections()[-1]["changes"] == [
        {"name": f"SSV report, {site.codes[0]}", "from": "second.xlsx", "to": "Empty"}]


def test_an_ssv_report_has_to_pass_and_stays_with_its_village(world):
    site = Site(world, villages=2)
    bad = site.upload("bad.xlsx", _ssv(site, averages={"LTE-FTP-DL": 100}), kind="report", village=site.villages[0])
    assert bad.status_code == 422
    token = site.token("ok.xlsx", _ssv(site), kind="report", village=site.villages[0])
    assert "another village" in site.refused(_report(site, 1, add=token))


# --------------------------------------------------------------------------
# Many sites at once
# --------------------------------------------------------------------------
def test_many_sites_are_one_save(world):
    a, b = Site(world), Site(world)
    body = {"reason": "Moved", "changes": [{"site": s.id, **dt(contractor="Infinitel")[0]} for s in (a, b)]}
    r = world["client"].post(URL, json=body, headers=a._as("pm"))
    assert r.json() == {"sites": 2}
    body["changes"][0]["value"] = "Nobody"
    r = world["client"].post(URL, json=body, headers=a._as("pm"))
    assert r.status_code == 422 and a.code in r.json()["detail"]["message"]


def test_reading_many_sites_costs_a_fixed_number_of_queries(world):
    from sqlalchemy import event

    from app.core.database import engine

    sites = [Site(world, villages=2) for _ in range(6)]
    seen = []
    event.listen(engine, "before_cursor_execute", lambda *a: seen.append(a[2]))

    def cost(found):
        seen.clear()
        r = world["client"].get(URL, params={"ids": ",".join(str(s.id) for s in found)}, headers=found[0]._as("pm"))
        assert r.status_code == 200
        return len(seen)

    for site in sites:
        site.save(site.answer(), site.answer(village=1), *dt(contractor="Infinitel"))
    cost(sites)  # fills the access cache
    assert cost(sites) <= cost(sites[:1]) + 2


# --------------------------------------------------------------------------
# The next CPM file
# --------------------------------------------------------------------------
ON_AIR = "راه_اندازی_دائم"
#: The import reads a drive test result only into an empty UEP, not here.
DONE = {"result": "Done", "date": jalali.format_shamsi(TESTED)}


def _import(world, *rows, tmp_path):
    """A CPM file with these rows, each {column: value}."""
    from openpyxl import Workbook

    from app.services import cpm_columns as C
    from app.services.cpm_import import CpmImportService

    where = {**C.COL, **C.COL_HISTORY}
    book = Workbook()
    sheet = book.active
    sheet.title = "CPM"
    for name, at in where.items():
        sheet.cell(row=3, column=at + 1, value=C.HEADER_KEYWORDS.get(name, name))
    for n, row in enumerate(rows, start=4):
        for name, value in row.items():
            sheet.cell(row=n, column=where[name] + 1, value=value)
    path = tmp_path / "cpm.xlsx"
    book.save(path)
    CpmImportService(world["db"], user_id=world["users"]["pm"]).import_file(str(path), "cpm.xlsx")
    world["db"].expire_all()


def _row(world, **kw):
    return {"site_code": "E9001", "village_code": "900100", "village_name": "Kand", "site_type": "Greenfield",
            "target_flag": "هدف", "province": world["provinces"][0].name, "county": "Ahar", "requested_tech": "4G",
            "last_stage": ON_AIR, "power_status": "Permanent", "project_name": "USO", "population": 100,
            "dt_sc": "Raad", "dt_status": "Done", "dt_date": TESTED, **kw}


def test_the_next_cpm_file_keeps_what_was_corrected(world, tmp_path):
    from app.models.acceptance import CpmChangeRequest
    from app.models.workitem import Site as SiteRow
    from app.models.workitem import Village, WorkItem

    _import(world, _row(world), tmp_path=tmp_path)
    db = world["db"]
    site = Site.__new__(Site)
    site.world, site.db = world, db
    site.id = db.scalar(select(WorkItem.id).join(SiteRow).where(SiteRow.site_code == "E9001"))
    site.villages = list(db.scalars(select(Village.id).where(Village.work_item_id == site.id)))
    site.codes = ["900100"]
    site.save(site_value("power", "Temporary"), site_value("county", "Tabriz"), site_value("technology", ["3G", "4G"]),
              {"part": "village", "village": site.villages[0], "key": "county", "value": "Marand"},
              *dt(contractor="Infinitel", **DONE), site.answer(techs={"3G": "Approved", "4G": "Approved"}))

    _import(world, _row(world, power_status="Solar", project_name="USO 2", county="Sarab", ict_4g=0), tmp_path=tmp_path)
    now = site.read()
    assert now["site"]["power"] == {"value": "Temporary", "source": "corrected", "cpm": "Solar"}
    assert now["site"]["county"] == {"value": "Tabriz", "source": "corrected", "cpm": "Sarab"}
    assert now["site"]["technology"] == {"value": ["3G", "4G"], "source": "corrected", "cpm": ["4G"]}
    assert now["site"]["project"] == {"value": "USO 2", "source": "cpm"}  # not corrected, so the file counts
    assert now["dt"]["contractor"] == {"value": "Infinitel", "source": "corrected", "cpm": "Raad"}
    village = now["villages"][0]
    assert village["info"]["county"] == {"value": "Marand", "source": "corrected", "cpm": "Sarab"}
    assert village["ict"]["techs"] == {"3G": "Approved", "4G": "Approved"}
    r = CpmChangeRequest
    assert db.scalars(select(r.id).where(r.work_item_id == site.id)).all() == []

    site.save(site_value("power", "Solar"))  # "Use CPM": the file counts again
    _import(world, _row(world, power_status="Permanent"), tmp_path=tmp_path)
    assert site.read()["site"]["power"] == {"value": "Permanent", "source": "cpm"}


def test_a_result_from_cpm_is_corrected_and_its_history_stays(world, tmp_path):
    from app.models.cpm_acceptance import CpmAcceptanceRecord
    from app.models.workitem import Site as SiteRow
    from app.models.workitem import Village, WorkItem

    _import(world, _row(world, site_code="E9002", village_code="900200", ict_4g="4G", ict_letter_number="CPM-5",
                        ict_letter_date=TESTED + timedelta(days=5)), tmp_path=tmp_path)
    db = world["db"]
    site = Site.__new__(Site)
    site.world, site.db = world, db
    site.id = db.scalar(select(WorkItem.id).join(SiteRow).where(SiteRow.site_code == "E9002"))
    site.villages = list(db.scalars(select(Village.id).where(Village.work_item_id == site.id)))
    site.codes = ["900200"]
    side = site.side()
    assert (side["techs"], side["no"], side["files"]) == ({"4G": "Approved"}, "CPM-5", [])
    site.save(*dt(contractor="Raad", **DONE), site.rejection(no="ICT-8", files={"add": [site.token("why.pdf", PDF + b"why")]}))
    assert (site.side()["techs"], site.side()["no"], site.names()) == ({"4G": "Rejected"}, "ICT-8", ["why.pdf"])
    assert site.case().state == "rejected"
    r = CpmAcceptanceRecord
    assert db.scalar(select(r.letter_number).where(r.village_id == site.villages[0], r.authority == "ICT")) == "CPM-5"
    story = world["client"].get(f"/api/v1/acceptance/villages/{site.villages[0]}/journey", headers=site._as("pm"))
    assert story.status_code == 200, story.text
    # Back to waiting stays waiting, whatever the next file says.
    site.save(site.answer(techs={"4G": "Waiting"}, no="", date=""))
    _import(world, _row(world, site_code="E9002", village_code="900200", ict_4g="4G"), tmp_path=tmp_path)
    assert site.side()["techs"] == {"4G": "Waiting"}
