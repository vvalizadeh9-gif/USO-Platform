"""Roles Performance, Ranking (UEP-44).

"Today" is pinned to 10 Mehr 1405. Two contractors, two provinces:

    site  province    contractor  what is recorded
    S1    Tehran      Alpha       DT Done 1 Ordibehesht... (5/1), assigned 4/25 (6 days: on time), 2 villages
                                   v1 ICT validated 6/10, CRA validated 6/20  -> both on 6/20
                                   v2 ICT validated 6/12
    S2    Tehran      Alpha       DT Done 6/1, assigned 4/1 (61 days: late), village v3: nothing
                                   an ICT rejection recorded on v3 (6/15)
    S3    Mazandaran  Beta        CPM Done with no date, no assignment, village v4 ICT Approved, no date

Run with:  cd backend && pytest tests/test_roles_ranking.py -q
"""
import os
import sys
from datetime import datetime, time, timezone

import pytest

os.environ["DATABASE_URL"] = "sqlite:////tmp/uep_ranking_pytest.db"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402
from openpyxl import load_workbook  # noqa: E402
import io  # noqa: E402

from app.core import jalali  # noqa: E402
from app.core.database import SessionLocal  # noqa: E402
from tests.conftest import create_schema, login_as_role, login_form  # noqa: E402

DB_FILE = "/tmp/uep_ranking_pytest.db"
TODAY = jalali.from_shamsi_date(1405, 7, 10)
TEHRAN, MAZANDARAN = "تهران", "مازندران"
ALPHA, BETA = "RK-Alpha", "RK-Beta"
ON_AIR = "راه_اندازی_دائم"
API = "/api/v1/kpi/ranking"


def day(month: int, d: int):
    return jalali.from_shamsi_date(1405, month, d)


def at(month: int, d: int) -> datetime:
    local = datetime.combine(day(month, d), time(12), tzinfo=jalali.TEHRAN)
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


def _as(client, role: str) -> dict:
    return login_as_role(client, _admin(client)["Authorization"].split()[1], role)


@pytest.fixture(scope="module")
def actors(client):
    _seed()
    return {
        "admin": _admin(client),
        "pm": _as(client, "PM"),
        "viewer": _as(client, "Viewer"),
        "coordinator": _as(client, "Coordinator"),
        "basket": _as(client, "CpgPower"),
    }


def _seed() -> None:
    from app.models.acceptance_case import AcceptanceCase, AcceptanceCaseEvent
    from app.models.acceptance_workflow import AcceptanceSubmission, AcceptanceSubmissionTech
    from app.models.reference import Contractor, Province
    from app.models.workitem import Assignment, Site, Village, WorkItem

    db = SessionLocal()
    try:
        provinces = {p.name: p for p in db.query(Province).filter(Province.name.in_([TEHRAN, MAZANDARAN]))}
        alpha, beta = (Contractor(name=n, type="drive_test") for n in (ALPHA, BETA))
        db.add_all([alpha, beta])
        db.flush()

        def site(code, province, contractor, *, dt_day, assigned=None):
            s = Site(site_code=code, province_id=provinces[province].id)
            db.add(s)
            db.flush()
            wi = WorkItem(site_id=s.id, site_type="A", requested_technology="2G", last_stage=ON_AIR,
                          launch_date_gregorian=day(4, 1), dt_status="Done", dt_date_gregorian=dt_day,
                          dt_sc_contractor_id=contractor.id, current_stage="New")
            db.add(wi)
            db.flush()
            if assigned is not None:
                db.add(Assignment(work_item_id=wi.id, assignment_type="first", contractor_id=contractor.id,
                                  assigned_at=assigned, is_active=True))
            return wi

        def village(wi, code, **flags):
            v = Village(work_item_id=wi.id, village_code=code, village_name="روستا",
                        target_classification="هدف", **flags)
            db.add(v)
            db.flush()
            return v

        def validated(v, authority, when):
            sub = AcceptanceSubmission(village_id=v.id, authority=authority, round_no=1, letter_number="L",
                                       source="Contractor", review_status="Validated",
                                       submitted_at=when, reviewed_at=when)
            sub.technologies = [AcceptanceSubmissionTech(technology="2G", claimed_status="Approved")]
            db.add(sub)

        s1 = site("RK-S1", TEHRAN, alpha, dt_day=day(5, 1), assigned=at(4, 25))
        v1 = village(s1, "RK-v1", ict_status="Approved", cra_status="Approved")
        v2 = village(s1, "RK-v2", ict_status="Approved")
        validated(v1, "ICT", at(6, 10))
        validated(v1, "CRA", at(6, 20))
        validated(v2, "ICT", at(6, 12))
        s2 = site("RK-S2", TEHRAN, alpha, dt_day=day(6, 1), assigned=at(4, 1))
        v3 = village(s2, "RK-v3")
        s3 = site("RK-S3", MAZANDARAN, beta, dt_day=None)
        village(s3, "RK-v4", ict_status="Approved")

        case = AcceptanceCase(village_id=v3.id, authority="ICT", state="rejected", state_since=day(6, 15),
                              basket_role="Contractor")
        db.add(case)
        db.flush()
        db.add(AcceptanceCaseEvent(case_id=case.id, kind="rejected", created_at=at(6, 15)))
        db.commit()
    finally:
        db.close()


# ----- Helpers ---------------------------------------------------------------


def _get(client, headers, status=200, **params):
    response = client.get(API, headers=headers, params=params)
    assert response.status_code == status, response.text
    return response.json() if status == 200 else response


def _person(payload, group, name):
    return next(p for p in payload["groups"][group] if p["name"] == name)


def _last(series):
    return series[-1]


# ----- Items -----------------------------------------------------------------


def test_each_item_counts_its_definition_at_the_last_step(client, actors):
    alpha = _person(_get(client, actors["pm"]), "contractor", ALPHA)
    last = {k: _last(v) for k, v in alpha["counts"].items()}
    # dt: S1, S2.  ot: S1 only (S2 took 61 days).  ict: v1, v2.  cra: v1.  both: v1.  rej: one decision.
    assert last == {"dt": 2, "ot": 1, "ict": 2, "cra": 1, "both": 1, "rej": 1}


def test_dt_done_includes_cpm_imported_done_sites(client, actors):
    beta = _person(_get(client, actors["pm"]), "contractor", BETA)
    assert _last(beta["counts"]["dt"]) == 1  # S3: CPM Done, no assignment
    assert _last(beta["counts"]["ot"]) == 0  # neither on time nor late


def test_on_time_reads_the_sla_policy(client, actors):
    put = client.put("/api/v1/admin/sla-policies", headers=actors["admin"],
                     json={"changes": [{"step_key": "dt_test", "days": 90}]})
    assert put.status_code == 200, put.text
    try:
        alpha = _person(_get(client, actors["pm"]), "contractor", ALPHA)
        assert _last(alpha["counts"]["ot"]) == 2
    finally:
        client.put("/api/v1/admin/sla-policies", headers=actors["admin"],
                   json={"changes": [{"step_key": "dt_test", "days": 14}]})


def test_both_is_dated_by_the_later_approval(client, actors):
    payload = _get(client, actors["pm"])
    alpha = _person(payload, "contractor", ALPHA)
    steps = payload["steps"]

    def index(d):
        return next(i for i, s in enumerate(steps) if s["start"] <= d.isoformat() <= s["end"])

    before, after = index(day(6, 12)), index(day(6, 20))
    assert alpha["counts"]["ict"][before] == 2 and alpha["counts"]["cra"][before] == 0
    assert alpha["counts"]["both"][before] == 0
    assert alpha["counts"]["both"][after] == 1


def test_rejections_are_counted_by_decision(client, actors):
    assert _last(_person(_get(client, actors["pm"]), "contractor", ALPHA)["counts"]["rej"]) == 1
    assert _last(_person(_get(client, actors["pm"]), "contractor", BETA)["counts"]["rej"]) == 0


# ----- Undated data and steps --------------------------------------------------


def test_undated_rows_count_in_total_from_the_first_step(client, actors):
    beta = _person(_get(client, actors["pm"]), "contractor", BETA)
    assert beta["counts"]["dt"][0] == 1 and beta["counts"]["ict"][0] == 1


def test_undated_rows_are_left_out_of_a_custom_period(client, actors):
    payload = _get(client, actors["pm"], **{"from": day(5, 1).isoformat(), "to": day(7, 10).isoformat()})
    beta = _person(payload, "contractor", BETA)
    assert _last(beta["counts"]["dt"]) == 0 and _last(beta["counts"]["ict"]) == 0
    assert payload["total"] is False


def test_steps_are_weeks_up_to_thirteen_and_months_beyond(client, actors):
    weeks = _get(client, actors["pm"])["steps"]
    assert [s["label"] for s in weeks][:2] == ["W1", "W2"] and len(weeks) <= 13
    months = _get(client, actors["pm"], **{"from": day(1, 1).isoformat(), "to": day(7, 10).isoformat()})["steps"]
    assert months[0]["label"] == "فروردین ۱۴۰۵" and len(months) == 7
    assert months[-1]["end"] == day(7, 10).isoformat()


def test_a_week_starts_on_saturday(client, actors):
    steps = _get(client, actors["pm"])["steps"]
    from datetime import date

    second = date.fromisoformat(steps[1]["start"])
    assert second.weekday() == 5


# ----- Who is credited ---------------------------------------------------------


def test_every_group_is_credited_with_the_same_totals(client, actors):
    groups = _get(client, actors["pm"])["groups"]
    for key in ("dt", "ict", "cra", "both", "rej"):
        totals = {g: sum(_last(p["counts"][key]) for p in people) for g, people in groups.items()}
        assert len(set(totals.values())) == 1, (key, totals)


def test_a_reassigned_region_moves_its_past_results(client, actors):
    from app.models.kpi import ProvinceMapping

    db = SessionLocal()
    row = db.query(ProvinceMapping).filter(
        ProvinceMapping.province_fa == TEHRAN, ProvinceMapping.effective_to.is_(None)).one()
    old = row.pso_coordinator
    try:
        row.pso_coordinator = "RK New Coordinator"
        db.commit()
        person = _person(_get(client, actors["pm"]), "coordinator", "RK New Coordinator")
        assert _last(person["counts"]["dt"]) == 2  # Tehran's DT done, all dated before the change
    finally:
        row.pso_coordinator = old
        db.commit()
        db.close()


def test_a_person_with_nothing_credited_still_appears(client, actors):
    payload = _get(client, actors["pm"], **{"from": day(7, 9).isoformat(), "to": day(7, 10).isoformat()})
    assert all(_last(p["counts"]["dt"]) == 0 for p in payload["groups"]["contractor"] if p["name"] == ALPHA)
    assert any(p["name"] == ALPHA for p in payload["groups"]["contractor"])


# ----- Approvals and Status ----------------------------------------------------


def test_the_last_step_of_total_matches_status(client, actors):
    status = client.get("/api/v1/kpi/status", headers=actors["pm"]).json()
    chain = {c["key"]: c["villages"] for c in status["chain"]}
    pending = {k: status["columns"][k]["pending"]["villages"] for k in ("ict", "cra")}
    groups = _get(client, actors["pm"])["groups"]
    for group, people in groups.items():
        for tech, key in (("ict", "ict_approved"), ("cra", "cra_approved"), ("both", "both_approved")):
            assert sum(_last(p["approved"][tech]) for p in people) == chain[key], (group, tech)
        for tech in ("ict", "cra"):
            assert sum(_last(p["remaining"][tech]) for p in people) == pending[tech], (group, tech)


def test_remaining_is_dt_done_villages_not_yet_approved(client, actors):
    alpha = _person(_get(client, actors["pm"]), "contractor", ALPHA)
    assert {t: _last(v) for t, v in alpha["remaining"].items()} == {"ict": 1, "cra": 2, "both": 2}


# ----- Rules -------------------------------------------------------------------


def _rules(client, headers, rules):
    return client.put(f"{API}/rules", headers=headers, json={"rules": rules})


def test_the_rules_are_seeded_with_the_starting_points(client, actors):
    payload = _get(client, actors["viewer"])
    assert {r["item_key"]: r["points"] for r in payload["rules"]} == {
        "dt": 1, "ot": 1, "ict": 2, "cra": 2, "both": 5, "rej": -2}
    assert payload["can_edit_rules"] is False and _get(client, actors["pm"])["can_edit_rules"] is True


def test_pm_and_admin_can_save_the_rules_and_it_is_audited(client, actors):
    from app.models.acceptance import AuditLog

    for who, points in (("pm", 3), ("admin", 1)):
        response = _rules(client, actors[who], [{"item_key": "dt", "points": points, "enabled": True}])
        assert response.status_code == 200, response.text
        assert {r["item_key"]: r["points"] for r in response.json()["rules"]}["dt"] == points
    db = SessionLocal()
    try:
        assert db.query(AuditLog).filter(AuditLog.entity_type == "RankingPointRule").count() == 2
    finally:
        db.close()
    assert {r["item_key"]: r["points"] for r in _get(client, actors["coordinator"])["rules"]}["dt"] == 1


def test_others_get_403_and_out_of_range_is_refused(client, actors):
    body = [{"item_key": "dt", "points": 2, "enabled": True}]
    for who in ("viewer", "coordinator", "basket"):
        assert _rules(client, actors[who], body).status_code == 403
    for points in (-11, 21):
        assert _rules(client, actors["pm"], [{"item_key": "dt", "points": points, "enabled": True}]).status_code == 422
    assert _rules(client, actors["pm"], [{"item_key": "nope", "points": 1, "enabled": True}]).status_code == 422


def test_basket_teams_get_403_on_every_ranking_endpoint(client, actors):
    h = actors["basket"]
    assert client.get(API, headers=h).status_code == 403
    drill = {"group": "contractor", "person": ALPHA, "step": 0}
    assert client.get(f"{API}/drill", headers=h, params=drill).status_code == 403
    assert client.get(f"{API}/drill.xlsx", headers=h, params=drill).status_code == 403


def test_everyone_with_roles_performance_sees_every_group(client, actors):
    for who in ("viewer", "coordinator"):
        groups = _get(client, actors[who])["groups"]
        assert set(groups) == {"contractor", "coordinator", "regional_manager"}
        assert any(p["name"] == ALPHA for p in groups["contractor"])


# ----- Drill -------------------------------------------------------------------


def _drill(client, headers, **params):
    base = {"group": "contractor", "person": ALPHA, "step": 99, "mode": "points"}
    response = client.get(f"{API}/drill", headers=headers, params={**base, **params})
    assert response.status_code == 200, response.text
    return response.json()


def _last_step(client, actors):
    return len(_get(client, actors["pm"])["steps"]) - 1


def test_the_drill_lists_what_each_item_counted(client, actors):
    last = _last_step(client, actors)
    for item, expected in (("dt", 2), ("ot", 1), ("ict", 2), ("cra", 1), ("both", 1), ("rej", 1)):
        assert _drill(client, actors["pm"], step=last, item=item)["total"] == expected, item


def test_points_drill_without_an_item_is_the_sum_of_the_enabled_items(client, actors):
    last = _last_step(client, actors)
    # The rules were left at dt=1 by the audit test; all six items are on.
    assert _drill(client, actors["pm"], step=last)["total"] == 2 + 1 + 2 + 1 + 1 + 1


def test_approvals_drill_total_equals_the_number_and_the_excel(client, actors):
    last = _last_step(client, actors)
    params = {"group": "contractor", "person": ALPHA, "step": last, "mode": "approvals",
              "tech": "cra", "show": "remaining"}
    drill = client.get(f"{API}/drill", headers=actors["pm"], params=params).json()
    assert drill["total"] == 2
    sheet = client.get(f"{API}/drill.xlsx", headers=actors["pm"], params=params)
    assert sheet.status_code == 200
    rows = list(load_workbook(io.BytesIO(sheet.content)).active.iter_rows(values_only=True))
    assert len(rows) - 1 == drill["total"]
    assert rows[0] == ("Site ID", "Village ID", "Village name", "Province", "Contractor", "State")


def test_the_drill_refuses_a_step_outside_the_period(client, actors):
    response = client.get(f"{API}/drill", headers=actors["pm"],
                          params={"group": "contractor", "person": ALPHA, "step": 500})
    assert response.status_code == 422


# ----- Score (UEP-70) ---------------------------------------------------------


def test_the_score_formula_ranks_a_small_and_a_big_portfolio_fairly():
    from app.services.performance.ranking_score import score

    amir = score(18, 20, 200, 180, 0.68, 2, 30)
    zohreh = score(126, 120, 1200, 900, 0.68, 6, 150)
    assert (amir["score"], zohreh["score"]) == (87.7, 89.0)
    # No plan, no filings: the rest is rescaled, not rewarded or punished.
    assert score(0, None, 100, 68, 0.68, 0, 0)["score"] == 68.0


def test_the_score_board_gives_qty_and_score_per_person(client, actors):
    response = client.get(f"{API}/score", headers=actors["pm"], params={"tech": "ict", "year": 1405, "month": 6})
    assert response.status_code == 200, response.text
    body = response.json()
    alpha = _person(body, "contractor", ALPHA)
    assert (alpha["qty"], alpha["villages"], alpha["filed"], alpha["returned"]) == (2, 3, 2, 0)
    assert 0 < alpha["score"] <= 100
    assert client.get(f"{API}/score", headers=actors["pm"], params={"tech": "dt", "year": 1405}).status_code == 422


def test_a_score_row_opens_exactly_its_qty(client, actors):
    params = {"tech": "ict", "year": 1405, "month": 6}
    body = client.get(f"{API}/score", headers=actors["pm"], params=params).json()
    alpha = _person(body, "contractor", ALPHA)
    drill = client.get(f"{API}/score/drill", headers=actors["pm"],
                       params={**params, "group": "contractor", "person": ALPHA})
    assert drill.status_code == 200, drill.text
    assert drill.json()["total"] == alpha["qty"]
    assert all(i["state"] == "Approved" for i in drill.json()["items"])
