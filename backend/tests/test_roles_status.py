"""Roles Performance, Status: where everything stands, and why the rest isn't
done (UEP-43a).

"Today" is pinned to 10 Mehr 1405. The dataset is small and every expected
figure names its arithmetic. Every site has two target villages unless noted;
all are on air unless noted.

    site     what UEP records                                  drive test row
    S-rev    active assignment + a submitted drive test        Waiting for review
    S-back   active assignment, handed back                    Handed back
    S-with   active assignment                                 With contractor
    S-hc     an open health check                              Health check
    S-tri    failed check, no category                         Awaiting triage
    S-fix    failed, open fixes in two categories (4 villages) the one opened first
    S-rec    failed, every fix closed                          Waiting for re-check
    S-pass   Ready check, no assignment                        Ready for drive test
    S-ong    nothing in UEP, CPM Ongoing                       Ongoing (from CPM)
    S-prob   nothing in UEP, CPM Problematic                   Problematic (from CPM...)
    S-new    nothing, blank                                    Not started
    S-off    not on air                                        (in no drive test row)
    S-nov    on air, no target village                         (not counted at all)

DT done: S-done (CPM Done, 4 villages), S-both (CPM Done, 2 villages).

    S-done  a1 ICT+CRA approved
            a2 ICT approved; CRA filed, Pending           -> CRA In validation
            a3 ICT rejected (a category); CRA Returned    -> ICT rejected row, CRA Returned
            a4 nothing filed (ICT item in a sent batch)   -> ICT Sent, CRA Waiting for feedback
    S-both  both villages approved by ICT and CRA: the only site approved by both.

Run with:  cd backend && pytest tests/test_roles_status.py -q
"""
import io
import os
import sys
from datetime import datetime, time, timedelta, timezone

import pytest

os.environ["DATABASE_URL"] = "sqlite:////tmp/uep_status_pytest.db"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402
from openpyxl import load_workbook  # noqa: E402

from app.core import jalali  # noqa: E402
from app.core.database import SessionLocal  # noqa: E402
from tests.conftest import create_schema, login_as_role, login_form  # noqa: E402

DB_FILE = "/tmp/uep_status_pytest.db"
TODAY = jalali.from_shamsi_date(1405, 7, 10)
TEHRAN, MAZANDARAN = "تهران", "مازندران"
ALPHA, BETA = "ST-Alpha", "ST-Beta"
ON_AIR = "راه_اندازی_دائم"
NEW_CATEGORY = "ST Brand New Category"
NEW_REJECTION = "ST New Rejection"


def at(year: int, month: int, day: int) -> datetime:
    local = datetime.combine(jalali.from_shamsi_date(year, month, day), time(12), tzinfo=jalali.TEHRAN)
    return local.astimezone(timezone.utc)


@pytest.fixture(autouse=True)
def _today(monkeypatch):
    monkeypatch.setattr(jalali, "tehran_today", lambda: TODAY)


@pytest.fixture(scope="module")
def client():
    if os.path.exists(DB_FILE):
        os.remove(DB_FILE)
    create_schema()
    from app.main import app

    with TestClient(app) as c:
        yield c


def _admin(client) -> dict:
    response = client.post("/api/v1/auth/login", data=login_form(client))
    return {"Authorization": f"Bearer {response.cookies['uep_session']}"}


def _token(client, role: str) -> dict:
    return login_as_role(client, _admin(client)["Authorization"].split()[1], role)


def _user_id(client, admin_h, username: str) -> int:
    users = client.get("/api/v1/admin/users", headers=admin_h).json()
    return next(u["id"] for u in users if u["username"] == username)


def _contractor_account(client, admin_h, contractor_id: int, username: str) -> dict:
    roles = client.get("/api/v1/reference/roles", headers=admin_h).json()
    role_id = next(r["id"] for r in roles if r["name"] == "Contractor")
    password = "Roles-Status-Passw0rd"
    created = client.post(
        "/api/v1/admin/users", headers=admin_h,
        json={"username": username, "password": password, "first_name": "St",
              "family_name": "Contractor", "role_id": role_id,
              "contractor_id": contractor_id, "sees_all_provinces": False, "province_ids": []},
    )
    assert created.status_code == 201, created.text
    response = client.post("/api/v1/auth/login", data=login_form(client, username, password))
    return {"Authorization": f"Bearer {response.cookies['uep_session']}"}


@pytest.fixture(scope="module")
def actors(client):
    admin_h = _admin(client)
    pm = _token(client, "PM")
    coordinator = _token(client, "Coordinator")
    response = client.put(
        f"/api/v1/kpi/mapping/links/{_user_id(client, admin_h, 'test_coordinator')}",
        headers=pm, json={"kpi_person_name": "Amir"},
    )
    assert response.status_code == 200, response.text
    ids = _seed()
    return {
        "pm": pm, "coordinator": coordinator, "ids": ids,
        "viewer": _token(client, "Viewer"),
        "alpha": _contractor_account(client, admin_h, ids["alpha"], "st_alpha"),
        "beta": _contractor_account(client, admin_h, ids["beta"], "st_beta"),
    }


# ----- Data ------------------------------------------------------------------


def _seed() -> dict:
    from app.models.acceptance_case import AcceptanceCase, AcceptanceRejectionCategory
    from app.models.acceptance_workflow import AcceptanceSubmission, AcceptanceSubmissionTech
    from app.models.health_check import HcAssignment, HcRemediation, HcTask
    from app.models.reference import Contractor, ProblemCategory, Province, Role
    from app.models.submission import SubmissionBatch, SubmissionItem
    from app.models.workitem import Assignment, DriveTest, Site, Village, WorkItem

    db = SessionLocal()
    try:
        provinces = {p.name: p for p in db.query(Province).filter(Province.name.in_([TEHRAN, MAZANDARAN]))}
        alpha, beta = (Contractor(name=n, type="drive_test") for n in (ALPHA, BETA))
        db.add_all([alpha, beta])
        db.flush()

        # Categories come from the tables: add one, and it must appear as a row.
        owner_role = db.query(Role).filter(Role.is_category_owner.is_(True)).first()
        categories = db.query(ProblemCategory).order_by(ProblemCategory.id).limit(2).all()
        new_category = ProblemCategory(name=NEW_CATEGORY, owner_role_id=owner_role.id, sla_days=5)
        rejection = AcceptanceRejectionCategory(
            code="st_new", label=NEW_REJECTION, basket_role=owner_role.name, sort=99)
        db.add_all([new_category, rejection])
        db.flush()

        assignment = HcAssignment(code="HC-ST", contractor_id=alpha.id, assigned_at=at(1405, 6, 20))
        second = HcAssignment(code="HC-ST2", contractor_id=alpha.id, assigned_at=at(1405, 6, 21))
        db.add_all([assignment, second])
        db.flush()

        def work_item(code, *, province=TEHRAN, contractor=None, dt=None, on_air=True, launch=None):
            site = Site(site_code=code, province_id=provinces[province].id)
            db.add(site)
            db.flush()
            wi = WorkItem(
                site_id=site.id, site_type="A", requested_technology="2G",
                last_stage=ON_AIR if on_air else "Site Survey",
                launch_date_gregorian=launch or jalali.from_shamsi_date(1405, 5, 1),
                dt_status=dt, dt_sc_contractor_id=contractor.id if contractor else None,
                dt_date_gregorian=jalali.from_shamsi_date(1405, 6, 1) if dt == "Done" else None,
                current_stage="New",
            )
            db.add(wi)
            db.flush()
            return wi

        def villages(wi, count=2):
            made = [Village(work_item_id=wi.id, village_code=f"{wi.site.site_code}-v{i}",
                            village_name="روستا", target_classification="هدف") for i in range(count)]
            db.add_all(made)
            db.flush()
            return made

        def assign(wi, contractor, *, returned=None, when=at(1405, 6, 25)):
            db.add(Assignment(work_item_id=wi.id, assignment_type="first", contractor_id=contractor.id,
                              assigned_at=when, is_active=True, returned_at=returned))

        def task(wi, result, *, completed=at(1405, 6, 28), group=assignment):
            t = HcTask(hc_assignment_id=group.id, work_item_id=wi.id, overall_result=result,
                       completed_at=completed, reviewed_at=completed)
            db.add(t)
            db.flush()
            return t

        def fix(t, wi, category, *, opened=at(1405, 6, 29), closed=None):
            db.add(HcRemediation(hc_task_id=t.id, work_item_id=wi.id, problem_category_id=category.id,
                                 owner_role_id=owner_role.id, opened_at=opened, closed_at=closed))

        sites = {}
        sites["rev"] = work_item("S-rev", contractor=alpha)
        assign(sites["rev"], alpha)
        db.add(DriveTest(work_item_id=sites["rev"].id, status="Submitted", submitted_at=at(1405, 7, 8)))
        sites["back"] = work_item("S-back", contractor=alpha)
        assign(sites["back"], alpha, returned=at(1405, 7, 1))
        sites["with"] = work_item("S-with", contractor=alpha, province=MAZANDARAN)
        assign(sites["with"], alpha)
        sites["hc"] = work_item("S-hc", contractor=beta)
        db.add(HcTask(hc_assignment_id=second.id, work_item_id=sites["hc"].id, round_no=1))
        sites["tri"] = work_item("S-tri")
        task(sites["tri"], "NotReady")
        sites["fix"] = work_item("S-fix")
        fixing = task(sites["fix"], "NotReady")
        # Recorded second, opened first: the opening date decides.
        fix(fixing, sites["fix"], categories[0], opened=at(1405, 7, 2))
        fix(fixing, sites["fix"], new_category)
        sites["rec"] = work_item("S-rec")
        recheck = task(sites["rec"], "NotReady")
        fix(recheck, sites["rec"], categories[0], closed=at(1405, 7, 5))
        sites["pass"] = work_item("S-pass")
        task(sites["pass"], "Ready")
        sites["ong"] = work_item("S-ong", dt="Ongoing")
        sites["prob"] = work_item("S-prob", dt="Problematic")
        sites["new"] = work_item("S-new")
        sites["off"] = work_item("S-off", on_air=False)
        sites["nov"] = work_item("S-nov")  # no target village: not counted
        sites["done"] = work_item("S-done", dt="Done", contractor=alpha)
        sites["both"] = work_item("S-both", dt="Done", contractor=alpha)

        counts = {"fix": 4, "done": 4}
        made = {}
        for key, wi in sites.items():
            if key != "nov":
                made[key] = villages(wi, counts.get(key, 2))

        a1, a2, a3, a4 = made["done"]

        def approve(village, authority):
            setattr(village, f"{authority.lower()}_status", "Approved")

        def filing(village, authority, status, *, reviewed=None):
            sub = AcceptanceSubmission(
                village_id=village.id, authority=authority, round_no=1, letter_number="L", source="Contractor",
                review_status=status, submitted_at=at(1405, 7, 2), reviewed_at=reviewed)
            sub.technologies = [AcceptanceSubmissionTech(technology="2G", claimed_status="Approved")]
            db.add(sub)

        def case(village, authority, state, *, category=None, legacy=False):
            db.add(AcceptanceCase(
                village_id=village.id, authority=authority, state=state, state_since=jalali.from_shamsi_date(1405, 6, 30),
                category_id=category.id if category else None,
                basket_role=category.basket_role if category else "Contractor", legacy=legacy))

        for village in (a1, a2, *made["both"]):
            approve(village, "ICT")
        for village in (a1, *made["both"]):
            approve(village, "CRA")
        case(a2, "CRA", "waiting")
        filing(a2, "CRA", "Pending")
        case(a3, "ICT", "rejected", category=rejection)
        case(a3, "CRA", "waiting")
        filing(a3, "CRA", "Returned", reviewed=at(1405, 7, 3))
        case(a4, "ICT", "waiting", legacy=True)
        case(a4, "CRA", "waiting")
        batch = SubmissionBatch(number=1, status="sent")
        db.add(batch)
        db.flush()
        db.add(SubmissionItem(batch_id=batch.id, village_id=a4.id, reason="new_dt", source="batch",
                              sent_at=jalali.from_shamsi_date(1405, 7, 1)))
        db.commit()
        return {"alpha": alpha.id, "beta": beta.id, "later_category": categories[0].name}
    finally:
        db.close()


# ----- Helpers ---------------------------------------------------------------


def _status(client, headers, status=200, **params):
    response = client.get("/api/v1/kpi/status", headers=headers, params=params)
    assert response.status_code == status, response.text
    return response.json() if status == 200 else response


def _rows(payload, column):
    return {r["reason"]: r for r in payload["columns"][column]["rows"]}


def _chain(payload):
    return {c["key"]: c for c in payload["chain"]}


def _drill(client, headers, **params):
    response = client.get("/api/v1/kpi/status/drill", headers=headers, params=params)
    assert response.status_code == 200, response.text
    return response.json()


# ----- Staff: drive test -----------------------------------------------------


def test_each_state_lands_in_its_own_row(client, actors):
    rows = _rows(_status(client, actors["pm"]), "dt")
    expected = {
        "Waiting for review": 2, "Handed back": 2, "With contractor": 2, "Health check": 2,
        "Awaiting triage": 2, "Waiting for re-check": 2, "Ready for drive test": 2,
        "Ongoing (from CPM)": 2, "Problematic (from CPM, no category)": 2, "Not started": 2,
    }
    assert {k: rows[k]["villages"] for k in expected} == expected
    # S-with and S-rev share a contractor but a submitted drive test is staff's.
    assert rows["Waiting for review"]["owner"] == "PM / coordinator"
    assert rows["With contractor"]["owner"] == "Contractor"
    assert rows["Waiting for review"]["sites"] == 1


def test_ready_for_recheck_is_never_ready_for_drive_test(client, actors):
    rows = _rows(_status(client, actors["pm"]), "dt")
    assert rows["Waiting for re-check"]["villages"] == 2
    assert rows["Ready for drive test"]["villages"] == 2  # S-pass only


def test_cpm_states_are_marked_and_not_started_is_the_remainder(client, actors):
    rows = _rows(_status(client, actors["pm"]), "dt")
    assert rows["Ongoing (from CPM)"]["note"] == "from CPM"
    assert rows["Problematic (from CPM, no category)"]["group"] == "Problematic"
    assert rows["Not started"]["note"] == "from CPM"


def test_a_site_with_several_open_fixes_sits_in_the_one_opened_first(client, actors):
    dt = _status(client, actors["pm"])["columns"]["dt"]
    problem_rows = [r for r in dt["rows"] if r["group"] == "Problematic" and r["note"] is None]
    # The category comes from the table: it was added by this test's data.
    assert [(r["reason"], r["villages"], r["sites"]) for r in problem_rows] == [(NEW_CATEGORY, 4, 1)]
    # The list and the file still name every open fix.
    later = actors["ids"]["later_category"]
    listed = _drill(client, actors["pm"], column="dt", reason=NEW_CATEGORY)
    assert {i["state"] for i in listed["items"]} == {f"{NEW_CATEGORY} · {later}"}
    rows = _file_rows(client, actors["pm"], [f"reason:{NEW_CATEGORY}", "col:dt"])
    assert [r["Drive test reason"] for r in rows] == [f"{NEW_CATEGORY} · {later}"] * 4


def test_drive_test_rows_reconcile_to_pending(client, actors):
    dt = _status(client, actors["pm"])["columns"]["dt"]
    pending = dt["pending"]
    # Eleven sites of two + S-fix's four: on air and not DT done.
    assert pending == {"villages": 24, "sites": 11}
    assert sum(g["villages"] for g in dt["groups"]) == pending["villages"]
    assert sum(r["villages"] for r in dt["rows"]) == pending["villages"]
    assert sum(r["sites"] for r in dt["rows"]) == pending["sites"]
    assert dt["base"] == {"key": "on_air", "label": "on air", "villages": 30, "sites": 13}


# ----- Chain and acceptance ----------------------------------------------------


def test_total_assigned_is_the_pipeline_total(client, actors):
    chain = _chain(_status(client, actors["pm"]))
    area = client.get("/api/v1/kpi/area", headers=actors["pm"]).json()
    assert chain["assigned"]["villages"] == area["totals"]["villages"]
    # S-nov has no target village, so it is not a site here.
    assert chain["assigned"]["sites"] == 14 and chain["assigned"]["villages"] == 32


def test_dt_done_counts_cpm_imported_done_sites(client, actors):
    chain = _chain(_status(client, actors["pm"]))
    assert chain["dt_done"]["villages"] == 6 and chain["dt_done"]["sites"] == 2
    assert chain["on_air"]["villages"] == 30


def test_a_site_is_approved_only_when_all_its_villages_are(client, actors):
    chain = _chain(_status(client, actors["pm"]))
    # S-done has two villages approved by ICT, but not all four.
    assert chain["ict_approved"]["villages"] == 4 and chain["ict_approved"]["sites"] == 1
    assert chain["cra_approved"]["villages"] == 3 and chain["cra_approved"]["sites"] == 1
    assert chain["both_approved"]["villages"] == 3 and chain["both_approved"]["sites"] == 1
    assert chain["ict_approved"]["pct"] == pytest.approx(66.7, abs=0.1)


def test_ict_rows_reconcile_and_split_by_sending(client, actors):
    column = _status(client, actors["pm"])["columns"]["ict"]
    assert column["pending"]["villages"] == 2  # a3, a4
    rows = _rows({"columns": {"ict": column}}, "ict")
    assert rows[NEW_REJECTION]["villages"] == 1 and rows[NEW_REJECTION]["group"] == "Rejected"
    assert rows["Sent, waiting for ICT"]["villages"] == 1
    assert rows["Sent, waiting for ICT"]["note"] == "imported"
    assert sum(r["villages"] for r in column["rows"]) == column["pending"]["villages"]


def test_by_owner_counts_each_village_once_and_matches_the_rows(client, actors):
    for key in ("dt", "ict", "cra"):
        column = _status(client, actors["pm"])["columns"][key]
        owners = column["owners"]
        assert owners, key
        for o in owners:
            mine = [r for r in column["rows"] if r["owner"] == o["owner"]]
            assert o["villages"] <= sum(r["villages"] for r in mine)
            assert sorted(o["reasons"]) == sorted({r["reason"] for r in mine})
            assert o["villages"] <= sum(o["tones"].values()) <= sum(r["villages"] for r in mine)
            drilled = _drill(client, actors["pm"], column=key, owner=o["owner"])
            assert drilled["villages"] == o["villages"], (key, o["owner"])


def test_cra_rows_reconcile_and_read_the_filing(client, actors):
    column = _status(client, actors["pm"])["columns"]["cra"]
    rows = _rows({"columns": {"cra": column}}, "cra")
    assert column["pending"]["villages"] == 3  # a2, a3, a4
    assert rows["In validation"]["owner"] == "Coordinator"
    assert rows["Returned"]["owner"] == "Contractor"
    assert rows["Waiting for feedback"]["villages"] == 1
    assert sum(r["villages"] for r in column["rows"]) == column["pending"]["villages"]


# ----- Contractor --------------------------------------------------------------


def test_a_contractor_sees_only_assigned_sites_and_two_kinds_of_row(client, actors):
    payload = _status(client, actors["alpha"])
    assert payload["own"] is True
    keys = [c["key"] for c in payload["chain"]]
    assert keys == ["assigned", "dt_done", "ict_approved", "cra_approved", "both_approved"]
    chain = _chain(payload)
    # Alpha holds S-rev, S-back, S-with, S-done and S-both (two villages each,
    # S-done four): never the health-check, CPM or not-on-air sites.
    assert chain["assigned"]["sites"] == 5 and chain["assigned"]["villages"] == 12
    assert chain["dt_done"]["villages"] == 6
    dt = payload["columns"]["dt"]
    assert dt["base"]["key"] == "assigned"
    assert {r["group"] for r in dt["rows"]} == {"Waiting for your drive test", "Handed in"}
    assert not {r["reason"] for r in dt["rows"]} & {"Health check", "Not started", "With contractor"}
    handed = next(r for r in dt["rows"] if r["reason"] == "Handed in, waiting for review")
    assert handed["owner"] == "PM / coordinator" and handed["villages"] == 2
    assert sum(r["villages"] for r in dt["rows"]) == dt["pending"]["villages"] == 6
    province_lines = [r for r in dt["rows"] if r["group"] == "Waiting for your drive test"]
    assert {r["reason"] for r in province_lines} == {TEHRAN, MAZANDARAN}


def test_a_contractor_cannot_ask_for_another_companys_scope(client, actors):
    assert _status(client, actors["alpha"], status=403, scope=f"contractor:{BETA}").status_code == 403
    assert _status(client, actors["alpha"], status=403, scope="country").status_code == 403
    own = _status(client, actors["alpha"], scope=f"contractor:{ALPHA}")
    assert own["own"] is True


def test_the_other_contractor_has_a_separate_universe(client, actors):
    chain = _chain(_status(client, actors["beta"]))
    assert chain["assigned"]["sites"] == 1  # S-hc only
    assert chain["dt_done"]["villages"] == 0


# ----- Other roles -------------------------------------------------------------


def test_pm_and_viewer_can_pick_a_scope(client, actors):
    for who in ("pm", "viewer"):
        payload = _status(client, actors[who], scope=f"contractor:{ALPHA}")
        assert _chain(payload)["assigned"]["sites"] == 5
        assert payload["own"] is False


def test_a_coordinator_is_confined_to_their_scope(client, actors):
    whole = _chain(_status(client, actors["pm"]))["assigned"]["villages"]
    mine = _status(client, actors["coordinator"])
    assert _chain(mine)["assigned"]["villages"] <= whole
    _status(client, actors["coordinator"], status=403, scope="country")
    _status(client, actors["coordinator"], status=403, scope="rm:Somebody Else")
    _status(client, actors["coordinator"], status=403, scope="contractor:No Such Company")


# ----- Drill and export --------------------------------------------------------


def test_a_row_drills_to_exactly_its_villages(client, actors):
    payload = _status(client, actors["pm"])
    for column in ("dt", "ict", "cra"):
        for row in payload["columns"][column]["rows"]:
            listed = _drill(client, actors["pm"], column=column, reason=row["reason"], owner=row["owner"])
            assert listed["total"] == row["villages"] == len(listed["items"])
            assert listed["sites"] == row["sites"]


def test_a_drill_groups_by_lens_and_each_group_drills_to_its_villages(client, actors):
    for lens in ("contractor", "province", "coordinator"):
        listed = _drill(client, actors["pm"], column="dt", group_by=lens)
        groups = listed["groups"]
        assert sum(g["villages"] for g in groups) == listed["villages"]
        assert [g["villages"] for g in groups] == sorted((g["villages"] for g in groups), reverse=True)
        for g in groups:
            one = _drill(client, actors["pm"], column="dt", group_by=lens, group_key=g["name"])
            assert one["total"] == g["villages"] and one["sites"] == g["sites"]
    bad = client.get("/api/v1/kpi/status/drill", headers=actors["pm"], params={"column": "dt", "group_by": "x"})
    assert bad.status_code == 422


def test_a_whole_column_drills_to_its_pending_villages_once_each(client, actors):
    pending = _status(client, actors["pm"])["columns"]["dt"]["pending"]
    listed = _drill(client, actors["pm"], column="dt")
    assert listed["total"] == pending["villages"] == len(listed["items"])
    ids = [(i["site_id"], i["village_id"]) for i in listed["items"]]
    assert len(ids) == len(set(ids))


def test_a_chain_card_drills_to_its_villages_and_sites(client, actors):
    chain = _chain(_status(client, actors["pm"]))
    for key in ("assigned", "on_air", "dt_done", "ict_approved", "cra_approved", "both_approved"):
        villages = _drill(client, actors["pm"], column=key)
        assert villages["total"] == chain[key]["villages"]
    sites = _drill(client, actors["pm"], column="dt_done", unit="sites")
    assert sites["total"] == chain["dt_done"]["sites"] == len(sites["items"])


def test_the_excel_file_total_equals_the_number_clicked(client, actors):
    row = next(r for r in _status(client, actors["pm"])["columns"]["dt"]["rows"] if r["reason"] == "With contractor")
    response = client.get(
        "/api/v1/kpi/status/drill.xlsx", headers=actors["pm"],
        params={"column": "dt", "reason": row["reason"], "owner": row["owner"]},
    )
    assert response.status_code == 200
    sheet = load_workbook(io.BytesIO(response.content)).worksheets
    assert len(sheet) == 1
    rows = list(sheet[0].iter_rows(values_only=True))
    assert rows[0] == ("Site ID", "Village ID", "Village name", "Province", "Contractor", "State", "Days")
    assert len(rows) - 1 == row["villages"] == 2
    whole = client.get("/api/v1/kpi/status.xlsx", headers=actors["pm"])
    assert whole.status_code == 200


def test_a_drill_cannot_cross_scope(client, actors):
    response = client.get("/api/v1/kpi/status/drill", headers=actors["alpha"],
                          params={"column": "dt", "scope": f"contractor:{BETA}"})
    assert response.status_code == 403
    mine = _drill(client, actors["alpha"], column="assigned")
    assert mine["total"] == 12
    assert client.get("/api/v1/kpi/status/drill", headers=actors["pm"],
                      params={"column": "nonsense"}).status_code == 422


def test_the_response_is_fast_and_never_one_query_per_site(client, actors):
    import time

    from sqlalchemy import event

    from app.core.database import engine

    counted = []

    def count(*_args, **_kwargs):
        counted.append(1)

    event.listen(engine, "before_cursor_execute", count)
    try:
        started = time.perf_counter()
        _status(client, actors["pm"])
        elapsed = time.perf_counter() - started
    finally:
        event.remove(engine, "before_cursor_execute", count)
    assert elapsed < 0.5
    # A fixed handful per request, however many sites: far below one per site.
    assert len(counted) < 60


def test_lenses_list_the_contractors_for_a_coordinator(client, actors):
    body = client.get("/api/v1/kpi/lenses", headers=actors["coordinator"]).json()
    assert body["selectable"] is False
    assert isinstance(body["contractors"], list)
    assert "contractors" not in client.get("/api/v1/kpi/lenses", headers=actors["alpha"]).json()


# ----- Who holds it (UEP-48), the details panel and the waits (UEP-76) ---------

GROUPINGS = ("province", "region", "contractor", "coordinator", "rm")
SCOPES = (None, f"contractor:{ALPHA}", f"province:{TEHRAN}")


def _holders(client, headers, status=200, **params):
    response = client.get("/api/v1/kpi/status/holders", headers=headers, params=params)
    assert response.status_code == status, response.text
    return response.json() if status == 200 else response


def _panel(client, headers, filters=(), status=200, **params):
    response = client.get("/api/v1/kpi/status/panel", headers=headers,
                          params=[*(("f", f) for f in filters), *params.items()])
    assert response.status_code == status, response.text
    return response.json() if status == 200 else response


def _pending(payload, sites=()) -> dict:
    """Pending per column: villages, or work items (sites) for the columns named."""
    return {key: col["pending"]["sites" if key in sites else "villages"] for key, col in payload["columns"].items()}


@pytest.mark.parametrize("scope", SCOPES)
@pytest.mark.parametrize("group_by", GROUPINGS)
def test_holders_totals_equal_the_status_columns(client, actors, group_by, scope):
    params = {"group_by": group_by, **({"scope": scope} if scope else {})}
    body = _holders(client, actors["pm"], **params)
    status = _pending(_status(client, actors["pm"], **({"scope": scope} if scope else {})), sites=("dt",))
    totals = body["totals"]
    assert {k: totals[k] for k in ("dt", "ict", "cra")} == status
    for key in ("dt", "ict", "cra"):
        assert sum(r[key] for r in body["rows"]) == totals[key]


def test_a_provinces_contractor_rows_sum_to_the_province(client, actors):
    body = _holders(client, actors["pm"], group_by="province")
    for row in body["rows"]:
        assert row["meta"] is not None and set(row["meta"]) == {"coordinator", "rm"}
        sub = _holders(client, actors["pm"], group_by="province", expand=row["key"])
        for key in ("dt", "ict", "cra"):
            assert sum(r[key] for r in sub["rows"]) == row[key], (row["key"], key)


def test_holders_default_sort_is_drive_test_high_to_low(client, actors):
    rows = _holders(client, actors["pm"], group_by="contractor")["rows"]
    assert [r["dt"] for r in rows] == sorted((r["dt"] for r in rows), reverse=True)


def test_who_may_group_by_what(client, actors):
    assert [g["key"] for g in _status(client, actors["pm"])["groupings"]] == list(GROUPINGS)
    assert [g["key"] for g in _status(client, actors["coordinator"])["groupings"]] == ["province", "contractor"]
    assert [g["key"] for g in _status(client, actors["alpha"])["groupings"]] == ["province"]
    for group_by in ("region", "coordinator", "rm"):
        _holders(client, actors["coordinator"], status=403, group_by=group_by)
    _holders(client, actors["alpha"], status=403, group_by="contractor")
    _holders(client, actors["pm"], status=422, group_by="nobody")
    _holders(client, actors["pm"], status=422, group_by="contractor", expand=TEHRAN)


def test_a_coordinator_never_sees_another_region(client, actors):
    _holders(client, actors["coordinator"], status=403, scope="country")
    _holders(client, actors["coordinator"], status=403, scope="rm:Somebody Else")
    _panel(client, actors["coordinator"], ["col:dt"], status=403, scope="country")
    mine = _holders(client, actors["coordinator"])
    assert {k: mine["totals"][k] for k in ("dt", "ict", "cra")} == _pending(
        _status(client, actors["coordinator"]), sites=("dt",))
    panel = _panel(client, actors["coordinator"], ["col:assigned"])
    assert {s["key"] for s in panel["sections"]}.isdisjoint({"coordinator", "rm", "region"})
    for person in ("rm:Anyone", "coordinator:Anyone", "region:Anywhere"):
        for path in ("panel", "panel/villages", "panel/villages.xlsx"):
            response = client.get(f"/api/v1/kpi/status/{path}", headers=actors["coordinator"],
                                  params=[("f", "col:dt"), ("f", person)])
            assert response.status_code == 403, (path, person)


def _sections(panel) -> dict:
    return {s["key"]: s["rows"] for s in panel["sections"]}


#: What each selection counts in the panel's sections.
COLUMNS = {"dt": "sites", "ict": "villages", "cra": "villages"}
STEPS = ("assigned", "on_air", "dt_done", "ict_approved", "cra_approved", "both_approved")


def _file(client, headers, filters=None, status=200, **params):
    path = "status.xlsx" if filters is None else "status/panel/villages.xlsx"
    response = client.get(f"/api/v1/kpi/{path}", headers=headers,
                          params=[*(("f", f) for f in filters or ()), *params.items()])
    assert response.status_code == status, response.text
    return response


def _file_rows(client, headers, filters=None, **params) -> list[dict]:
    response = _file(client, headers, filters, **params)
    header, *rows = load_workbook(io.BytesIO(response.content)).worksheets[0].iter_rows(values_only=True)
    assert int(response.headers["X-Row-Count"]) == len(rows)
    return [dict(zip(header, r, strict=True)) for r in rows]


@pytest.mark.parametrize("stage", [*COLUMNS, *STEPS])
def test_a_panel_is_the_number_clicked_and_its_sections_add_up(client, actors, stage):
    status = _status(client, actors["pm"])
    clicked = status["columns"][stage]["pending"] if stage in COLUMNS else _chain(status)[stage]
    panel = _panel(client, actors["pm"], [f"col:{stage}"])
    assert panel["villages"] == clicked["villages"]
    assert panel["unit"] == COLUMNS.get(stage, "villages")
    sections = _sections(panel)
    assert ("reason" in sections) == (stage in COLUMNS)
    for key, rows in sections.items():
        assert sum(r["count"] for r in rows) == panel[panel["unit"]], key
        assert len(rows) > 1, key


@pytest.mark.parametrize("stage", [*COLUMNS, *STEPS])
def test_every_row_of_a_panel_opens_its_own_number(client, actors, stage):
    panel = _panel(client, actors["pm"], [f"col:{stage}"])
    for section in panel["sections"]:
        for row in section["rows"]:
            f = [f"col:{stage}", f"{section['key']}:{row['key']}"]
            deeper = _panel(client, actors["pm"], f)
            assert deeper[deeper["unit"]] == row["count"], f
            assert section["key"] not in _sections(deeper)


def test_a_step_and_what_is_left_after_it_make_the_step_before(client, actors):
    status = _status(client, actors["pm"])
    chain, left = _chain(status), {k: c["pending"] for k, c in status["columns"].items()}
    assert chain["on_air"]["sites"] - chain["dt_done"]["sites"] == left["dt"]["sites"]
    assert chain["dt_done"]["villages"] - chain["ict_approved"]["villages"] == left["ict"]["villages"]
    assert chain["dt_done"]["villages"] - chain["cra_approved"]["villages"] == left["cra"]["villages"]


def test_several_reasons_open_together_as_others_does(client, actors):
    rows = _status(client, actors["pm"])["columns"]["dt"]["rows"][:3]
    names = [r["reason"] for r in rows]
    panel = _panel(client, actors["pm"], ["col:dt", *(f"reason:{n}" for n in names)])
    assert panel["sites"] == sum(r["sites"] for r in rows)
    assert {r["key"] for r in _sections(panel)["reason"]} == set(names)
    assert [f["label"] for f in panel["filters"]] == ["Drive test not done", *names]


@pytest.mark.parametrize("stage", ["ict", "cra"])
def test_what_needs_only_this_approval_is_counted_and_opens(client, actors, stage):
    """UEP-124: the other authority has approved the village already."""
    status = _status(client, actors["pm"])
    done = _chain(status)["cra_approved" if stage == "ict" else "ict_approved"]["villages"]
    only = status["columns"][stage]["only"]
    assert only == done - _chain(status)["both_approved"]["villages"]
    assert _panel(client, actors["pm"], [f"col:{stage}", "only:1"])["villages"] == only


@pytest.mark.parametrize("stage", ["on_air", "dt_done"])
def test_a_step_with_a_day_has_its_persian_years_newest_first(client, actors, stage):
    rows = _sections(_panel(client, actors["pm"], [f"col:{stage}"])).get("year", [])
    years = [r["key"] for r in rows if r["key"] != "none"]
    assert years == sorted(years, reverse=True) and all(1390 < int(y) < 1420 for y in years)
    assert "none" not in [r["key"] for r in rows[:-1]]


def test_the_holders_of_one_waiting_time_are_its_part_of_the_column(client, actors):
    columns = _status(client, actors["pm"])["columns"]
    for band in columns["ict"]["ages"]:
        totals = _holders(client, actors["pm"], group_by="province", age=band["key"])["totals"]
        for key in ("dt", "ict", "cra"):
            assert totals[key] == next(a["count"] for a in columns[key]["ages"] if a["key"] == band["key"])
    _holders(client, actors["pm"], status=422, group_by="province", age="old")


def test_a_panel_refuses_what_it_does_not_know(client, actors):
    for f in ([], ["nonsense"], ["col:nope"], ["reason:Pending"], ["col:dt", "col:ict"],
              ["col:dt", "age:old"], ["col:dt", "only:1"], ["col:ict", "only:2"], ["col:ict", "year:1405"],
              ["col:on_air", "year:soon"], ["col:dt", *(f"reason:{n}" for n in range(80))]):
        _panel(client, actors["pm"], f, status=422)


def test_a_row_carries_its_state_and_its_waits(client, actors):
    for key, column in _status(client, actors["pm"])["columns"].items():
        unit = COLUMNS[key]
        for row in column["rows"]:
            assert sum(row["ages"].values()) == row[unit], (key, row["reason"])
        for band in column["ages"]:
            assert sum(r["ages"][band["key"]] for r in column["rows"]) == band["count"]
    dt = _rows(_status(client, actors["pm"]), "dt")
    assert (dt["Not started"]["state"], dt[NEW_CATEGORY]["state"], dt["With contractor"]["state"]) == ("ns", "pr", "og")


@pytest.mark.parametrize("group_by", GROUPINGS)
def test_a_holders_states_add_up(client, actors, group_by):
    body = _holders(client, actors["pm"], group_by=group_by)
    for row in (*body["rows"], body["totals"]):
        for key in COLUMNS:
            assert set(row["states"][key]) == {"og", "pr", "ns"}
            assert sum(row["states"][key].values()) == row[key]
    for key in COLUMNS:
        rows = _status(client, actors["pm"])["columns"][key]["rows"]
        for state, n in body["totals"]["states"][key].items():
            assert sum(r[COLUMNS[key]] for r in rows if r["state"] == state) == n


# ----- UEP-76: Against national -------------------------------------------------

MEASURES = {"onair": "on_air", "dt": "dt_done", "ict": "ict_approved", "cra": "cra_approved", "full": "both_approved"}


def _national(client, headers, status=200, **params):
    response = client.get("/api/v1/kpi/status/national", headers=headers, params=params)
    assert response.status_code == status, response.text
    return response.json() if status == 200 else response


@pytest.mark.parametrize("group_by", GROUPINGS)
def test_against_national_is_the_totals(client, actors, group_by):
    body = _national(client, actors["pm"], group_by=group_by)
    chain = _chain(_status(client, actors["pm"]))
    for measure, step in MEASURES.items():
        country = body["national"][measure]
        assert country["pct"] == chain[step]["tile_pct"], measure
        assert country["count"] == chain[step][country["unit"]]
        assert sum(r["measures"][measure]["count"] for r in body["rows"]) == country["count"]
        assert sum(r["measures"][measure]["of"] for r in body["rows"]) == country["of"]


def test_a_member_against_national_is_its_own_scopes_totals(client, actors):
    whole = _national(client, actors["pm"], group_by="contractor")
    alpha = next(r for r in whole["rows"] if r["key"] == ALPHA)
    chain = _chain(_status(client, actors["pm"], scope=f"contractor:{ALPHA}"))
    assert {m: alpha["measures"][m]["pct"] for m in MEASURES} == {m: chain[s]["tile_pct"] for m, s in MEASURES.items()}
    scoped = _national(client, actors["pm"], group_by="province", scope=f"contractor:{ALPHA}")
    assert scoped["national"] == whole["national"]


def test_a_contractor_gets_no_national_figure(client, actors):
    body = _national(client, actors["alpha"])
    assert body["national"] is None
    assert all(set(r["measures"]) == {"dt", "ict", "cra", "full"} for r in body["rows"])
    assert sum(r["measures"]["dt"]["of"] for r in body["rows"]) == 5  # their sites, not the on-air ones
    _national(client, actors["alpha"], status=403, group_by="contractor")
    _national(client, actors["coordinator"], status=403, group_by="rm")
    _national(client, actors["pm"], status=422, group_by="nobody")


def test_home_still_reads_the_old_basis(client, actors):
    area = client.get("/api/v1/kpi/area", headers=actors["pm"]).json()
    assert area["totals"]["dt"]["rate"] == pytest.approx(6 * 100 / 32, abs=0.1)


# ----- UEP-76: one row per village ------------------------------------------------

VILLAGE_HEADER = ("Village ID", "Village name", "Site ID", "Province", "CRA region", "Contractor", "Coordinator",
                  "Regional manager", "On air", "Drive test status", "Drive test reason", "ICT status", "ICT reason",
                  "CRA status", "CRA reason", "Drive test days waiting", "ICT days waiting", "CRA days waiting")


@pytest.mark.parametrize("stage", [*COLUMNS, *STEPS])
def test_panel_list_and_file_hold_the_same_villages_once(client, actors, stage):
    f = [f"col:{stage}"]
    panel = _panel(client, actors["pm"], f)
    listed = client.get("/api/v1/kpi/status/panel/villages", headers=actors["pm"], params={"f": f}).json()
    rows = _file_rows(client, actors["pm"], f)
    ids = [r["Village ID"] for r in rows]
    assert len(ids) == len(set(ids)) == panel["villages"] == listed["total"]
    assert ids == [i["village_id"] for i in listed["rows"]]
    second = client.get("/api/v1/kpi/status/panel/villages", headers=actors["pm"],
                        params={"f": f, "limit": 2, "offset": 1}).json()
    assert [i["village_id"] for i in second["rows"]] == ids[1:3] and second["total"] == len(ids)


def test_the_top_bar_file_is_every_village_of_the_scope(client, actors):
    for params in ({}, {"scope": f"contractor:{ALPHA}"}):
        rows = _file_rows(client, actors["pm"], **params)
        assert len(rows) == _chain(_status(client, actors["pm"], **params))["assigned"]["villages"]
        assert tuple(rows[0]) == VILLAGE_HEADER
    by_id = {r["Village ID"]: r for r in _file_rows(client, actors["pm"])}
    off, new, tested = by_id["S-off-v0"], by_id["S-new-v0"], by_id["S-done-v2"]
    assert (off["On air"], off["Drive test status"]) == ("No", "Not on air")
    assert (new["Drive test status"], new["Drive test reason"]) == ("Not started", "Not started")
    assert new["ICT status"] == "Drive test not done" and new["ICT days waiting"] is None
    assert (tested["Drive test status"], tested["ICT status"], tested["ICT reason"]) == ("Done", "Rejected", NEW_REJECTION)
    assert (tested["CRA status"], tested["CRA days waiting"]) == ("Waiting", 7)  # returned 3 Mehr
    assert by_id["S-both-v0"]["ICT status"] == by_id["S-both-v0"]["CRA status"] == "Approved"


def test_a_village_without_an_id_keeps_its_row(client, actors):
    _set("Village", {"village": "S-new-v0"}, village_name=None)
    _set("Village", {"village": "S-new-v1"}, village_name="=HYPERLINK(1)")
    try:
        rows = {r["Village ID"]: r for r in _file_rows(client, actors["pm"], ["col:dt"])}
        assert rows["S-new-v0"]["Village name"] is None
        assert rows["S-new-v1"]["Village name"] == "'=HYPERLINK(1)"
    finally:
        for code in ("S-new-v0", "S-new-v1"):
            _set("Village", {"village": code}, village_name="روستا")
    _set("Village", {"village": "S-new-v0"}, village_code=None)
    try:
        rows = _file_rows(client, actors["pm"])
        assert len(rows) == 32 and [r["Site ID"] for r in rows if r["Village ID"] is None] == ["S-new"]
    finally:
        _restore_code("S-new", "S-new-v0")


def test_a_contractors_files_hold_only_their_own(client, actors):
    own = _file_rows(client, actors["alpha"])
    assert len(own) == 12
    assert not {"Coordinator", "Regional manager"} & set(own[0])
    assert {r["Contractor"] for r in own} == {ALPHA}
    assert {r["Drive test status"] for r in own} == {"Waiting for your drive test", "Handed in", "Done"}
    assert {r["Drive test reason"] for r in own} == {None}
    labels = {r["label"] for r in _status(client, actors["alpha"])["columns"]["dt"]["rows"]}
    assert labels == {"Tehran", "Mazandaran", "Handed in"}
    panel = _panel(client, actors["alpha"], ["col:dt"])
    assert set(_sections(panel)) <= {"age", "province"}
    _panel(client, actors["alpha"], ["col:on_air"], status=403)
    _panel(client, actors["alpha"], ["col:dt", f"contractor:{BETA}"], status=403)
    _file(client, actors["alpha"], ["col:dt"], status=403, scope=f"contractor:{BETA}")
    _holders(client, actors["alpha"], status=403, group_by="province", expand=TEHRAN)
    assert all(r["meta"] is None for r in _holders(client, actors["alpha"])["rows"])


def test_a_file_needs_the_exports_permission(client, actors, monkeypatch):
    from app.core import access

    monkeypatch.setattr(access, "has", lambda _user, feature, *_: feature != access.Feature.EXPORTS)
    assert _status(client, actors["viewer"])
    _file(client, actors["viewer"], status=403)
    _file(client, actors["viewer"], ["col:dt"], status=403)


def test_columns_carry_four_age_bands_that_add_up(client, actors):
    for key, col in _status(client, actors["pm"])["columns"].items():
        bands = col["ages"]
        assert [b["key"] for b in bands][:4] == ["lt_1m", "m1_3", "m3_6", "gt_6m"]
        # Drive test waits are per work item (UEP-56), ICT and CRA per village.
        assert sum(b["count"] for b in bands) == col["pending"]["sites" if key == "dt" else "villages"]


def test_age_bands_rule():
    from app.services.performance import waiting

    assert [waiting.band_of(d) for d in (0, 29, 30, 89, 90, 179, 180, None)] == [
        "lt_1m", "lt_1m", "m1_3", "m1_3", "m3_6", "m3_6", "gt_6m", "no_date"]
    assert [b["key"] for b in waiting.bands([1, 2])] == ["lt_1m", "m1_3", "m3_6", "gt_6m"]
    assert waiting.bands([None])[-1] == {"key": "no_date", "label": "No start date", "count": 1}
    assert waiting.oldest([None, 3, 40]) == 40 and waiting.oldest([None]) is None


# ----- Rollout today (UEP-55) -------------------------------------------------


def _rollout(client, headers, status=200):
    response = client.get("/api/v1/kpi/rollout", headers=headers)
    assert response.status_code == status, response.text
    return response.json()


def test_rollout_funnel_equals_status(client, actors):
    chain = _chain(_status(client, actors["pm"]))
    funnel = _rollout(client, actors["viewer"])["funnel"]
    steps = {s["key"]: s for s in funnel["steps"]}
    assert list(steps) == list(chain)
    # The bottleneck is the lowest pass rate, the later step on a tie.
    rated = [(s["pct"], i) for i, s in enumerate(funnel["steps"]) if s["pct"] is not None]
    assert funnel["bottleneck"] == funnel["steps"][min(rated, key=lambda r: (r[0], -r[1]))[1]]["key"]
    for key, step in steps.items():
        assert (step["villages"], step["sites"]) == (chain[key]["villages"], chain[key]["sites"]), key
        assert step["pct"] == chain[key]["pct"], key


def test_rollout_this_month_is_months_same_day_comparison(client, actors):
    page = _rollout(client, actors["pm"])
    month = client.get("/api/v1/kpi/month", headers=actors["pm"], params={"month": "1405-07"}).json()
    rows = {r["key"]: r for s in month["sections"] for r in s["rows"]}
    assert page["month"] == {"label": "Mehr 1405", "day": 10, "days": 30}
    for tile in page["strip"]:
        row = rows[tile["key"]]
        want = row["villages"] if row["villages"] else row
        assert (tile["now"], tile["ref"]) == (want["now"], want["ref"]), tile["key"]
        assert len(tile["series"]) == 6


def test_rollout_hides_a_change_with_nothing_to_compare(client, actors):
    tiles = {t["key"]: t for t in _rollout(client, actors["pm"])["strip"]}
    # Approvals are recorded from Mehr 1405: Shahrivar, the reference month, is not.
    assert tiles["ict_approved"]["ref"] is None and tiles["ict_approved"]["delta"] is None
    assert tiles["cra_approved"]["delta"] is None


def test_rollout_change_is_a_percent_and_never_zero_over_zero():
    from app.services import rollout

    assert rollout._change(15, 10) == 50 and rollout._change(5, 10) == -50
    assert rollout._change(5, 0) is None and rollout._change(5, None) is None and rollout._change(None, 3) is None


def test_rollout_provinces_rank_by_number_and_rate_with_ties_by_name():
    from types import SimpleNamespace as NS

    from app.services import rollout

    def villages(province, fully, total):
        return [NS(site=NS(province_fa=province), fully=i < fully) for i in range(total)]

    # Tehran 3 of 6, Mazandaran 3 of 3, Gilan 3 of 3 (tied with it), Qom 0 of 2, Fars 1 of 10.
    rows = (villages("تهران", 3, 6) + villages("مازندران", 3, 3) + villages("گیلان", 3, 3)
            + villages("قم", 0, 2) + villages("فارس", 1, 10) + villages(None, 0, 4))
    out = rollout._provinces(rows)
    assert [p["value"] for p in out["number"]["top"]] == [3, 3, 3] and out["number"]["max"] == 3
    assert [p["value"] for p in out["number"]["bottom"]] == [3, 1, 0]
    assert [p["value"] for p in out["rate"]["top"]] == [100.0, 100.0, 50.0]
    assert [p["rank"] for p in out["rate"]["bottom"]] == [3, 4, 5]
    names = [p["name"] for p in out["rate"]["top"][:2]]
    assert names == sorted(names)  # the 100% tie


def test_rollout_approvals_by_province_and_by_cra_region_count_tested_villages(client, actors):
    provinces = _rollout(client, actors["viewer"])["provinces"]
    # S-done (4 villages) and S-both (2), both in Tehran; nothing else is tested.
    tested = {"dt_done": 6, "ict": 4, "cra": 3}
    assert [{k: p[k] for k in tested} for p in provinces["all"]] == [tested]
    assert provinces["all"][0]["key"] == TEHRAN
    mapping = client.get("/api/v1/kpi/mapping", headers=actors["pm"]).json()
    region = next(row["cra_region"] for row in mapping["rows"] if row["province_fa"] == TEHRAN)
    assert provinces["regions"] == [{"key": region, "name": region, **tested}]


def test_rollout_region_adds_up_its_provinces_and_skips_what_it_cannot_place():
    from types import SimpleNamespace as NS

    from app.services import rollout

    def village(province, ict, cra, dt_done=True):
        return NS(site=NS(province_fa=province, dt_done=dt_done), ict=ict, cra=cra)

    rows = [
        village("گیلان", True, True), village("مازندران", True, False), village("قم", False, True),
        village("گیلان", True, True, dt_done=False), village(None, True, True),
    ]
    out = rollout._approvals(rows, {"گیلان": "North", "مازندران": "North"})
    assert out["regions"] == [{"key": "North", "name": "North", "dt_done": 2, "ict": 2, "cra": 1}]
    assert [(p["key"], p["dt_done"]) for p in out["all"]] and sum(p["dt_done"] for p in out["all"]) == 3


def test_rollout_tile_has_its_sites_and_the_plan_due_by_today(client, actors):
    from app.models.acceptance_plan import AcceptanceMonthlyTarget
    from app.models.reference import User
    from app.services import acceptance_plan

    before = {t["key"]: t for t in _rollout(client, actors["viewer"])["strip"]}
    assert all(t["plan"] is None for t in before.values())  # no plan is never a plan of 0
    month = client.get("/api/v1/kpi/month", headers=actors["pm"], params={"month": "1405-07"}).json()
    tested = next(r for s in month["sections"] for r in s["rows"] if r["key"] == "dt_done")
    assert before["dt_done"]["sites"] == tested["now"]

    db = SessionLocal()
    try:
        pm = db.query(User).filter(User.username == "test_pm").one()
        for stream, count in (("DT", 70), ("ICT", 100)):
            acceptance_plan.set_target(db, year=1405, month=7, target_count=count, user=pm, stream=stream)
        db.commit()
        tiles = {t["key"]: t for t in _rollout(client, actors["viewer"])["strip"]}
        # Day 10 of 30.
        assert tiles["dt_done"]["plan"] == {"month": 70, "due": 23, "unit": "sites"}
        assert tiles["ict_approved"]["plan"] == {"month": 100, "due": 33, "unit": "villages"}
        assert tiles["cra_approved"]["plan"] is None and tiles["on_air"]["plan"] is None
    finally:
        db.query(AcceptanceMonthlyTarget).delete()
        db.commit()
        db.close()


def test_rollout_hides_the_plan_from_a_reader_without_internal_pip(monkeypatch):
    from app.services import rollout

    monkeypatch.setattr(rollout, "allows", lambda user, area: False)
    assert rollout._with_plans(None, None, [{"key": "dt_done"}]) == [{"key": "dt_done", "plan": None}]


def test_rollout_counts_the_sites_of_an_approval_once():
    from types import SimpleNamespace as NS

    from app.services import rollout
    from app.services.performance.periods import ShamsiMonth, window_of

    window = window_of(ShamsiMonth.of(TODAY), TODAY)
    village = lambda site, day: NS(site=NS(id=site), ict_day=day)  # noqa: E731
    facts = NS(villages=[village(1, TODAY), village(1, TODAY), village(2, TODAY), village(3, None),
                         village(4, TODAY - timedelta(days=60))])
    assert rollout._flow_sites(facts, "ict_approved", window) == 2


def test_rollout_is_for_pm_and_viewer_only(client, actors):
    _rollout(client, actors["pm"])
    _rollout(client, actors["viewer"])
    _rollout(client, actors["coordinator"], status=403)
    _rollout(client, actors["alpha"], status=403)


def test_rollout_subscription_toggles_for_the_caller_only(client, actors):
    put = lambda who, on: client.put(  # noqa: E731
        "/api/v1/kpi/rollout/subscription", headers=actors[who], json={"subscribed": on})
    assert put("viewer", True).json() == {"subscribed": True}
    assert _rollout(client, actors["viewer"])["subscribed"] is True
    assert _rollout(client, actors["pm"])["subscribed"] is False
    assert put("viewer", True).status_code == 200  # twice is still one row
    read = lambda who: client.get("/api/v1/kpi/rollout/subscription", headers=actors[who])  # noqa: E731
    assert read("viewer").json() == {"subscribed": True} and read("pm").json() == {"subscribed": False}
    assert read("coordinator").status_code == 403
    assert put("viewer", False).json() == {"subscribed": False}
    assert _rollout(client, actors["viewer"])["subscribed"] is False
    assert put("coordinator", True).status_code == 403


def test_rollout_email_goes_out_once_on_monday_from_eight(client, actors):
    from app.models.reference import User
    from app.models.rollout import RolloutSubscription
    from app.services import rollout

    class Outbox:
        def __init__(self):
            self.sent = []

        def send(self, message):
            self.sent.append(message)

    monday = datetime(2026, 10, 5, 4, 30, tzinfo=timezone.utc)  # 08:00 in Tehran
    db = SessionLocal()
    try:
        viewer = db.query(User).filter(User.username == "test_viewer").one()
        viewer.email = "viewer@example.test"
        db.add(RolloutSubscription(user_id=viewer.id))
        db.commit()
        box = Outbox()
        assert rollout.send_due(db, monday - timedelta(minutes=1), box) == 0   # 07:59
        assert rollout.send_due(db, monday + timedelta(days=1), box) == 0      # Tuesday
        assert rollout.send_due(db, monday, box) == 1
        assert rollout.send_due(db, monday + timedelta(hours=5), box) == 0     # same week
        assert [m.to for m in box.sent] == ["viewer@example.test"]
        assert box.sent[0].subject == "Rollout today, Mehr 1405" and "Accepted by province" in box.sent[0].text
        assert rollout.send_due(db, monday + timedelta(days=7), box) == 1      # next Monday
        db.query(RolloutSubscription).delete()
        db.commit()
    finally:
        db.close()


# ----- UEP-64: CPM categories ---------------------------------------------------


def _set(model, filters: dict, **values):
    from app.models import workitem as W

    db = SessionLocal()
    try:
        query = db.query(getattr(W, model))
        if model == "WorkItem":
            query = query.join(W.Site).filter(W.Site.site_code == filters["site"])
        else:
            query = query.filter(W.Village.village_code == filters["village"])
        for row in query:
            for key, value in values.items():
                setattr(row, key, value)
        db.commit()
    finally:
        db.close()


def _restore_code(site: str, code: str) -> None:
    from app.models import workitem as W

    db = SessionLocal()
    try:
        village = (db.query(W.Village).join(W.WorkItem).join(W.Site)
                   .filter(W.Site.site_code == site, W.Village.village_code.is_(None)).one())
        village.village_code = code
        db.commit()
    finally:
        db.close()


def test_a_cpm_problem_category_is_the_dashboards_category(client, actors):
    before = _status(client, actors["pm"])["columns"]["dt"]
    _set("WorkItem", {"site": "S-prob"}, dt_problem_category="CPG Project")
    try:
        dt = _status(client, actors["pm"])["columns"]["dt"]
        rows = _rows({"columns": {"dt": dt}}, "dt")
        assert rows["CPG Project"]["group"] == "Problematic"
        assert rows["CPG Project"]["note"] == "from CPM"
        assert "Problematic (from CPM, no category)" not in rows
        assert dt["pending"] == before["pending"] and dt["groups"] == before["groups"]
    finally:
        _set("WorkItem", {"site": "S-prob"}, dt_problem_category=None)


def test_cpm_acceptance_status_names_the_reason_and_wins_over_uep(client, actors):
    before = _status(client, actors["pm"])["columns"]
    _set("Village", {"village": "S-done-v3"}, cpm_ict_status="Pending", cpm_cra_status="Remain")
    _set("Village", {"village": "S-done-v2"}, cpm_ict_status="Reject", cpm_cra_status="reject")
    try:
        columns = _status(client, actors["pm"])["columns"]
        ict, cra = (_rows({"columns": columns}, k) for k in ("ict", "cra"))
        # a4: CRA had no reason of its own, so CPM's names it.
        assert cra["Remain"]["villages"] == 1 and cra["Remain"]["group"] == "Waiting"
        assert cra["Remain"]["note"] == "from CPM"
        # UEP-70: the CPM cell is the reason wherever it has one; UEP's own
        # reason only fills the blanks.
        assert ict["Pending"]["villages"] == 1
        assert ict["Reject"]["villages"] == 1
        assert cra["Reject"]["villages"] == 1
        for key in ("ict", "cra"):
            assert columns[key]["pending"] == before[key]["pending"]
    finally:
        for code in ("S-done-v2", "S-done-v3"):
            _set("Village", {"village": code}, cpm_ict_status=None, cpm_cra_status=None)


def test_a_cpm_reject_reason_is_shown_without_the_word_reject(client, actors):
    _set("Village", {"village": "S-done-v3"}, cpm_cra_status="Reject - Coverage")
    try:
        row = _rows(_status(client, actors["pm"]), "cra")["Reject · Coverage"]
        assert (row["label"], row["state"]) == ("Coverage", "pr")
        panel = _panel(client, actors["pm"], ["col:cra", "reason:Coverage"])
        assert panel["villages"] == row["villages"] == 1
        [village] = _file_rows(client, actors["pm"], ["col:cra", "reason:Coverage"])
        assert (village["CRA status"], village["CRA reason"]) == ("Rejected", "Coverage")
    finally:
        _set("Village", {"village": "S-done-v3"}, cpm_cra_status=None)


def test_a_cpm_reject_is_rejected(client, actors):
    _set("Village", {"village": "S-done-v3"}, cpm_cra_status="reject")
    try:
        cra = _rows(_status(client, actors["pm"]), "cra")
        assert cra["Reject"]["group"] == "Rejected" and cra["Reject"]["tone"] == "bad"
    finally:
        _set("Village", {"village": "S-done-v3"}, cpm_cra_status=None)
