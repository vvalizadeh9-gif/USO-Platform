"""Explorer's site record (GET /explorer/sites/{id}) and its journey rules.

Run with:  cd backend && pytest tests/test_explorer.py -q
"""
import os
import sys
from datetime import date, datetime, timezone
from itertools import pairwise

import pytest

os.environ["DATABASE_URL"] = "sqlite:////tmp/uep_explorer_pytest.db"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON, event  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402

from app.core import jalali  # noqa: E402
from app.services import explorer_journey as J  # noqa: E402
from tests.conftest import create_schema, sample_cpm_path  # noqa: E402

URL = "/api/v1/explorer/sites/{}"
TODAY = date(2026, 10, 14)
ON_AIR = "راه_اندازی_دائم"
HADAF = "هدف"


def _at(d: date, hour: int = 8) -> datetime:
    return datetime(d.year, d.month, d.day, hour, tzinfo=timezone.utc)


# --------------------------------------------------------------------------
# The world
# --------------------------------------------------------------------------
@pytest.fixture(scope="module")
def world():
    if os.path.exists("/tmp/uep_explorer_pytest.db"):
        os.remove("/tmp/uep_explorer_pytest.db")
    create_schema()
    from app.core.bootstrap import init_db

    init_db()
    from app.core import user_status
    from app.core.database import SessionLocal
    from app.core.deps import CONTRACTOR, COORDINATOR
    from app.core.security import create_access_token
    from app.main import app
    from app.models.acceptance import Acceptance
    from app.models.acceptance_workflow import (
        AcceptanceAuthorityRequest,
        AcceptanceSubmission,
    )
    from app.models.health_check import HcAssignment, HcTask
    from app.models.reference import Contractor, Province, Role, User
    from app.models.workitem import Assignment, Site, Village, WorkItem

    db = SessionLocal()
    home, away = db.query(Province).order_by(Province.id).limit(2).all()
    roles = {r.name: r for r in db.query(Role).all()}
    dt_co = Contractor(name="Drive Co", type="drive_test")
    builder = Contractor(name="Builder Co", type="site")
    other_co = Contractor(name="Other Co", type="drive_test")
    db.add_all([dt_co, builder, other_co])
    db.flush()

    def work_item(code, province, **kw):
        site = Site(site_code=code, province_id=province.id)
        db.add(site)
        db.flush()
        wi = WorkItem(site_id=site.id, site_type="Greenfield", **kw)
        db.add(wi)
        db.flush()
        return wi

    def village(wi, code, *, ict="NotFiled", cra="NotFiled", flag=HADAF, deleted=False):
        v = Village(
            work_item_id=wi.id, village_code=code, village_name=f"Village {code}",
            target_classification=flag, ict_status=ict, cra_status=cra,
            deleted_at=_at(TODAY) if deleted else None,
        )
        db.add(v)
        db.flush()
        return v

    def accept(v, tech, *, ict=("Pending", None), cra=("Pending", None)):
        db.add(Acceptance(
            village_id=v.id, technology=tech,
            ict_status=ict[0], ict_date=ict[1], cra_status=cra[0], cra_date=cra[1],
        ))

    def submission(v, authority, round_no, status, submitted, reviewed=None):
        db.add(AcceptanceSubmission(
            village_id=v.id, authority=authority, round_no=round_no,
            letter_number=f"L-{v.id}-{authority}-{round_no}", letter_date=submitted,
            source="Contractor", review_status=status,
            submitted_at=_at(submitted), reviewed_at=_at(reviewed) if reviewed else None,
        ))

    # --- W4318: the full journey, acceptance in progress ----------------
    main = work_item(
        "W4318", home, last_stage=ON_AIR, launch_date_gregorian=date(2026, 9, 2),
        requested_technology="3G4G", dt_status="Done", dt_date_gregorian=date(2026, 9, 30),
        dt_sc_contractor_id=dt_co.id, site_contractor_id=builder.id,
        current_stage="DT Done",
    )
    hca = HcAssignment(code="HC-EXP-1", contractor_id=dt_co.id, assigned_at=_at(date(2026, 9, 5)))
    db.add(hca)
    db.flush()
    db.add(HcTask(hc_assignment_id=hca.id, work_item_id=main.id, overall_result="Ready",
                  completed_at=_at(date(2026, 9, 9))))
    db.add(Assignment(work_item_id=main.id, assignment_type="official", contractor_id=dt_co.id,
                      assigned_at=_at(date(2026, 9, 16)), is_active=False))

    v1 = village(main, "V10001", ict="Approved", cra="Approved")
    for tech, i, c in (("3G", 3, 5), ("4G", 4, 6)):
        accept(v1, tech, ict=("Approved", date(2026, 10, i)), cra=("Approved", date(2026, 10, c)))
    db.add(AcceptanceAuthorityRequest(village_id=v1.id, authority="ICT",
                                      sent_at=_at(date(2026, 9, 30))))

    v2 = village(main, "V10002", ict="Rejected", cra="Pending")
    accept(v2, "3G", ict=("Rejected", date(2026, 10, 2)))
    submission(v2, "ICT", 1, "Validated", date(2026, 10, 1), date(2026, 10, 2))
    submission(v2, "CRA", 1, "Pending", date(2026, 10, 7))

    v3 = village(main, "V10003", ict="Pending", cra="NotFiled")
    submission(v3, "ICT", 1, "Validated", date(2026, 10, 1), date(2026, 10, 3))
    submission(v3, "ICT", 2, "Pending", date(2026, 10, 10))

    village(main, "V10004", flag="اقماری")          # not هدف
    village(main, "V10005", deleted=True)           # removed

    # --- W0001: CPM data with no dates at all --------------------------
    undated = work_item("W0001", home, last_stage=ON_AIR, dt_status="Done",
                        current_stage="New")

    # --- W0002: fully approved ----------------------------------------
    done = work_item("W0002", home, last_stage=ON_AIR, launch_date_gregorian=date(2026, 8, 1),
                     requested_technology="4G", dt_status="Done",
                     dt_date_gregorian=date(2026, 8, 20), current_stage="DT Done")
    vd = village(done, "V20001", ict="Approved", cra="Approved")
    accept(vd, "4G", ict=("Approved", date(2026, 9, 1)), cra=("Approved", date(2026, 9, 12)))

    # --- Elsewhere: another province, another contractor ---------------
    hidden = work_item("W9999", away, dt_sc_contractor_id=other_co.id)

    # --- Query-count pair: 1 village vs 20 villages ---------------------
    def busy_site(code, n):
        wi = work_item(code, home, last_stage=ON_AIR, requested_technology="3G4G",
                       dt_status="Done", dt_date_gregorian=date(2026, 9, 1))
        for i in range(n):
            v = village(wi, f"{code}-{i:02d}", ict="Pending", cra="Approved")
            accept(v, "3G", cra=("Approved", date(2026, 9, 20)))
            accept(v, "4G", cra=("Approved", date(2026, 9, 21)))
            submission(v, "ICT", 1, "Pending", date(2026, 10, 1))
            db.add(AcceptanceAuthorityRequest(village_id=v.id, authority="CRA",
                                              sent_at=_at(date(2026, 9, 10))))
        return wi

    one, twenty = busy_site("WQ001", 1), busy_site("WQ020", 20)

    # --- W5000: an Add Tech site; its village name is typed with Arabic letters
    add_tech = work_item("W5000", home, requested_technology="2G")
    add_tech.site_type = "Add Tech"
    v = village(add_tech, "V50001")
    v.village_name = "علي آباد"   # "Ali Abad", Arabic ي

    def user(username, role, **kw):
        u = User(username=username, password_hash="x", first_name=username, family_name="T",
                 role_id=roles[role].id, status=user_status.ACTIVE, **kw)
        db.add(u)
        db.flush()
        return u

    coord = user("x_coord", COORDINATOR, sees_all_provinces=False)
    coord.provinces = [home]
    sc = user("x_sc", CONTRACTOR, sees_all_provinces=False, contractor_id=dt_co.id)
    everyone = user("x_all", COORDINATOR, sees_all_provinces=True)
    db.commit()

    def headers(u):
        return {"Authorization": f"Bearer {create_access_token(u.id, {'ver': u.token_version})}"}

    out = {
        "client": TestClient(app),
        "coord": headers(coord), "sc": headers(sc), "all": headers(everyone),
        "coord_id": coord.id, "sc_id": sc.id, "all_id": everyone.id,
        "home": home.id, "away": away.id, "home_name": home.name,
        "dt_co": dt_co.id, "add_tech": add_tech.id,
        "main": main.id, "undated": undated.id, "done": done.id, "hidden": hidden.id,
        "one": one.id, "twenty": twenty.id,
    }
    db.close()
    return out


def _record(world, key, who="coord"):
    """The service's answer on the fixed TODAY, read as the given user."""
    from app.core.database import SessionLocal
    from app.models.reference import User
    from app.services.explorer import site_record

    db = SessionLocal()
    try:
        user = db.get(User, world[f"{who}_id"])
        return site_record(db, user, world[key], today=TODAY)
    finally:
        db.close()


def _villages(record):
    return {v["code"]: v for v in record["villages"]}


# --------------------------------------------------------------------------
# The endpoint
# --------------------------------------------------------------------------
def test_response_shape(world):
    response = world["client"].get(URL.format(world["main"]), headers=world["coord"])
    assert response.status_code == 200, response.text
    body = response.json()

    assert set(body) == {
        "id", "site_code", "status", "general", "journey", "acceptance_started",
        "villages", "counts", "letters", "village_history", "workflow",
    }
    assert body["site_code"] == "W4318"
    assert set(body["general"]) == {
        "on_air_date", "dt_date", "site_contractor", "dt_contractor",
        "requested_technology", "province", "site_type", "hadaf_villages",
    }
    assert [s["key"] for s in body["journey"]["steps"]] == list(J.STEP_ORDER)
    # UEP-28: Longest step and In current step are gone.
    assert set(body["journey"]["aging"]) == {"total_days", "oldest_pending"}
    assert set(body["journey"]["lanes"]) == {"ict", "cra"}
    assert body["general"]["site_type"] == "Greenfield"
    assert set(body["villages"][0]["ict"]) == {
        "status", "phase", "filed_date", "decided_date", "days", "round", "filed", "refiled",
        "case", "letter_id",
    }
    assert body["general"]["dt_date"] == "2026-09-30"


def test_a_site_outside_the_province_grant_is_403(world):
    # UEP role access: a live site outside the caller's scope is refused (the
    # no-access screen), not reported missing. An unknown id is still a 404.
    response = world["client"].get(URL.format(world["hidden"]), headers=world["coord"])
    assert response.status_code == 403


def test_a_contractor_sees_only_its_own_sites(world):
    client = world["client"]
    assert client.get(URL.format(world["main"]), headers=world["sc"]).status_code == 200
    assert client.get(URL.format(world["hidden"]), headers=world["sc"]).status_code == 403
    assert client.get(URL.format(world["done"]), headers=world["sc"]).status_code == 403


def test_unknown_site_is_404(world):
    assert world["client"].get(URL.format(999999), headers=world["coord"]).status_code == 404


# --------------------------------------------------------------------------
# General information
# --------------------------------------------------------------------------
def test_general_information(world):
    general = _record(world, "main")["general"]
    assert general["on_air_date"] == date(2026, 9, 2)
    assert general["dt_date"] == date(2026, 9, 30)
    assert general["site_contractor"] == "Builder Co"
    assert general["dt_contractor"] == "Drive Co"
    assert general["requested_technology"] == ["3G", "4G"]
    assert general["province"]


def test_hadaf_count_is_the_acceptance_universe_rule(world):
    from app.core.database import SessionLocal
    from app.models.reference import User
    from app.services import acceptance_universe as U

    db = SessionLocal()
    try:
        user = db.get(User, world["coord_id"])
        row = next(w for w in U.load(db, user) if w.id == world["main"])
        universe = [v for v in row.villages if U.in_dt_done_universe(row, v)]
    finally:
        db.close()
    record = _record(world, "main")
    assert record["general"]["hadaf_villages"] == len(universe) == 3
    assert sorted(_villages(record)) == ["V10001", "V10002", "V10003"]


def test_on_air_date_falls_back_to_the_shamsi_cell():
    from app.models.workitem import WorkItem
    from app.services.explorer import on_air_date

    assert on_air_date(WorkItem(launch_date_shamsi="1405/07/14")) == date(2026, 10, 6)
    assert on_air_date(WorkItem(launch_date_shamsi="not a date")) is None
    assert on_air_date(WorkItem()) is None


# --------------------------------------------------------------------------
# Village statuses
# --------------------------------------------------------------------------
def test_approved_carries_decision_date_and_days_from_the_request(world):
    ict = _villages(_record(world, "main"))["V10001"]["ict"]
    assert ict["status"] == "approved"
    assert ict["decided_date"] == date(2026, 10, 4)     # the last tech to clear
    assert ict["filed_date"] == date(2026, 9, 30)
    assert ict["days"] == 4


def test_rejected_and_not_refiled(world):
    ict = _villages(_record(world, "main"))["V10002"]["ict"]
    assert (ict["status"], ict["phase"]) == ("rejected", "rejected")
    assert ict["decided_date"] == date(2026, 10, 2)
    assert ict["refiled"] is False


def test_filed_answer_waits_with_the_coordinator(world):
    cra = _villages(_record(world, "main"))["V10002"]["cra"]
    assert (cra["status"], cra["phase"]) == ("pending", "with_coordinator")
    assert cra["filed_date"] == date(2026, 10, 7)
    assert cra["days"] == 7
    assert cra["refiled"] is False


def test_refiled_round_two_is_pending_and_flagged(world):
    ict = _villages(_record(world, "main"))["V10003"]["ict"]
    assert (ict["status"], ict["round"], ict["refiled"]) == ("pending", 2, True)
    assert ict["filed_date"] == date(2026, 10, 10)
    assert ict["days"] == 4


def test_not_filed_waits_from_the_drive_test(world):
    cra = _villages(_record(world, "main"))["V10003"]["cra"]
    assert (cra["status"], cra["phase"], cra["filed"]) == ("pending", "not_filed", False)
    assert cra["days"] == 14


def test_counts_are_the_sum_of_the_sides(world):
    record = _record(world, "main")
    assert record["counts"] == {
        "ict": {"approved": 1, "pending": 1, "rejected": 1},
        "cra": {"approved": 1, "pending": 2, "rejected": 0},
    }
    for authority in ("ict", "cra"):
        assert sum(record["counts"][authority].values()) == len(record["villages"])


# --------------------------------------------------------------------------
# Journey and aging
# --------------------------------------------------------------------------
def test_steps_in_process_order_with_gaps(world):
    record = _record(world, "main")
    steps = record["journey"]["steps"]
    assert [(s["key"], s["state"], s["date"], s["gap_days"]) for s in steps] == [
        ("on_air", "done", date(2026, 9, 2), None),
        ("health_check", "done", date(2026, 9, 9), 7),
        ("assigned", "done", date(2026, 9, 16), 7),
        ("dt_done", "done", date(2026, 9, 30), 14),
        # UEP-21: not yet sent to ICT HQ, so that is the step in progress.
        ("sent_to_ict", "in_progress", None, 14),
        ("acceptance", "upcoming", None, None),
    ]
    assert record["status"] == {"step": "sent_to_ict", "state": "in_progress", "late_days": 0}


def test_aging(world):
    aging = _record(world, "main")["journey"]["aging"]
    assert aging["total_days"] == 35           # health check 9 Sep -> 14 Oct
    assert aging["oldest_pending"] == {"authority": "CRA", "days": 14, "villages": 2}


def test_no_dates_means_no_numbers(world):
    record = _record(world, "undated")
    steps = record["journey"]["steps"]
    assert [s["state"] for s in steps[:4]] == ["done"] * 4
    assert all(s["date"] is None and s["gap_days"] is None for s in steps)
    assert record["journey"]["aging"] == {"total_days": None, "oldest_pending": None}
    assert record["villages"] == [] and record["general"]["hadaf_villages"] == 0


def test_acceptance_done_dates_the_last_approval(world):
    record = _record(world, "done")
    assert record["status"] == {"step": "acceptance", "state": "done", "late_days": 0}
    last = record["journey"]["steps"][-1]
    assert (last["state"], last["date"], last["gap_days"]) == ("done", date(2026, 9, 12), 23)
    # UEP-28: no health check date, so no total (it no longer starts at on air).
    assert record["journey"]["aging"]["total_days"] is None
    assert record["journey"]["aging"]["oldest_pending"] is None


# --------------------------------------------------------------------------
# Performance
# --------------------------------------------------------------------------
def test_query_count_does_not_grow_with_villages(world):
    from app.core.database import engine

    def statements(key):
        seen = []

        def count(*_args, **_kw):
            seen.append(1)

        event.listen(engine, "before_cursor_execute", count)
        try:
            record = _record(world, key)
        finally:
            event.remove(engine, "before_cursor_execute", count)
        return len(seen), record

    # Warm the per-pod feature-access cache (UEP-25): its one-off load is not
    # part of what the record costs per village.
    _record(world, "one")
    small, one = statements("one")
    large, twenty = statements("twenty")
    assert len(one["villages"]) == 1 and len(twenty["villages"]) == 20
    assert small == large


# --------------------------------------------------------------------------
# Pure rules
# --------------------------------------------------------------------------
def test_a_step_dated_before_the_previous_one_has_no_gap():
    steps = J.build_steps([
        J.StepFact(J.STEP_ON_AIR, True, date(2026, 9, 10)),
        J.StepFact(J.STEP_HEALTH_CHECK, True, date(2026, 9, 1)),
        J.StepFact(J.STEP_ASSIGNED, False, None),
        J.StepFact(J.STEP_DT_DONE, False, None),
        J.StepFact(J.STEP_ACCEPTANCE, False, None),
    ], TODAY)
    assert steps[1]["gap_days"] is None
    assert steps[2]["state"] == "in_progress" and steps[2]["gap_days"] == 43
    assert steps[3]["state"] == "upcoming"


def test_a_later_step_proves_an_earlier_one():
    steps = J.build_steps([
        J.StepFact(J.STEP_ON_AIR, True, None),
        J.StepFact(J.STEP_HEALTH_CHECK, False, None),
        J.StepFact(J.STEP_ASSIGNED, False, None),
        J.StepFact(J.STEP_DT_DONE, True, date(2026, 9, 1)),
        J.StepFact(J.STEP_SENT_TO_ICT, False, None),
        J.StepFact(J.STEP_ACCEPTANCE, False, None),
    ], TODAY)
    assert [s["state"] for s in steps] == ["done"] * 4 + ["in_progress", "upcoming"]


def _side(stored, *, rounds=(), requests=(), approved=None, rejected=None):
    return J.side_status(J.SideFacts(
        stored_status=stored, approved_on=approved, rejected_on=rejected,
        rounds=tuple(rounds), requests=tuple(requests), dt_date=date(2026, 9, 1),
    ), TODAY)


def test_a_request_after_a_rejection_is_refiled_with_the_authority():
    side = _side(
        "Rejected", rejected=date(2026, 10, 1),
        rounds=[J.RoundFact(1, "Validated", date(2026, 9, 25), date(2026, 10, 1))],
        requests=[J.RequestFact(date(2026, 10, 6), None)],
    )
    assert (side["status"], side["phase"], side["round"], side["refiled"]) == (
        "pending", "with_authority", 2, True,
    )
    assert side["days"] == 8


def test_an_answered_request_is_not_open():
    side = _side(
        "NotFiled",
        rounds=[J.RoundFact(1, "Withdrawn", date(2026, 10, 2), None)],
        requests=[J.RequestFact(date(2026, 10, 1), date(2026, 9, 29))],
    )
    assert side["phase"] == "with_authority"   # a withdrawn round answers nothing
    assert side["filed_date"] == date(2026, 9, 29)


def test_returned_is_pending():
    side = _side("Returned", rounds=[J.RoundFact(1, "Returned", date(2026, 10, 1), date(2026, 10, 4))])
    assert (side["status"], side["phase"], side["days"]) == ("pending", "returned", 10)


def test_approved_without_any_request_has_no_day_count():
    side = _side("Approved", approved=date(2026, 9, 20))
    assert side["decided_date"] == date(2026, 9, 20)
    assert side["filed_date"] is None and side["days"] is None


# --------------------------------------------------------------------------
# Site contractor (CPM column 31)
# --------------------------------------------------------------------------
def test_site_contractor_is_filled_from_cpm_column_31(world, tmp_path):
    src = sample_cpm_path()
    if not src:
        pytest.skip("no sample CPM workbook available")
    import openpyxl

    from app.core.database import SessionLocal
    from app.models.reference import User
    from app.models.workitem import Site, WorkItem
    from app.services import cpm_columns as C
    from app.services.cpm_import import CpmImportService

    wb = openpyxl.load_workbook(src)
    ws = wb["CPM"]
    row = 4
    code = ws.cell(row=row, column=C.COL["site_code"] + 1).value
    stype = ws.cell(row=row, column=C.COL["site_type"] + 1).value
    expected = " ".join(str(ws.cell(row=row, column=C.COL["site_contractor"] + 1).value).split())
    path = str(tmp_path / "site_contractor.xlsx")
    wb.save(path)

    db = SessionLocal()
    try:
        admin = db.query(User).filter(User.username == "admin").first()
        CpmImportService(db, user_id=admin.id).import_file(path, "site_contractor.xlsx")
        wi = (
            db.query(WorkItem).join(Site)
            .filter(Site.site_code == str(code), WorkItem.site_type == str(stype))
            .one()
        )
        assert wi.site_contractor is not None
        assert wi.site_contractor.name == expected

        # A later import refreshes it: column 31 is a master field.
        ws.cell(row=row, column=C.COL["site_contractor"] + 1, value="Renamed Builder")
        for r in range(row + 1, ws.max_row + 1):
            if (ws.cell(row=r, column=C.COL["site_code"] + 1).value == code
                    and ws.cell(row=r, column=C.COL["site_type"] + 1).value == stype):
                ws.cell(row=r, column=C.COL["site_contractor"] + 1, value="Renamed Builder")
        wb.save(path)
        CpmImportService(db, user_id=admin.id).import_file(path, "site_contractor_2.xlsx")
        db.refresh(wi)
        assert wi.site_contractor.name == "Renamed Builder"
    finally:
        db.close()


# --------------------------------------------------------------------------
# The list's search (GET /work-items?q=)
# --------------------------------------------------------------------------
def test_list_search_matches_village_id_and_name(world):
    client = world["client"]
    for term in ("V10002", "Village V10003"):
        body = client.get("/api/v1/work-items", params={"q": term}, headers=world["coord"]).json()
        assert [r["site_code"] for r in body] == ["W4318"]
    # A removed village no longer finds its site.
    body = client.get("/api/v1/work-items", params={"q": "V10005"}, headers=world["coord"]).json()
    assert body == []


# --------------------------------------------------------------------------
# The list (GET /explorer/sites), its villages, filters and export
# --------------------------------------------------------------------------
LIST = "/api/v1/explorer/sites"
ALI_ABAD_ARABIC = "علي آباد"
ALI_ABAD_PERSIAN = "علی آباد"


def _list(world, who="coord", **params):
    response = world["client"].get(LIST, params=params, headers=world[who])
    assert response.status_code == 200, response.text
    return response.json()


def _codes(body):
    return [r["site_code"] for r in body["items"]]


def _all_pages(world, who="coord", **params):
    """Every row, walking the cursor two rows at a time."""
    rows, cursor = [], None
    for _ in range(50):
        extra = {"cursor": cursor} if cursor else {}
        body = _list(world, who, limit=2, **params, **extra)
        rows += body["items"]
        cursor = body["next_cursor"]
        if cursor is None:
            return rows, body["total"]
    raise AssertionError("cursor never ended")


def test_list_shape_and_default_order(world):
    body = _list(world)
    assert set(body) == {"items", "total", "next_cursor"}
    assert _codes(body) == ["W0001", "W0002", "W4318", "W5000", "WQ001", "WQ020"]
    assert body["total"] == 6 and body["next_cursor"] is None
    row = next(r for r in body["items"] if r["site_code"] == "W4318")
    assert row.pop("stage_late_days") == row["stage_days"] - 14
    assert row == {
        "id": world["main"], "site_code": "W4318", "province": world["home_name"],
        "type": "Greenfield", "requested_technology": ["3G", "4G"], "hadaf_villages": 3,
        "dt_contractor": {"id": world["dt_co"], "name": "Drive Co"}, "village_match": None,
        # UEP-28: waiting to go to ICT since DT done (30 Sep), over its 14 days.
        "stage": "sent_to_ict",
        "stage_days": (jalali.tehran_today() - date(2026, 9, 30)).days,
        "stage_late": True,
    }


def test_list_scope(world):
    assert "W9999" not in _codes(_list(world))
    assert _codes(_list(world, "sc")) == ["W4318"]
    assert "W9999" in _codes(_list(world, "all"))


def test_list_filters(world):
    assert _codes(_list(world, "all", province=world["away"])) == ["W9999"]
    assert _codes(_list(world, type="Add Tech")) == ["W5000"]
    assert _codes(_list(world, tech="2G")) == ["W5000"]
    assert _codes(_list(world, tech="4G")) == ["W0002", "W4318", "WQ001", "WQ020"]
    assert _codes(_list(world, dt_contractor=world["dt_co"])) == ["W4318"]
    # A filter never widens the scope.
    assert _codes(_list(world, province=world["away"])) == []


@pytest.mark.parametrize("term, match", [
    ("W43", None),
    ("v10002", {"code": "V10002", "name": "Village V10002", "more": 0}),
    ("Village V10003", {"code": "V10003", "name": "Village V10003", "more": 0}),
    (ALI_ABAD_PERSIAN, {"code": "V50001", "name": ALI_ABAD_ARABIC, "more": 0}),
])
def test_list_search(world, term, match):
    body = _list(world, q=term)
    assert len(body["items"]) == 1 and body["total"] == 1
    assert body["items"][0]["village_match"] == match


def test_list_search_by_province_and_skips_non_hadaf_villages(world):
    assert len(_list(world, q=world["home_name"])["items"]) == 6
    assert _list(world, q="V10004")["items"] == []   # not هدف
    assert _list(world, q="V10005")["items"] == []   # removed


@pytest.mark.parametrize(
    "sort", ["site", "province", "type", "tech", "villages", "dt_contractor", "stage"]
)
@pytest.mark.parametrize("direction", ["asc", "desc"])
def test_every_sort_pages_without_gaps_or_duplicates(world, sort, direction):
    whole = _list(world, "all", sort=sort, dir=direction, limit=100)["items"]
    paged, total = _all_pages(world, "all", sort=sort, dir=direction)
    assert [r["id"] for r in paged] == [r["id"] for r in whole]
    # The seeded sample sites are in view too: more pages, mixed empty values.
    assert len({r["id"] for r in paged}) == len(paged) == total == len(whole) > 7


def test_sort_by_villages_breaks_ties_by_site_code(world):
    codes = _codes(_list(world, sort="villages", dir="desc"))
    assert codes == ["WQ020", "W4318", "W0002", "W5000", "WQ001", "W0001"]
    codes = _codes(_list(world, sort="villages"))
    assert codes == ["W0001", "W0002", "W5000", "WQ001", "W4318", "WQ020"]


def test_empty_values_sort_last_either_way(world):
    for direction in ("asc", "desc"):
        codes = _codes(_list(world, sort="dt_contractor", dir=direction))
        assert codes == ["W4318", "W0001", "W0002", "W5000", "WQ001", "WQ020"]


def test_a_foreign_cursor_is_refused(world):
    client = world["client"]
    cursor = _list(world, limit=1)["next_cursor"]
    assert client.get(LIST, params={"cursor": cursor, "sort": "type"},
                      headers=world["coord"]).status_code == 400
    assert client.get(LIST, params={"cursor": "nonsense"},
                      headers=world["coord"]).status_code == 400


def test_list_count_matches_the_record_page(world):
    rows = {r["id"]: r for r in _list(world)["items"]}
    for key in ("main", "undated", "done", "one", "twenty", "add_tech"):
        record = _record(world, key)
        assert rows[world[key]]["hadaf_villages"] == record["general"]["hadaf_villages"]


def test_list_query_count_is_constant(world):
    from app.core.database import engine

    def statements(**params):
        seen = []

        def count(*_args, **_kw):
            seen.append(1)

        event.listen(engine, "before_cursor_execute", count)
        try:
            _list(world, "all", **params)
        finally:
            event.remove(engine, "before_cursor_execute", count)
        return len(seen)

    # Warm the per-pod feature-access cache (UEP-25) first: its one-off load
    # is not part of what a page of the list costs.
    _list(world, "all", limit=1)
    assert statements(limit=1) == statements(limit=100)
    assert statements(limit=1, q="V") == statements(limit=100, q="V")


def test_site_villages(world):
    client = world["client"]
    url = LIST + "/{}/villages"
    body = client.get(url.format(world["main"]), headers=world["coord"]).json()
    assert [v["code"] for v in body] == ["V10001", "V10002", "V10003"]
    assert client.get(url.format(world["hidden"]), headers=world["coord"]).status_code == 403
    assert client.get(url.format(999999), headers=world["coord"]).status_code == 404


def test_filter_options_are_only_what_the_caller_sees(world):
    body = world["client"].get(LIST + "/filters", headers=world["coord"]).json()
    assert body["provinces"] == [{"id": world["home"], "name": world["home_name"]}]
    assert body["types"] == ["Add Tech", "Greenfield"]
    assert body["technologies"] == ["2G", "3G", "4G"]
    assert body["dt_contractors"] == [{"id": world["dt_co"], "name": "Drive Co"}]
    sc = world["client"].get(LIST + "/filters", headers=world["sc"]).json()
    assert sc["types"] == ["Greenfield"]


def test_export_holds_the_listed_rows(world):
    from io import BytesIO

    from openpyxl import load_workbook

    def sheet(**params):
        response = world["client"].get(LIST + "/export", params=params, headers=world["coord"])
        assert response.status_code == 200
        rows = list(load_workbook(BytesIO(response.content)).active.values)
        return rows[0], [r[0] for r in rows[1:]]

    header, codes = sheet(sort="site", dir="desc")
    assert header[0] == "Site ID" and codes == list(reversed(_codes(_list(world))))
    # A selection narrows the file; a hidden id in it changes nothing.
    assert sheet(ids=[world["main"], world["hidden"]])[1] == ["W4318"]


# --------------------------------------------------------------------------
# Journey order (UEP-11a Part C)
# --------------------------------------------------------------------------
def test_total_aging_starts_at_the_health_check():
    # UEP-28: on air without a date does not matter; the health check does.
    steps = J.build_steps([
        J.StepFact(J.STEP_ON_AIR, True, None),
        J.StepFact(J.STEP_HEALTH_CHECK, True, date(2026, 9, 1)),
        J.StepFact(J.STEP_ASSIGNED, False, None),
        J.StepFact(J.STEP_DT_DONE, False, None),
        J.StepFact(J.STEP_ACCEPTANCE, False, None),
    ], TODAY)
    assert J.total_days(steps, TODAY) == 43
    undated = J.build_steps([
        J.StepFact(J.STEP_ON_AIR, True, date(2026, 8, 1)),
        J.StepFact(J.STEP_HEALTH_CHECK, False, None),
    ], TODAY)
    assert J.total_days(undated, TODAY) is None


def test_a_drive_test_dated_before_on_air_has_no_negative_gap():
    steps = J.build_steps([
        J.StepFact(J.STEP_ON_AIR, True, date(2026, 9, 10)),
        J.StepFact(J.STEP_HEALTH_CHECK, True, date(2026, 9, 12)),
        J.StepFact(J.STEP_ASSIGNED, True, date(2026, 9, 13)),
        J.StepFact(J.STEP_DT_DONE, True, date(2026, 9, 1)),
        J.StepFact(J.STEP_SENT_TO_ICT, False, None),
        J.StepFact(J.STEP_ACCEPTANCE, False, None),
    ], TODAY)
    assert [s["key"] for s in steps] == list(J.STEP_ORDER)
    assert [s["gap_days"] for s in steps] == [None, 2, 1, None, 43, None]


# --------------------------------------------------------------------------
# UEP-28: the list's stage, its sync, and the record's new fields
# --------------------------------------------------------------------------
def _all_records_by_id(world):
    from app.core.database import SessionLocal
    from app.models.reference import User
    from app.services.explorer import site_record

    db = SessionLocal()
    try:
        user = db.get(User, world["all_id"])
        rows = _list(world, "all", limit=100)["items"]
        return rows, {r["id"]: site_record(db, user, r["id"], today=TODAY) for r in rows}
    finally:
        db.close()


def test_list_stage_is_the_records_open_step(world):
    rows, records = _all_records_by_id(world)
    assert len(rows) > 7
    for row in rows:
        steps = records[row["id"]]["journey"]["steps"]
        key, since = J.open_step(steps)
        assert row["stage"] == key, row["site_code"]
        expected = J.days_between(since, jalali.tehran_today()) if key != "done" else None
        assert row["stage_days"] == expected, row["site_code"]


def test_the_badge_is_the_open_step(world):
    _rows, records = _all_records_by_id(world)
    for record in records.values():
        key, _since = J.open_step(record["journey"]["steps"])
        status = record["status"]
        assert (status["step"], status["state"]) == (
            ("acceptance", "done") if key == "done" else (key, "in_progress")
        )


def test_stage_for_done_and_undated_sites(world):
    rows = {r["site_code"]: r for r in _list(world)["items"]}
    assert (rows["W0002"]["stage"], rows["W0002"]["stage_days"]) == ("done", None)
    assert rows["W0002"]["stage_late"] is False
    # Every step done but undated: open at Sent to ICT, with no start date.
    assert (rows["W0001"]["stage"], rows["W0001"]["stage_days"]) == ("sent_to_ict", None)
    assert rows["W0001"]["stage_late"] is False


def test_open_step_rules():
    done = J.build_steps([J.StepFact(k, True, date(2026, 9, 1)) for k in J.STEP_ORDER], TODAY)
    assert J.open_step(done) == ("done", None)
    waiting = J.build_steps([
        J.StepFact(J.STEP_ON_AIR, True, date(2026, 9, 1)),
        J.StepFact(J.STEP_HEALTH_CHECK, False, None),
    ], TODAY)
    assert J.open_step(waiting) == ("health_check", date(2026, 9, 1))
    not_on_air = J.build_steps([J.StepFact(J.STEP_ON_AIR, False, None)], TODAY)
    assert J.open_step(not_on_air) == ("on_air", None)


def test_stage_sla_mapping_and_lateness(world):
    from app.core.database import SessionLocal
    from app.services import lifecycle_stage as LS

    db = SessionLocal()
    try:
        limits = LS.stage_limits(db)
    finally:
        db.close()
    # Defaults: 14 + 2 + 1; 14; 14 + 1; submit cycle 14; max(14,14) + 2 + max(30,30).
    assert limits == {
        "on_air": None, "health_check": 17, "assigned": 14, "dt_done": 15,
        "sent_to_ict": 14, "acceptance": 46, "done": None,
    }
    assert LS.is_late(limits, "assigned", 15) is True
    assert LS.is_late(limits, "assigned", 14) is False
    assert LS.is_late(limits, "assigned", None) is False
    assert LS.is_late(limits, "on_air", 400) is False


def test_stage_sort_is_lifecycle_order_then_oldest(world):
    rows = _list(world, "all", sort="stage", limit=100)["items"]
    order = [J.STAGES.index(r["stage"]) for r in rows]
    assert order == sorted(order)
    for a, b in pairwise(rows):
        if a["stage"] == b["stage"] and a["stage_days"] is not None and b["stage_days"] is not None:
            assert a["stage_days"] >= b["stage_days"]
    backwards = [J.STAGES.index(r["stage"]) for r in _list(world, "all", sort="stage", dir="desc", limit=100)["items"]]
    assert backwards == sorted(backwards, reverse=True)


def test_the_stage_follows_every_fact_on_commit(world):
    """The session listener: a new fact moves the cached stage in the same
    commit, with no call from the writer."""
    from app.core.database import SessionLocal
    from app.models.health_check import HcAssignment, HcTask
    from app.models.reference import Contractor
    from app.models.workitem import Site, WorkItem

    db = SessionLocal()
    try:
        site = Site(site_code="WSYNC", province_id=world["home"])
        db.add(site)
        db.flush()
        wi = WorkItem(site_id=site.id, site_type="Greenfield", last_stage=ON_AIR,
                      launch_date_gregorian=date(2026, 9, 1))
        db.add(wi)
        db.commit()
        assert (wi.lifecycle_stage, wi.lifecycle_stage_since) == (1, date(2026, 9, 1))

        hca = HcAssignment(code="HC-SYNC", contractor_id=db.query(Contractor).first().id,
                           assigned_at=_at(date(2026, 9, 3)))
        db.add(hca)
        db.flush()
        db.add(HcTask(hc_assignment_id=hca.id, work_item_id=wi.id, overall_result="Ready",
                      completed_at=_at(date(2026, 9, 5))))
        db.commit()
        db.refresh(wi)
        assert (wi.lifecycle_stage, wi.lifecycle_stage_since) == (2, date(2026, 9, 5))

        wi.dt_status, wi.dt_date_gregorian = "Done", date(2026, 9, 20)
        db.commit()
        db.refresh(wi)
        assert (wi.lifecycle_stage, wi.lifecycle_stage_since) == (4, date(2026, 9, 20))
    finally:
        wi.deleted_at = _at(TODAY)   # out of every other test's list
        db.commit()
        db.close()


def test_refresh_missing_fills_rows_written_around_the_orm(world):
    from sqlalchemy import update

    from app.core.database import SessionLocal
    from app.models.workitem import WorkItem
    from app.services import lifecycle_stage as LS

    db = SessionLocal()
    try:
        db.execute(update(WorkItem).where(WorkItem.id == world["done"])
                   .values(lifecycle_stage=None, lifecycle_stage_since=None))
        db.commit()
        assert LS.refresh_missing(db) >= 1
        db.commit()
        assert db.get(WorkItem, world["done"]).lifecycle_stage == J.STAGES.index("done")
    finally:
        db.close()


def test_lanes(world):
    main = _record(world, "main")["journey"]["lanes"]
    assert main == {"ict": {"approved": 1, "total": 3, "done_on": None},
                    "cra": {"approved": 1, "total": 3, "done_on": None}}
    done = _record(world, "done")["journey"]["lanes"]
    assert done == {"ict": {"approved": 1, "total": 1, "done_on": date(2026, 9, 1)},
                    "cra": {"approved": 1, "total": 1, "done_on": date(2026, 9, 12)}}
    assert _record(world, "undated")["journey"]["lanes"]["ict"] == {
        "approved": 0, "total": 0, "done_on": None,
    }


@pytest.fixture(scope="module")
def history(world):
    """Three CPM village changes on W4318: an old code-only removal the PM
    ignored, a newer removal (with its name) applied, and an addition pending."""
    import json
    from datetime import timedelta

    from app.core.database import SessionLocal
    from app.models.acceptance import CpmChangeRequest, CpmImportBatch

    db = SessionLocal()
    rows = []
    for i, (payload, status, decided) in enumerate((
        ({"added": [], "removed": ["V10002"]}, "Ignored", True),
        ({"added": [], "removed": [{"village_code": "V10009", "village_name": "Gone Abad"}]},
         "Accepted", True),
        ({"added": [{"village_code": "V10010", "village_name": "New Abad"}], "removed": []},
         "Pending", False),
    )):
        batch = CpmImportBatch(filename=f"cpm-{i}.xlsx", created_at=_at(date(2026, 10, 1) + timedelta(days=i)))
        db.add(batch)
        db.flush()
        cr = CpmChangeRequest(
            import_batch_id=batch.id, work_item_id=world["main"], site_code="W4318",
            change_type="village_qty", field_name="villages", payload_json=json.dumps(payload),
            status=status, decided_by=world["coord_id"] if decided else None,
            decided_at=_at(date(2026, 10, 5 + i)) if decided else None,
        )
        db.add(cr)
        rows.append(cr)
    db.commit()
    yield
    for cr in rows:
        db.delete(cr)
    db.commit()
    db.close()


def test_village_history_newest_first_with_both_shapes(world, history):
    events = _record(world, "main")["village_history"]
    assert [(e["kind"], e["status"]) for e in events] == [
        ("added", "pending"), ("removed", "applied"), ("removed", "ignored"),
    ]
    added, applied, ignored = events
    assert added["villages"] == [{"code": "V10010", "name": "New Abad"}]
    assert added["date"] == date(2026, 10, 3) and added["decided_by"] is None
    assert applied["villages"] == [{"code": "V10009", "name": "Gone Abad"}]
    assert applied["decided_by"] == "x_coord T" and applied["decided_at"] == date(2026, 10, 6)
    # Old shape: the code alone, named because the village is still on the site.
    assert ignored["villages"] == [{"code": "V10002", "name": "Village V10002"}]


def test_village_history_query_count_is_fixed(world, history):
    from app.core.database import SessionLocal, engine
    from app.services.explorer_village_history import village_history

    seen = []

    def count(*_args, **_kw):
        seen.append(1)

    db = SessionLocal()
    event.listen(engine, "before_cursor_execute", count)
    try:
        events = village_history(db, world["main"])
    finally:
        event.remove(engine, "before_cursor_execute", count)
        db.close()
    assert len(events) == 3 and len(seen) == 2      # the requests, then the names


def test_village_history_export(world, history):
    import io

    from openpyxl import load_workbook

    from app.core.database import SessionLocal
    from app.models.acceptance import AuditLog

    client = world["client"]
    url = LIST + "/{}/villages/export"
    response = client.get(url.format(world["main"]), headers=world["coord"])
    assert response.status_code == 200, response.text
    wb = load_workbook(io.BytesIO(response.content))
    assert wb.sheetnames == ["Current villages", "History"]
    assert wb["Current villages"].max_row == 4         # header + 3 هدف villages
    assert wb["History"].max_row == 4                  # header + 3 events of one village
    assert client.get(url.format(world["hidden"]), headers=world["coord"]).status_code == 403
    assert client.get(url.format(999999), headers=world["coord"]).status_code == 404
    db = SessionLocal()
    try:
        assert db.query(AuditLog).filter(AuditLog.action == "EXPORTED",
                                         AuditLog.entity_id == world["main"]).count() == 1
    finally:
        db.close()


def test_spreadsheet_text_is_never_a_formula():
    from app.services.work_item_export import _cell

    assert _cell("=HYPERLINK(\"x\")") == "'=HYPERLINK(\"x\")"
    assert _cell("@SUM(A1)") == "'@SUM(A1)"
    assert _cell("کرمان") == "کرمان"


def test_removed_villages_now_carry_their_names():
    from types import SimpleNamespace

    from app.services.cpm_import import CpmImportService

    svc = CpmImportService.__new__(CpmImportService)
    key = ("W1", "Greenfield")
    svc._villages = {key: {"V1": SimpleNamespace(village_name="یک"), "V2": SimpleNamespace(village_name="دو")}}
    svc._created_wi_keys, svc._seen_village_codes = set(), {key: {"V1"}}
    svc._village_changes, svc._changed_wi_keys = {}, set()
    svc._detect_removed_villages()
    assert svc._village_changes[key]["removed"] == [{"village_code": "V2", "village_name": "دو"}]


def test_applying_a_removal_reads_both_payload_shapes(world):
    import json

    from app.core.database import SessionLocal
    from app.models.acceptance import CpmChangeRequest
    from app.models.workitem import Site, Village, WorkItem
    from app.services.cpm_apply import apply_change_request

    db = SessionLocal()
    site = Site(site_code="WAPPLY", province_id=world["home"])
    db.add(site)
    db.flush()
    wi = WorkItem(site_id=site.id, site_type="Greenfield")
    db.add(wi)
    db.flush()
    for code in ("A1", "A2", "A3"):
        db.add(Village(work_item_id=wi.id, village_code=code, target_classification=HADAF))
    db.flush()
    db.refresh(wi)
    cr = CpmChangeRequest(import_batch_id=0, work_item_id=wi.id, site_code="WAPPLY",
                          change_type="village_qty", field_name="villages",
                          payload_json=json.dumps({"added": [], "removed": [
                              "A1", {"village_code": "A2", "village_name": "x"}]}))
    try:
        apply_change_request(db, cr)
        left = [v.village_code for v in db.query(Village).filter(Village.work_item_id == wi.id)]
        assert left == ["A3"]
    finally:
        db.rollback()
        db.close()


def test_a_side_carries_its_latest_letter():
    """UEP-57: the letter number and date of the latest live round."""
    side = _side("Approved", approved=date(2026, 10, 4), rounds=[
        J.RoundFact(1, "Returned", date(2026, 9, 20), date(2026, 9, 22), "L-1", date(2026, 9, 19)),
        J.RoundFact(2, "Validated", date(2026, 9, 30), date(2026, 10, 4), "L-2", date(2026, 9, 29)),
    ])
    assert side["letter"] == {"number": "L-2", "date": date(2026, 9, 29)}
    assert _side("NotFiled")["letter"] is None


def test_cpm_seeds_the_assignment_of_a_done_drive_test():
    """UEP-57: column AY dates the assignment of a site CPM reports Done."""
    from app.models.reference import Contractor
    from app.models.workitem import WorkItem
    from app.services import cpm_columns as C
    from app.services.cpm_import import CpmImportService

    raw = [None] * 80
    raw[C.COL_HISTORY["dt_assignment"]] = "2026-08-10"
    seed = CpmImportService.__new__(CpmImportService)._seed_assignment
    done = WorkItem(site_type="New Site", dt_status="Done", dt_sc_contractor=Contractor(name="X"))
    seed(done, raw)
    assert [a.assigned_at.date() for a in done.assignments] == [date(2026, 8, 10)]
    open_ = WorkItem(site_type="New Site", dt_status="Problematic", dt_sc_contractor=Contractor(name="X"))
    seed(open_, raw)
    assert open_.assignments == []
