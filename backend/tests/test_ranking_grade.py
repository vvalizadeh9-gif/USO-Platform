"""Insights, Ranking by grade (UEP-79).

"Today" is pinned to 10 Mehr 1405 (day 10 of 30). Every site has one village
unless said otherwise.

    Novin   Tehran      10 sites assigned 3/1: tested 3 in month 5, 4 in month
                        6, 1 on 7/5, 1 without a date; 1 not tested
    Kavir   Tehran      8 tested in month 6, 4 not
            Mazandaran  8 not tested, 1 assigned 14 days ago (not due yet) and
                        1 assigned 15 days ago (due)
    Small   Mazandaran  3 tested in month 6
    Cpm     Mazandaran  1 site without an assignment, not tested, no village

Plans (drive test): Novin 5 in month 6 and 30 in month 7; Kavir 10 in month 6
(a version of 99 came before it) and 24 in month 7. Small has none.

Run with:  cd backend && pytest tests/test_ranking_grade.py -q
"""
import io
import os
import sys
from datetime import datetime, time, timedelta, timezone

import pytest

os.environ["DATABASE_URL"] = "sqlite:////tmp/uep_ranking_grade_pytest.db"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402
from openpyxl import load_workbook  # noqa: E402

from app.core import jalali  # noqa: E402
from app.core.database import SessionLocal  # noqa: E402
from app.services.performance import ranking_grade as G  # noqa: E402
from tests.conftest import create_schema, login_as_role, login_form  # noqa: E402

DB_FILE = "/tmp/uep_ranking_grade_pytest.db"
TODAY = jalali.from_shamsi_date(1405, 7, 10)
TEHRAN, MAZANDARAN = "تهران", "مازندران"
NOVIN, KAVIR, SMALL, CPM = "RG-Novin", "RG-Kavir", "RG-Small", "RG-Cpm"
API = "/api/v1/kpi/ranking/grade"
MONTH_6 = {"span": "month", "year": 1405, "month": 6}


def day(month: int, d: int):
    return jalali.from_shamsi_date(1405, month, d)


def at(when) -> datetime:
    return datetime.combine(when, time(12), tzinfo=jalali.TEHRAN).astimezone(timezone.utc)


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


@pytest.fixture(scope="module")
def actors(client):
    _seed()
    response = client.post("/api/v1/auth/login", data=login_form(client))
    token = response.cookies["uep_session"]
    return {"admin": {"Authorization": f"Bearer {token}"},
            **{role: login_as_role(client, token, role) for role in ("PM", "Coordinator", "CpgPower")}}


def _seed() -> None:
    from app.models.acceptance_workflow import AcceptanceSubmission, AcceptanceSubmissionTech
    from app.models.monthly_plan import STATUS_APPROVED, STREAM_DT, STREAM_ICT, ContractorMonthlyPlan
    from app.models.reference import Contractor, Province
    from app.models.workitem import Assignment, Site, Village, WorkItem

    db = SessionLocal()
    try:
        provinces = {p.name: p for p in db.query(Province).filter(Province.name.in_([TEHRAN, MAZANDARAN]))}
        firms = {n: Contractor(name=n, type="drive_test") for n in (NOVIN, KAVIR, SMALL, CPM)}
        db.add_all(firms.values())
        db.flush()
        made = iter(range(1, 1000))

        def site(firm, province, *, tested=None, done=None, assigned=day(3, 1), ict=None, village=True):
            n = next(made)
            s = Site(site_code=f"RG-S{n:03d}", province_id=provinces[province].id)
            db.add(s)
            db.flush()
            done = tested is not None if done is None else done
            wi = WorkItem(site_id=s.id, site_type="A", requested_technology="2G", last_stage="راه_اندازی_دائم",
                          dt_status="Done" if done else "Ongoing", dt_date_gregorian=tested,
                          dt_sc_contractor_id=firms[firm].id, current_stage="New")
            db.add(wi)
            db.flush()
            if assigned:
                db.add(Assignment(work_item_id=wi.id, assignment_type="first", contractor_id=firms[firm].id,
                                  assigned_at=at(assigned), is_active=True))
            if not village:
                return
            # The first village has no ID and no name: its row must stay.
            v = Village(work_item_id=wi.id, village_code=None if n == 1 else f"RG-v{n}",
                        village_name=None if n == 1 else "=روستا", target_classification="هدف",
                        ict_status="Approved" if ict else None)
            db.add(v)
            db.flush()
            if ict and ict != "undated":
                sub = AcceptanceSubmission(village_id=v.id, authority="ICT", round_no=1, letter_number="L",
                                           source="Contractor", review_status="Validated",
                                           submitted_at=at(ict), reviewed_at=at(ict))
                sub.technologies = [AcceptanceSubmissionTech(technology="2G", claimed_status="Approved")]
                db.add(sub)

        for d in (2, 3, 4):
            site(NOVIN, TEHRAN, tested=day(5, d), ict=day(6, 1))
        for d in (5, 6, 7, 8):
            site(NOVIN, TEHRAN, tested=day(6, d), ict="undated")
        site(NOVIN, TEHRAN, tested=day(7, 5))
        site(NOVIN, TEHRAN, done=True)
        site(NOVIN, TEHRAN)
        for d in range(8):
            site(KAVIR, TEHRAN, tested=day(6, 10 + d))
        for _ in range(4):
            site(KAVIR, TEHRAN)
        for _ in range(8):
            site(KAVIR, MAZANDARAN)
        site(KAVIR, MAZANDARAN, assigned=TODAY - timedelta(days=14))
        site(KAVIR, MAZANDARAN, assigned=TODAY - timedelta(days=15))
        for d in range(3):
            site(SMALL, MAZANDARAN, tested=day(6, 20 + d))
        site(CPM, MAZANDARAN, assigned=None, village=False)

        def plan(firm, month, count, version=1, stream=STREAM_DT):
            db.add(ContractorMonthlyPlan(contractor_id=firms[firm].id, stream=stream, shamsi_year=1405,
                                         shamsi_month=month, committed_count=count, version=version,
                                         status=STATUS_APPROVED, is_current=True))

        plan(NOVIN, 6, 5)
        plan(NOVIN, 7, 30)
        plan(KAVIR, 6, 99)
        plan(KAVIR, 6, 10, version=2)
        plan(KAVIR, 7, 24)
        plan(NOVIN, 6, 4, stream=STREAM_ICT)
        db.commit()
    finally:
        db.close()


# ----- Helpers -----------------------------------------------------------------


def _board(client, actors, **params):
    response = client.get(API, headers=actors["PM"], params=params)
    assert response.status_code == 200, response.text
    return response.json()


def _one(payload, name, group="contractor"):
    return next(p for p in payload["groups"][group] if p["name"] == name)


def _owner(payload_group: str, province: str) -> str:
    """Today's coordinator or regional manager of a province."""
    from app.models.kpi import ProvinceMapping

    db = SessionLocal()
    try:
        row = db.query(ProvinceMapping).filter(
            ProvinceMapping.province_fa == province, ProvinceMapping.effective_to.is_(None)).one()
        return {"coordinator": row.pso_coordinator, "regional_manager": row.regional_manager}[payload_group]
    finally:
        db.close()


def _sheets(client, actors, path, **params):
    response = client.get(f"{API}{path}", headers=actors["PM"], params=params)
    assert response.status_code == 200, response.text
    return load_workbook(io.BytesIO(response.content)), response


def _table(sheet):
    header, *rows = sheet.iter_rows(values_only=True)
    return [dict(zip(header, row, strict=True)) for row in rows]


def _stand(name, qty, base, span="all"):
    return G.stand(name, qty, G.Base(base, base or 0), span)


# ----- The rule ------------------------------------------------------------------


def test_a_better_percentage_stands_before_a_larger_quantity():
    small, large = _stand("Small", 90, 100), _stand("Large", 200, 500)
    assert (small.grade, large.grade) == ("A", "D")
    assert G.places([large, small], G.BY_GRADE) == {"Small": 1, "Large": 2}
    assert G.places([large, small], G.BY_QTY) == {"Large": 1, "Small": 2}


@pytest.mark.parametrize("qty, pct, grade", [
    (894, 89, "B"), (895, 90, "A"), (794, 79, "C"), (795, 80, "B"), (694, 69, "D"), (695, 70, "C"), (1300, 130, "A"),
])
def test_the_grade_reads_the_rounded_percentage(qty, pct, grade):
    s = _stand("P", qty, 1000)
    assert (s.pct, s.grade) == (pct, grade)


def test_inside_a_grade_percentage_decides_then_quantity_then_the_name():
    people = [_stand("c", 90, 100), _stand("b", 90, 100), _stand("A", 180, 200), _stand("d", 92, 100)]
    assert list(G.places(people, G.BY_GRADE)) == ["d", "A", "b", "c"]
    assert list(G.places(people, G.BY_PCT)) == ["d", "A", "b", "c"]


@pytest.mark.parametrize("base, span, reason", [
    (9, "all", "too_few"), (10, "all", None), (9, "year", "too_few"), (4, "month", "too_few"), (5, "month", None),
    (None, "month", "no_plan"),
])
def test_who_gets_no_grade(base, span, reason):
    s = _stand("P", 4, base, span)
    assert s.reason == reason
    assert (s.grade is None) == (reason is not None)
    assert G.places([s], G.BY_GRADE) == ({} if reason else {"P": 1})
    assert G.places([s], G.BY_QTY) == {"P": 1}


@pytest.mark.parametrize("qty, base", [(200, 500), (0, 10), (120, 200), (84, 100), (150, 230), (7, 13)])
def test_to_next_is_the_smallest_number_that_changes_the_grade(qty, base):
    more = G.to_next(_stand("P", qty, base))
    assert _stand("P", qty + more["count"], base).grade == more["grade"]
    assert _stand("P", qty + more["count"] - 1, base).grade == _stand("P", qty, base).grade
    assert G.to_next(_stand("P", 90, 100)) is None


# ----- All to date -----------------------------------------------------------------


def test_all_to_date_counts_the_sites_that_are_due(client, actors):
    payload = _board(client, actors)
    novin, kavir, cpm = (_one(payload, n) for n in (NOVIN, KAVIR, CPM))
    assert (novin["qty"], novin["base"], novin["pct"], novin["grade"], novin["early"]) == (9, 10, 90, "A", 0)
    # 22 assigned: the one assigned 14 days ago is not due yet, 15 days ago is.
    assert (kavir["qty"], kavir["base"], kavir["pct"], kavir["grade"], kavir["early"]) == (8, 21, 38, "D", 1)
    assert kavir["to_next"] == {"count": 7, "grade": "C"}
    # CPM only, no assignment date: due at once, and too few to compare.
    assert (cpm["qty"], cpm["base"], cpm["reason"]) == (0, 1, "too_few")
    assert cpm["places"]["pct"] is None and cpm["places"]["grade"] is None and cpm["places"]["qty"]


def test_a_row_has_the_grade_of_all_four_works(client, actors):
    boards = {work: _board(client, actors, work=work) for work in ("dt", "ict", "cra", "both")}
    for work, payload in boards.items():
        for group in payload["groups"]:
            for row in payload["groups"][group]:
                theirs = {w: next(r for r in b["groups"][group] if r["name"] == row["name"]) for w, b in boards.items()}
                assert row["grades"] == {w: r["grade"] for w, r in theirs.items()}, (work, row["name"])


def test_due_follows_the_sla_policy(client, actors):
    def save(days):
        response = client.put("/api/v1/admin/sla-policies", headers=actors["admin"],
                              json={"changes": [{"step_key": "dt_test", "days": days}]})
        assert response.status_code == 200, response.text

    try:
        for days, base, early in ((13, 22, 0), (15, 20, 2)):
            save(days)
            kavir = _one(_board(client, actors), KAVIR)
            assert (kavir["base"], kavir["early"]) == (base, early)
    finally:
        save(14)


def test_work_without_a_date_counts_only_in_all_to_date(client, actors):
    assert _one(_board(client, actors, work="ict"), NOVIN)["qty"] == 7
    assert _one(_board(client, actors, work="ict", **MONTH_6), NOVIN)["qty"] == 3
    assert _one(_board(client, actors, work="ict", span="year"), NOVIN)["qty"] == 3


def test_an_earlier_month_is_as_it_stood_at_its_end(client, actors):
    novin = _one(_board(client, actors, year=1405, month=5), NOVIN)
    # 3 in the month and 1 without a date; the rest was assigned and due.
    assert (novin["qty"], novin["base"]) == (4, 10)
    # A village is on the list from the day it was drive-tested.
    assert _one(_board(client, actors, work="ict", year=1405, month=5), NOVIN)["base"] == 4


# ----- One month, and the year -------------------------------------------------------


def test_one_month_is_measured_against_the_plan_in_force(client, actors):
    payload = _board(client, actors, **MONTH_6)
    assert payload["from"] == day(6, 1).isoformat() and payload["to"] == day(6, 31).isoformat()
    novin, kavir, small = (_one(payload, n) for n in (NOVIN, KAVIR, SMALL))
    assert (novin["qty"], novin["base"], novin["pct"], novin["grade"]) == (4, 5, 80, "B")
    assert (kavir["qty"], kavir["base"], kavir["grade"]) == (8, 10, "B")
    assert (small["qty"], small["base"], small["pct"], small["reason"]) == (3, None, None, "no_plan")


def test_the_open_month_counts_by_today(client, actors):
    payload = _board(client, actors, span="month")
    assert payload["is_open"] is True and payload["to"] == TODAY.isoformat()
    novin = _one(payload, NOVIN)
    assert (novin["qty"], novin["base"], novin["pct"]) == (1, 10, 10)


def test_an_open_month_with_nothing_planned_yet_has_no_grade(client, actors, monkeypatch):
    monkeypatch.setattr(jalali, "tehran_today", lambda: day(7, 1))
    kavir = _one(_board(client, actors, span="month"), KAVIR)
    # floor(24 x 1 / 30) = 0, though the whole plan is large enough.
    assert (kavir["base"], kavir["pct"], kavir["reason"]) == (0, None, "too_early")


def test_the_months_add_up_to_the_year(client, actors):
    year = _board(client, actors, span="year")
    months = [_board(client, actors, span="month", year=1405, month=m) for m in range(1, 8)]
    for group, people in year["groups"].items():
        for p in people:
            assert p["qty"] == sum(_one(m, p["name"], group)["qty"] for m in months), p["name"]
    novin = _one(year, NOVIN)
    assert (novin["qty"], novin["base"], novin["months_without_plan"]) == (8, 15, 5)


def test_others_carry_the_plans_by_their_share_of_the_list(client, actors):
    payload = _board(client, actors, **MONTH_6)
    # By the end of month 6 Kavir's list was 12 in Tehran and 10 in Mazandaran.
    whole = {TEHRAN: 5 + 10 * 12 / 22, MAZANDARAN: 10 * 10 / 22}
    for group in ("coordinator", "regional_manager"):
        expected: dict[str, float] = {}
        for province, plan in whole.items():
            expected[_owner(group, province)] = expected.get(_owner(group, province), 0) + plan
        for name, plan in expected.items():
            assert _one(payload, name, group)["base"] == int(plan + 0.5), (group, name)


# ----- The month before -----------------------------------------------------------------


@pytest.mark.parametrize("params", [{"span": "month"}, {"span": "year"}, {"span": "all"}, {"work": "ict"}])
def test_the_place_before_is_the_place_that_month_gives(client, actors, params):
    now = _board(client, actors, **params)
    assert now["before"] == {"year": 1405, "month": 6}
    before = _board(client, actors, **params, year=1405, month=6)
    for group, people in now["groups"].items():
        for p in people:
            assert p["places"]["grade_before"] == _one(before, p["name"], group)["places"]["grade"]


def test_farvardin_of_a_year_and_the_first_month_have_nothing_before(client, actors):
    for params in ({"span": "year", "month": 1}, {"span": "month", "month": 5}, {"span": "all", "month": 5}):
        payload = _board(client, actors, year=1405, **params)
        assert payload["before"] is None
        assert all(p["places"]["grade_before"] is None for people in payload["groups"].values() for p in people)
    assert payload["first"] == {"year": 1405, "month": 5} and payload["open"] == {"year": 1405, "month": 7}


# ----- The person panel and Excel --------------------------------------------------------


VIEWS = [{}, {"span": "month"}, MONTH_6, {"span": "year"}, {"work": "ict"}, {"work": "cra", "span": "year"},
         {"work": "both"}]


@pytest.mark.parametrize("params", VIEWS)
def test_the_panel_and_the_files_equal_the_board(client, actors, params):
    payload = _board(client, actors, **params)
    by_plan = params.get("span", "all") != "all"
    book, _ = _sheets(client, actors, ".xlsx", **params)
    assert book.sheetnames == ["Contractors", "Coordinators", "Regional managers", "Villages"]
    for (group, people), title in zip(payload["groups"].items(), book.sheetnames, strict=False):
        sheet = _table(book[title])
        assert [next(iter(r.values())) for r in sheet] == [p["name"] for p in people]
        assert [r["Place by grade"] for r in sheet] == [p["places"]["grade"] for p in people]
        for p in people:
            who = {"group": group, "person": p["name"], **params}
            panel = client.get(f"{API}/person", headers=actors["PM"], params=who).json()
            assert sum(r["qty"] for r in panel["provinces"]) == p["qty"]
            if not by_plan:
                assert sum(r["base"] for r in panel["provinces"]) == p["base"]
            rows = _table(_sheets(client, actors, "/person.xlsx", **who)[0]["Villages"])
            assert sum(r["State"] == "Done" for r in rows) == p["qty"]
            assert len(rows) == (p["qty"] if by_plan else p["base"])


def test_villages_keep_a_row_without_an_id_and_the_file_is_safe(client, actors):
    book, response = _sheets(client, actors, ".xlsx")
    sheet = book["Villages"]
    rows = _table(sheet)
    first = next(r for r in rows if r["Site ID"] == "RG-S001")
    assert first["Village ID"] is None and first["Village name"] is None and first["State"] == "Done"
    assert next(r for r in rows if r["Site ID"] == "RG-S002")["Village name"] == "'=روستا"
    undated = next(r for r in rows if r["Site ID"] == "RG-S009")
    assert undated["Drive-tested"] == "No date"
    assert sheet.freeze_panes == "B2" and sheet.auto_filter.ref.startswith("A1:L")
    assert sheet["A1"].fill.fgColor.rgb.endswith("FFCC00")
    assert 'filename="UEP-Ranking-Drive-test-all-to-Mehr-1405.xlsx"' in response.headers["content-disposition"]


# ----- Access and bad questions -------------------------------------------------------------


@pytest.mark.parametrize("params", [
    {"work": "x"}, {"span": "week"}, {"month": 13}, {"month": 0}, {"year": 1300}, {"year": 1405, "month": 8},
    {"year": 1406, "month": 1},
])
def test_unknown_values_and_the_future_are_refused(client, actors, params):
    assert client.get(API, headers=actors["PM"], params=params).status_code == 422


def test_an_unknown_person_or_group_is_refused(client, actors):
    for who in ({"group": "contractor", "person": "Nobody"}, {"group": "x", "person": NOVIN}):
        assert client.get(f"{API}/person", headers=actors["PM"], params=who).status_code == 422
        assert client.get(f"{API}/person.xlsx", headers=actors["PM"], params=who).status_code == 422


def test_everyone_with_the_page_sees_every_league_and_others_get_403(client, actors):
    who = {"group": "contractor", "person": NOVIN}
    assert set(client.get(API, headers=actors["Coordinator"]).json()["groups"]) == {
        "contractor", "coordinator", "regional_manager"}
    for path in ("", "/person", ".xlsx", "/person.xlsx"):
        assert client.get(f"{API}{path}", headers=actors["CpgPower"], params=who).status_code == 403


def test_the_files_need_the_export_permission():
    from app.api.kpi import EXPORTER
    from app.api.ranking import router

    guarded = {r.path for r in router.routes if EXPORTER in r.dependencies}
    assert guarded == {r.path for r in router.routes if r.path.endswith(".xlsx")} and len(guarded) == 2


def test_the_old_score_is_gone(client, actors):
    assert client.get("/api/v1/kpi/ranking/score", headers=actors["PM"], params={"year": 1405}).status_code == 404
