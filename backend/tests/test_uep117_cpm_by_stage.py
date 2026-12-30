"""UEP-117: before on air a CPM change goes into UEP by itself; on air a PM
answers it on What changed, with everything needed on one page."""
from __future__ import annotations

import json
import os
from datetime import date

DB_PATH = "/tmp/uep117_pytest.db"
os.environ["DATABASE_URL"] = f"sqlite:///{DB_PATH}"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import select  # noqa: E402

from app.core.database import SessionLocal  # noqa: E402
from app.models.acceptance import Acceptance, CpmChangeRequest, CpmImportBatch  # noqa: E402
from app.models.reference import Province  # noqa: E402
from app.models.workitem import Site, Village, WorkItem  # noqa: E402
from app.services import daily_jobs  # noqa: E402
from app.services.cpm_stage import stage_key  # noqa: E402
from app.services.data_wipe import wipe_all_data  # noqa: E402
from tests.conftest import create_schema, login_form  # noqa: E402
from tests.cpm_book import FARS, KERMAN, ON_AIR, SATELLITE, XLSX, row_of as _row, workbook as _workbook  # noqa: E402

API = "/api/v1/admin/cpm"
PASSWORD = "Test-Fixture-Passphrase"
TOWER, TECH = "نصب_دکل", "2G3G4G"
TESTED = {"stage": ON_AIR, "dt_status": "Done", "ict_status": "Approved", "cra_status": "Approved"}


def _login(client, username="admin", password="Admin@12345") -> dict:
    r = client.post("/api/v1/auth/login", data=login_form(client, username, password))
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.cookies['uep_session']}"}


@pytest.fixture(scope="module")
def app_client():
    if os.path.exists(DB_PATH):
        os.remove(DB_PATH)
    create_schema()
    from app.main import app

    with TestClient(app) as c:
        c.admin = _login(c)
        yield c


@pytest.fixture
def client(app_client):
    yield app_client
    with SessionLocal() as db:
        wipe_all_data(db)
        db.commit()


def _user(client, username, role, provinces=None) -> dict:
    roles = {r["name"]: r["id"] for r in client.get("/api/v1/reference/roles", headers=client.admin).json()}
    with SessionLocal() as db:
        ids = list(db.scalars(select(Province.id).where(Province.name.in_(provinces or []))))
    r = client.post("/api/v1/admin/users", headers=client.admin, json={
        "username": username, "password": PASSWORD, "first_name": username, "family_name": role,
        "role_id": roles[role], "sees_all_provinces": provinces is None, "province_ids": ids})
    assert r.status_code == 201, r.text
    return _login(client, username, PASSWORD)


def _send(client, path, *rows) -> dict:
    _send.n = getattr(_send, "n", 0) + 1
    r = client.post(f"{API}/{path}", headers=client.admin, files={"file": (f"CPM {_send.n}.xlsx", _workbook(rows), XLSX)})
    assert r.status_code == 200, r.text
    return r.json()


def _bring(client, *files) -> list[dict]:
    """Import the files in turn; the sites the last one changed."""
    for rows in files:
        _send(client, "import", *rows)
    return _sites(client)


def _sites(client, headers=None, at=0, **params) -> list[dict]:
    headers = headers or client.admin
    file = client.get(f"{API}/comparisons", headers=headers).json()[at]
    r = client.get(f"{API}/comparisons/{file['id']}/sites", headers=headers, params=params)
    assert r.status_code == 200, r.text
    return r.json()


def _answer(client, *sites, take=True, retest=True, status=204):
    r = client.post(f"{API}/comparisons/answers", headers=client.admin, json={
        "answers": [{"requests": s["requests"], "take": take, "retest": retest} for s in sites]})
    assert r.status_code == status, r.text


def _lines(site) -> list[tuple]:
    return [(line["what"], line["from"], line["to"]) for line in site["lines"]]


def _uep(code="K1") -> dict:
    """The site as UEP has it now, by type."""
    with SessionLocal() as db:
        rows = db.scalars(select(WorkItem).join(Site).where(Site.site_code == code, WorkItem.deleted_at.is_(None)))
        return {wi.site_type: (wi.requested_technology, sorted(v.village_code for v in wi.villages), wi.dt_status) for wi in rows}


# --------------------------------------------------------------------------
# The stages
# --------------------------------------------------------------------------
@pytest.mark.parametrize("cell, key", [
    ("طراحی", "design"), ("Site Survey", "survey"), ("site_survey", "survey"), ("حفاری", "digging"), ("فونداسیون و کیورینگ", "foundation"),
    ("نصب دکل", "tower"), ("راه اندازی موقت", "on_air"), ("راه_اندازی_دائم", "on_air"), (None, "design"), ("something new", "design"),
])
def test_the_stage_of_a_cell(cell, key):
    assert stage_key(cell) == key


# --------------------------------------------------------------------------
# Before on air: by itself
# --------------------------------------------------------------------------
def test_before_on_air_everything_goes_in_by_itself(client):
    (site,) = _bring(client, [_row("K1", "1", stage=TOWER)],
                     [_row("K1", code, stage=TOWER, tech="2G3G4G5G") for code in ("2", "3", "4", "5")])
    assert _uep() == {"New Site": ("2G3G4G5G", ["2", "3", "4", "5"], None)}
    assert (site["stage"], site["asks"], site["requests"]) == ("tower", False, [])
    assert _lines(site) == [("Technology", TECH, "2G3G4G5G"), ("Villages", "1", "4")]
    assert {(v["code"], v["status"]) for v in site["villages"]} == {("1", "gone"), *((c, "new") for c in "2345")}
    assert client.get(f"{API}/change-requests/count", headers=client.admin).json() == {"pending": 0}
    with SessionLocal() as db:
        assert {(r.status, r.decided_by) for r in db.scalars(select(CpmChangeRequest))} == {("Accepted", None)}


def test_a_new_type_before_on_air_is_the_same_site(client):
    (site,) = _bring(client, [_row("K1", "1", stage=TOWER)], [_row("K1", "1", site_type="Add Tech", stage=TOWER)])
    assert list(_uep()) == ["Add Tech"]
    assert _lines(site) == [("Type", "New Site", "Add Tech")]
    with SessionLocal() as db:
        assert db.query(WorkItem).count() == 1


def test_a_second_type_before_on_air_is_added(client):
    (site,) = _bring(client, [_row("K1", "1")], [_row("K1", "1"), _row("K1", "2", site_type="Add Tech")])
    assert {t: v[1] for t, v in _uep().items()} == {"New Site": ["1"], "Add Tech": ["2"]}
    assert (site["site_type"], site["short"], site["asks"]) == ("Add Tech", "Added", False)


def test_a_site_gone_before_on_air_leaves_and_can_come_back(client):
    first = [_row("K1", "1"), _row("K2", "2", stage=TOWER)]
    (site,) = _bring(client, first, first[:1])
    assert _uep("K2") == {} and site["short"] == "Removed, can be brought back" and site["stage"] == "tower"
    url = f"{API}/removed-sites/{site['restore_id']}/restore"
    coordinator = _user(client, "stagecoord", "Coordinator", [KERMAN])
    assert client.post(url, headers=coordinator).status_code == 403
    assert client.post(url, headers=client.admin).status_code == 204
    assert _uep("K2") == {"New Site": (TECH, ["2"], None)}
    assert client.post(url, headers=client.admin).status_code == 409
    (site,) = _sites(client)
    assert (site["restore_id"], site["short"]) == (None, "Kept in UEP")
    # The next file does not have it either, and that is known.
    _bring(client, first[:1])
    assert _uep("K2") and client.get(f"{API}/change-requests/count", headers=client.admin).json() == {"pending": 0}


def test_a_removed_site_comes_back_with_a_later_file(client):
    first = [_row("K1", "1"), _row("K2", "2")]
    (site,) = _bring(client, first, first[:1], first)
    assert _uep("K2") == {"New Site": (TECH, ["2"], None)} and site["short"] == "Added"


def test_a_site_that_gets_its_id(client):
    (site,) = _bring(client, [_row("K1", "1"), _row("No Site ID", "9")], [_row("K1", "1"), _row("K9", "9")])
    assert _lines(site) == [("Site ID", "No site ID", "K9")] and not site["asks"]
    assert _uep("No Site ID-9") == {} and _uep("K9") == {"New Site": (TECH, ["9"], None)}


# --------------------------------------------------------------------------
# On air: the PM
# --------------------------------------------------------------------------
def test_on_air_waits_and_both_changes_are_one_answer(client):
    _bring(client, [_row("K1", "1", **TESTED)])
    (site,) = _bring(client, [_row("K1", c, **{**TESTED, "tech": "2G3G4G5G"}) for c in ("1", "2")])
    assert _uep() == {"New Site": (TECH, ["1"], "Done")}
    assert (site["stage"], site["asks"], site["answer"], len(site["requests"])) == ("on_air", True, None, 2)
    assert _lines(site) == [("Technology", TECH, "2G3G4G5G"), ("Villages", "1", "2")]
    assert (site["can_retest"], site["short"]) == (True, "Back to drive test")
    assert site["retest_why"] == "5G and 1 new village were not tested yet."
    assert {v["code"]: (v["status"], v["ict"]) for v in site["villages"]} == {"2": ("new", None), "1": ("same", "Approved")}
    _answer(client, site)
    assert _uep() == {"New Site": ("2G3G4G5G", ["1", "2"], None)}
    (site,) = _sites(client)
    assert (site["answer"], site["requests"]) == ("taken", []) and site["effects"][-1]["text"] == "Back to drive test"


def test_the_drive_test_can_stay_done(client):
    _bring(client, [_row("K1", "1", **TESTED)])
    (site,) = _bring(client, [_row("K1", c, **{**TESTED, "tech": "2G3G4G5G"}) for c in ("1", "2")])
    _answer(client, site, retest=False)
    assert _uep() == {"New Site": ("2G3G4G5G", ["1", "2"], "Done")}
    with SessionLocal() as db:
        assert db.scalar(select(Village.ict_status).where(Village.village_code == "1")) != "Approved"  # 5G is not


def test_fewer_technologies_need_no_new_test(client):
    (site,) = _bring(client, [_row("K1", "1", **TESTED)], [_row("K1", "1", **TESTED, tech="2G3G")])
    assert (site["can_retest"], site["short"]) == (False, "Nothing to redo")
    _answer(client, site)
    assert _uep() == {"New Site": ("2G3G", ["1"], "Done")}


def test_keep_ours(client):
    (site,) = _bring(client, [_row("K1", "1", **TESTED)], [_row("K1", "1", **TESTED, tech="2G3G")])
    _answer(client, site, take=False)
    assert _uep() == {"New Site": (TECH, ["1"], "Done")}
    (site,) = _sites(client)
    assert (site["answer"], site["short"]) == ("refused", "Kept ours")


def test_a_removed_village_keeps_its_results_and_brings_them_back(client):
    both = [_row("K1", c, **TESTED) for c in ("1", "2")]
    (site,) = _bring(client, both, both[:1])
    _answer(client, site)
    assert _uep() == {"New Site": (TECH, ["1"], "Done")}
    with SessionLocal() as db:
        gone = db.scalar(select(Village).where(Village.village_code == "2"))
        assert gone.deleted_at is not None
        assert db.query(Acceptance).filter_by(village_id=gone.id, ict_status="Approved").count() == 3
    (site,) = _bring(client, both)
    assert not site["can_retest"]  # it was tested before it went
    _answer(client, site)
    assert _uep() == {"New Site": (TECH, ["1", "2"], "Done")}
    with SessionLocal() as db:
        assert db.query(Village).count() == 2


def test_a_new_type_keeps_the_drive_test_and_the_results(client):
    (site,) = _bring(client, [_row("K1", "1", **TESTED)], [_row("K1", "1", site_type="Add Tech", **TESTED)])
    assert _lines(site) == [("Type", "New Site", "Add Tech")] and list(_uep()) == ["New Site"]
    _answer(client, site)
    assert _uep() == {"Add Tech": (TECH, ["1"], "Done")}
    with SessionLocal() as db:
        assert db.query(WorkItem).count() == 1
        assert db.scalar(select(Village.ict_status)) == "Approved"


def test_a_second_type_on_air_comes_with_its_villages(client):
    first = _row("K1", "1", **TESTED)
    (site,) = _bring(client, [first], [first, _row("K1", "2", site_type="Add Tech", stage=ON_AIR, launch_date_greg=date(2026, 5, 4))])
    assert _lines(site) == [("Second type", None, "Add Tech, 1 village")] and list(_uep()) == ["New Site"]
    _answer(client, site)
    assert _uep()["Add Tech"] == (TECH, ["2"], None)
    with SessionLocal() as db:
        assert db.scalar(select(WorkItem.launch_date_gregorian).where(WorkItem.site_type == "Add Tech")) == date(2026, 5, 4)


def test_a_site_gone_on_air_waits(client):
    first = [_row("K1", "1"), _row("K2", "2", **TESTED)]
    (site,) = _bring(client, first, first[:1])
    assert _uep("K2") and (site["short"], site["asks"]) == ("Leaves UEP", True)
    # Still open with the next file, where nothing changed.
    (site,) = _bring(client, first[:1])
    _answer(client, site)
    assert _uep("K2") == {}
    (site,) = _sites(client)
    assert client.post(f"{API}/removed-sites/{site['restore_id']}/restore", headers=client.admin).status_code == 204
    assert _uep("K2") == {"New Site": (TECH, ["2"], "Done")}


@pytest.mark.parametrize("before, after", [(TOWER, ON_AIR), (ON_AIR, TOWER)])
def test_one_of_the_two_on_air_is_enough(client, before, after):
    (site,) = _bring(client, [_row("K1", "1", stage=before)], [_row("K1", "1", stage=after, tech="2G")])
    assert (site["stage"], site["asks"]) == ("on_air", True) and _uep()["New Site"][0] == TECH


def test_a_tested_site_waits_whatever_its_stage(client):
    (site,) = _bring(client, [_row("K1", "1", stage=TOWER, dt_status="Done")], [_row("K1", "1", stage=TOWER, tech="2G")])
    assert site["asks"] and _uep()["New Site"][0] == TECH


def test_a_newer_file_asks_again_with_its_own_value(client):
    _bring(client, [_row("K1", "1", stage=ON_AIR)], [_row("K1", "1", stage=ON_AIR, tech="2G")])
    (site,) = _bring(client, [_row("K1", "1", stage=ON_AIR, tech="2G3G")])
    assert _lines(site) == [("Technology", TECH, "2G3G")] and len(site["requests"]) == 1
    (old,) = _sites(client, at=1)
    assert (old["asks"], old["short"]) == (False, "Asked again with a newer file")
    # And back to what UEP has: nothing to ask any more.
    _bring(client, [_row("K1", "1", stage=ON_AIR)])
    assert client.get(f"{API}/change-requests/count", headers=client.admin).json() == {"pending": 0}


# --------------------------------------------------------------------------
# Answers, scope and what else reads it
# --------------------------------------------------------------------------
def test_all_answers_are_kept_or_none(client):
    first = [_row(code, "1", stage=ON_AIR) for code in ("K1", "K2")]
    one, two = _bring(client, first, [_row(code, "1", stage=ON_AIR, tech="2G") for code in ("K1", "K2")])
    _answer(client, one, {"requests": [99999]}, status=409)
    assert _uep()["New Site"][0] == TECH
    _answer(client, one)
    _answer(client, one, two, status=409)
    assert _uep("K2")["New Site"][0] == TECH


def test_a_coordinator_reads_own_provinces_and_does_not_answer(client):
    first = [_row("K1", "1", stage=ON_AIR), _row("F1", "2", stage=ON_AIR, province=FARS)]
    _bring(client, first, [_row("K1", "1", stage=ON_AIR, tech="2G"), _row("F1", "2", stage=ON_AIR, tech="2G", province=FARS)])
    coordinator = _user(client, "stagecoordfars", "Coordinator", [FARS])
    (site,) = _sites(client, coordinator)
    assert site["site_code"] == "F1"
    r = client.post(f"{API}/comparisons/answers", headers=coordinator, json={"answers": [{"requests": site["requests"], "take": True}]})
    assert r.status_code == 403
    assert [s["site_code"] for s in _sites(client, province=KERMAN)] == ["K1"]


def test_the_preview_says_what_the_import_does_and_writes_nothing(client):
    first = [_row("K1", "1", stage=TOWER), _row("K2", "2", **TESTED), _row("K3", "3"), _row("K4", "4", **TESTED), _row("K5", "5", **TESTED)]
    then = [_row("K1", "1", stage=TOWER, tech="2G"), _row("K2", "2", **TESTED), _row("K2", "6", **TESTED),
            _row("K4", "4", site_type="Add Tech", **TESTED), _row("K7", "7")]
    _bring(client, first)
    seen = _send(client, "preview", *then)["sites"]
    assert _uep()["New Site"][0] == TECH and _uep("K3")

    def about(sites):
        return [{k: s[k] for k in ("id", "stage", "asks", "lines", "short")} for s in sites]

    assert [s["site_code"] for s in seen] == ["K1", "K2", "K3", "K4", "K5", "K7"]
    assert about(seen) == about(_bring(client, then))


def test_a_removed_village_is_not_counted_anywhere(client):
    both = [_row("K1", "1", stage=TOWER), _row("K1", "2", stage=TOWER)]
    _bring(client, both, [both[0], _row("K1", "2", stage=TOWER, flag=SATELLITE)])
    with SessionLocal() as db:
        wi = db.scalar(select(WorkItem))
        page = client.get(f"/api/v1/explorer/sites/{wi.id}/villages", headers=client.admin)
    found = client.get("/api/v1/explorer/sites", headers=client.admin, params={"q": "K1"}).json()
    assert page.status_code == 200, page.text
    assert '"V1"' in json.dumps(page.json()) and '"V2"' not in json.dumps(page.json())
    assert found["total"] == 1 and '"V2"' not in json.dumps(found)


def test_what_an_older_release_left_waiting_before_on_air(client):
    _bring(client, [_row("K1", "1", stage=TOWER), _row("K2", "2", stage=ON_AIR)])
    with SessionLocal() as db:
        batch = db.scalar(select(CpmImportBatch))
        for wi in db.scalars(select(WorkItem)):
            db.add(CpmChangeRequest(import_batch_id=batch.id, work_item_id=wi.id, site_code=wi.site.site_code, status="Pending",
                                    change_type="requested_tech", field_name="requested_technology", old_value=TECH, new_value="2G"))
        db.commit()
        assert daily_jobs.settle_cpm_changes(db) == 1
        assert daily_jobs.settle_cpm_changes(db) == 0
    assert (_uep()["New Site"][0], _uep("K2")["New Site"][0]) == ("2G", TECH)


def test_an_erase_keeps_the_sites_readable(client):
    _bring(client, [_row("K1", "1", stage=ON_AIR), _row("K2", "2", stage=TOWER)],
           [_row("K1", "1", stage=ON_AIR, tech="2G"), _row("K2", "2", stage=TOWER, tech="2G")])
    assert client.post(f"{API}/wipe-data", headers=client.admin, json={"confirm": "ERASE ALL CPM DATA"}).status_code == 200
    one, two = _sites(client)
    assert [(s["stage"], s["asks"], _lines(s)) for s in (one, two)] == [
        ("on_air", False, [("Technology", TECH, "2G")]), ("tower", False, [("Technology", TECH, "2G")])]
