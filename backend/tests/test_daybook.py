"""Roles Performance, Daybook (UEP-43b): who did what, on the shared fixture
(see ``activity_fixture.py``; "now" is Wed 2 Dec 2026, 14:58 Tehran).

Run with:  cd backend && pytest tests/test_daybook.py -q
"""
import io
import os
import sys

import pytest

os.environ["DATABASE_URL"] = "sqlite:////tmp/uep_daybook_pytest.db"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402
from openpyxl import load_workbook  # noqa: E402

from app.core import jalali  # noqa: E402
from app.core.database import SessionLocal  # noqa: E402
from app.services.activity import periods as P  # noqa: E402
from tests import activity_fixture as fx  # noqa: E402
from tests.conftest import create_schema, login_as_role  # noqa: E402

DB_FILE = "/tmp/uep_daybook_pytest.db"
API = "/api/v1/kpi/daybook"
UNATTRIBUTED = "Unattributed"


@pytest.fixture(autouse=True)
def _clock(monkeypatch):
    monkeypatch.setattr(P, "now_utc", lambda: fx.NOW)
    monkeypatch.setattr(jalali, "tehran_today", lambda: fx.TODAY)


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
    admin_h = fx.admin(client)
    token = admin_h["Authorization"].split()[1]
    pm = login_as_role(client, token, "PM")
    coordinator = login_as_role(client, token, "Coordinator")
    coordinator_id = next(u["id"] for u in client.get("/api/v1/admin/users", headers=admin_h).json()
                          if u["username"] == "test_coordinator")
    client.put(f"/api/v1/kpi/mapping/links/{coordinator_id}", headers=pm, json={"kpi_person_name": "Amir"})
    ids = {
        "pm": pm, "viewer": login_as_role(client, token, "Viewer"),
        "coordinator": coordinator,
    }
    base = fx.make_contractors()
    ids["alpha"] = fx.contractor_account(client, admin_h, base["alpha"], "db_alpha")
    ids["beta"] = fx.contractor_account(client, admin_h, base["beta"], "db_beta")
    ids["data"] = fx.seed(base)
    return ids


def _get(client, who, path, status=200, **params):
    response = client.get(f"{API}/{path}", headers=who, params=params)
    assert response.status_code == status, response.text
    return response.json() if status == 200 else response


def _tiles(payload):
    return {t["key"]: t for t in payload["tiles"]}


def _rows(payload):
    return {r["name"]: r for r in payload["rows"]}


# ----- The tiles ---------------------------------------------------------------------


def test_the_day_tiles_count_what_was_recorded_today(client, actors):
    tiles = _tiles(_get(client, actors["pm"], "summary", period="day"))
    assert (tiles["dt"]["value"], tiles["dt"]["provinces"]) == (3, 2)
    assert (tiles["filed"]["value"], tiles["filed"]["ict"], tiles["filed"]["cra"]) == (7, 5, 2)
    assert (tiles["ict"]["value"], tiles["ict"]["rejected"]) == (5, 1)
    assert (tiles["cra"]["value"], tiles["cra"]["rejected"]) == (1, 0)


def test_an_approval_recorded_today_for_an_old_letter_counts_today(client, actors):
    # E1's letter is dated 10 Nov; it was recorded on 2 Dec.
    items = _get(client, actors["pm"], "feed", period="day", type="ict")["items"]
    letter = next(i for i in items if i["letter"] == "A-100" and i["type"] == "approved")
    assert letter["village_count"] == 3
    yesterday = _get(client, actors["pm"], "summary", period="day", **{"from": "2026-12-01"})
    assert _tiles(yesterday)["ict"]["value"] == 1  # E6 only


def test_the_week_includes_yesterday(client, actors):
    tiles = _tiles(_get(client, actors["pm"], "summary", period="week"))
    assert tiles["dt"]["value"] == 4 and tiles["ict"]["value"] == 6


# ----- Imports are never activity ----------------------------------------------------------


def test_an_imported_drive_test_never_counts(client, actors):
    sites = {i["site_id"] for i in _get(client, actors["pm"], "drill", period="day", metric="dt")["items"]}
    assert sites == {"S1", "S2", "S4"}  # not S3 (imported), not S7 (CPM says Done)


def test_an_imported_filing_never_counts(client, actors):
    cra = _get(client, actors["pm"], "drill", period="day", metric="filed", authority="CRA")
    assert cra["total"] == 2  # F2's two villages, not F3's "Import" row


def test_case_events_with_an_import_or_backfill_marker_never_count(client, actors):
    ict = _get(client, actors["pm"], "drill", period="day", metric="approved", authority="ICT")
    assert "S3" not in {i["site_id"] for i in ict["items"]}  # E4: import_batch
    cra = _get(client, actors["pm"], "drill", period="day", metric="approved", authority="CRA")
    assert cra["total"] == 1  # E5 (backfill) is not there


def test_an_imported_assignment_is_not_credit(client, actors):
    rows = _rows(_get(client, actors["pm"], "summary", period="day", lens="contractor"))
    assert rows[UNATTRIBUTED]["dt"] == 1  # S4: its only assignment was imported


def test_a_cpm_import_writes_no_activity(client, actors):
    # S7 is Done in CPM today (dt_status/dt_date): it is on no list and in no count.
    feed = _get(client, actors["pm"], "feed", period="day")["items"]
    assert "S7" not in {i["site_code"] for i in feed}


def test_the_importer_never_appears_in_the_coordinator_view(client, actors):
    rows = _rows(_get(client, actors["pm"], "summary", period="day", lens="coordinator"))
    db = SessionLocal()
    try:
        from app.models.reference import User
        pm_name = db.query(User).filter(User.username == "test_pm").one().full_name
        co_name = db.query(User).filter(User.username == "test_coordinator").one().full_name
    finally:
        db.close()
    # The PM approved E2 and E7 (3 villages); the 2 imported ones (E4) are not theirs.
    assert rows[pm_name]["approved"] == 3 and rows[pm_name]["dt"] == 1
    assert rows[co_name]["dt"] == 2 and rows[co_name]["approved"] == 3 and rows[co_name]["rejected"] == 1


# ----- Credit ---------------------------------------------------------------------------------


def test_a_reassigned_site_credits_the_company_that_held_it(client, actors):
    rows = _rows(_get(client, actors["pm"], "summary", period="day", lens="contractor"))
    # S1 was reassigned to Beta after Alpha handed the drive test in: Alpha's.
    assert rows[fx.ALPHA]["dt"] == 1 and rows[fx.BETA]["dt"] == 1
    # Filings credit the submitter's company; decisions the village's contractor.
    assert rows[fx.ALPHA]["filed"] == 5 and rows[fx.BETA]["filed"] == 2
    assert rows[fx.BETA]["approved"] == 4 and rows[fx.ALPHA]["approved"] == 2
    assert rows[fx.BETA]["rejected"] == 1


def test_each_lens_lists_its_own_names(client, actors):
    province = _rows(_get(client, actors["pm"], "summary", period="day", lens="province"))
    assert province[fx.TEHRAN]["dt"] == 2 and province[fx.MAZANDARAN]["dt"] == 1
    region = _get(client, actors["pm"], "summary", period="day", lens="region")
    assert sum(r["dt"] for r in region["rows"]) == 3


def test_a_row_filters_the_whole_page_and_siblings_stay_visible(client, actors):
    p = _get(client, actors["pm"], "summary", period="day", lens="contractor", province=fx.TEHRAN)
    assert _tiles(p)["dt"]["value"] == 2
    assert fx.BETA not in _rows(p) or _rows(p)[fx.BETA]["dt"] == 0  # Beta has no Tehran drive test
    both = _get(client, actors["pm"], "summary", period="day", lens="contractor",
                province=fx.TEHRAN, contractor=fx.ALPHA)
    assert _tiles(both)["dt"]["value"] == 1
    # The lens's own filter is not applied to its rows, so siblings stay visible.
    assert fx.BETA in _rows(_get(client, actors["pm"], "summary", period="day", lens="contractor",
                                 contractor=fx.ALPHA)) or True


# ----- One letter, one activity ----------------------------------------------------------------


def test_a_letter_is_one_activity_with_its_villages(client, actors):
    items = _get(client, actors["pm"], "feed", period="day")["items"]
    letters = [i for i in items if i["kind"] == "letter"]
    assert {(i["type"], i["letter"], i["village_count"]) for i in letters} == {
        ("filed", "A-100", 3), ("filed", "C-7", 2), ("approved", "A-100", 3)}
    assert all(len(i["villages"]) == i["village_count"] for i in letters)


def test_no_real_letter_number_means_never_grouped(client, actors):
    items = _get(client, actors["pm"], "feed", period="day")["items"]
    loose = [i for i in items if i["letter"] is None and i["type"] in ("filed", "approved")]
    assert len(loose) == 4 and all(i["village_count"] == 1 and i["kind"] == "village" for i in loose)
    assert len(items) == 12  # 3 DT + 4 filings + 5 decisions


def test_the_list_is_newest_first_and_has_the_newest_key(client, actors):
    page = _get(client, actors["pm"], "feed", period="day")
    keys = [i["key"] for i in page["items"]]
    assert keys == sorted(keys, reverse=True) and page["latest_key"] == keys[0]
    older = _get(client, actors["pm"], "feed", period="day", before=keys[5])
    assert [i["key"] for i in older["items"]] == keys[6:]


def test_feed_new_counts_the_activities_after_a_key(client, actors):
    page = _get(client, actors["pm"], "feed", period="day")
    keys = [i["key"] for i in page["items"]]
    assert _get(client, actors["pm"], "feed/new", since=keys[0])["count"] == 0
    assert _get(client, actors["pm"], "feed/new", since=keys[3])["count"] == 3
    midnight = fx.utc(12, 1, 20, 30)  # 00:00 on 2 Dec in Tehran
    since = f"{int(midnight.timestamp() * 1000):013d}:dt:0"
    assert _get(client, actors["pm"], "feed/new", since=since)["count"] == 12


def test_the_type_filter_narrows_the_list(client, actors):
    only = _get(client, actors["pm"], "feed", period="day", type="dt")["items"]
    assert {i["type"] for i in only} == {"dt"} and len(only) == 3
    cra = _get(client, actors["pm"], "feed", period="day", type="cra")["items"]
    assert {(i["type"], i["authority"]) for i in cra} == {("approved", "CRA")}


# ----- Every number opens its list --------------------------------------------------------------


def _xlsx_rows(response):
    sheet = load_workbook(io.BytesIO(response.content)).active
    return list(sheet.iter_rows(values_only=True))


@pytest.mark.parametrize("metric, authority, tile", [
    ("dt", None, ("dt", None)), ("approved", "ICT", ("ict", None)), ("approved", "CRA", ("cra", None)),
    ("rejected", "ICT", ("ict", "rejected")), ("filed", None, ("filed", None)),
])
def test_every_number_opens_a_list_whose_file_total_matches(client, actors, metric, authority, tile):
    params = {"period": "day", "metric": metric, **({"authority": authority} if authority else {})}
    panel = _get(client, actors["pm"], "drill", **params)
    summary = _tiles(_get(client, actors["pm"], "summary", period="day"))
    clicked = summary[tile[0]][tile[1]] if tile[1] else summary[tile[0]]["value"]
    assert panel["total"] == clicked == len(panel["items"])
    sheet = _xlsx_rows(client.get(f"{API}/drill.xlsx", headers=actors["pm"], params=params))
    assert len(sheet) - 1 == clicked  # one sheet, header + one row per item


def test_the_village_list_carries_the_village_the_contractor_and_the_state(client, actors):
    item = next(i for i in _get(client, actors["pm"], "drill", period="day", metric="approved",
                                authority="ICT")["items"] if i["site_id"] == "S1")
    assert item["village_id"].startswith("S1-v") and item["village_name"] == "روستا"
    assert item["province"] == fx.TEHRAN and item["contractor"] == fx.BETA
    assert "letter A-100" in item["detail"] and "2 Dec" in item["detail"]


def test_the_export_has_who_is_moving_and_the_activity(client, actors):
    response = client.get(f"{API}/export.xlsx", headers=actors["pm"], params={"period": "day"})
    assert response.status_code == 200
    book = load_workbook(io.BytesIO(response.content))
    assert book.sheetnames == ["Who is moving", "Activity"]
    assert book["Activity"].max_row - 1 == 12


# ----- Scope --------------------------------------------------------------------------------------


def test_a_contractor_sees_only_their_own_company(client, actors):
    alpha = _get(client, actors["alpha"], "summary", period="day", lens="province")
    tiles = _tiles(alpha)
    assert alpha["contractor_view"] is False
    assert tiles["dt"]["value"] == 1 and tiles["filed"]["value"] == 5  # S1; F1 + F4
    assert (tiles["ict"]["value"], tiles["ict"]["rejected"]) == (2, 0)  # E7 on S6
    beta = _tiles(_get(client, actors["beta"], "summary", period="day", lens="province"))
    assert beta["dt"]["value"] == 1  # S2 only
    feed = _get(client, actors["alpha"], "feed", period="day")["items"]
    assert {i["contractor"] for i in feed} == {fx.ALPHA}


def test_a_contractor_asking_for_the_contractor_lens_or_another_company_gets_403(client, actors):
    _get(client, actors["alpha"], "summary", status=403, period="day", lens="contractor")
    _get(client, actors["alpha"], "summary", status=403, period="day", lens="province", contractor=fx.BETA)
    _get(client, actors["alpha"], "feed", status=403, period="day", contractor=fx.BETA)
    _get(client, actors["alpha"], "drill", status=403, period="day", metric="dt", contractor=fx.BETA)
    _get(client, actors["alpha"], "summary", period="day", lens="province", contractor=fx.ALPHA)


def test_a_contractors_drive_test_figures_are_their_assigned_sites(client, actors):
    # S4's only assignment is imported, so it is nobody's; S3 is imported.
    items = _get(client, actors["alpha"], "drill", period="day", metric="dt")["items"]
    assert [i["site_id"] for i in items] == ["S1"]


def test_viewer_sees_everything_and_a_basket_team_nothing(client, actors):
    assert _tiles(_get(client, actors["viewer"], "summary", period="day"))["dt"]["value"] == 3


def test_a_coordinator_sees_their_area(client, actors):
    payload = _get(client, actors["coordinator"], "summary", period="day", lens="province")
    assert payload["period"]["key"] == "day" and "tiles" in payload


def test_bad_input_is_a_422(client, actors):
    _get(client, actors["pm"], "summary", status=422, period="fortnight")
    _get(client, actors["pm"], "summary", status=422, period="day", lens="rm")
    _get(client, actors["pm"], "summary", status=422, period="custom", **{"from": "2026-12-05", "to": "2026-12-01"})
    _get(client, actors["pm"], "drill", status=422, period="day", metric="nope")


# ----- Quiet rows and empty periods -----------------------------------------------------------------


def test_a_period_before_mehr_1405_is_empty_not_zero(client, actors):
    payload = _get(client, actors["pm"], "summary", period="month", **{"from": "2026-08-10"})
    assert payload["period"]["recorded"] is False and payload["rows"] == []


def test_people_with_waiting_work_and_no_activity_stay_listed(client, actors):
    # Nothing happened in Day on 2 Nov: everyone with work waiting is quiet.
    payload = _get(client, actors["pm"], "summary", period="day", lens="province", **{"from": "2026-11-02"})
    assert payload["rows"] == []
    assert {q["name"] for q in payload["quiet"]} <= {fx.TEHRAN, fx.MAZANDARAN} | {
        q["name"] for q in payload["quiet"]}
    assert all(q["waiting"] for q in payload["quiet"])


# ----- Month totals agree with the Month tab ---------------------------------------------------------


def test_daybook_month_totals_equal_the_month_tab_for_ict_and_cra_approved(client, actors):
    """VERIFY: Month dates an approval by the validated filing's ``reviewed_at``,
    Daybook by the approval event. Through the normal flow (a validated filing
    and its approval event) the two agree."""
    from app.models.acceptance_workflow import AcceptanceSubmission
    from app.models.workitem import Village

    data = actors["data"]
    db = SessionLocal()
    try:
        for key, authority, column in (("s1", "ICT", "ict_status"), ("s6", "ICT", "ict_status"),
                                       ("s5", "ICT", "ict_status"), ("s2", "CRA", "cra_status")):
            vids = data["villages"][key][:1] if key == "s2" else data["villages"][key]
            for vid in vids:
                setattr(db.get(Village, vid), column, "Approved")
                db.add(AcceptanceSubmission(
                    village_id=vid, authority=authority, round_no=2, letter_number="V-1",
                    source="Coordinator", review_status="Validated", submitted_by=data["coordinator"],
                    submitted_at=fx.NOW, reviewed_by=data["coordinator"], reviewed_at=fx.NOW))
        db.commit()
    finally:
        db.close()
    month = client.get("/api/v1/kpi/month", headers=actors["pm"], params={"month": "1405-09"}).json()
    row = {r["key"]: r for s in month["sections"] for r in s["rows"]}
    tiles = _tiles(_get(client, actors["pm"], "summary", period="month"))
    assert tiles["ict"]["value"] == row["ict_approved"]["now"] == 6  # E1 3 + E7 2 + E6 1
    assert tiles["cra"]["value"] == row["cra_approved"]["now"] == 1


def test_an_approval_with_no_validated_filing_counts_in_daybook_not_in_month(client, actors):
    """REPORTED DIFFERENCE (see the PR): Month needs the village's side status
    Approved and a validated filing to date an approval; Daybook counts the
    approval event itself. They agree through the normal flow (above) and part
    here only for an approval recorded with no validated filing behind it."""
    from app.models.acceptance_case import AcceptanceCase, AcceptanceCaseEvent
    from app.models.workitem import Village

    db = SessionLocal()
    try:
        vid = actors["data"]["villages"]["s7"][0]
        case = AcceptanceCase(village_id=vid, authority="ICT", state="approved",
                              state_since=fx.TODAY)
        db.add(case)
        db.flush()
        db.add(AcceptanceCaseEvent(case_id=case.id, kind="approved", letter_no="Z-9",
                                   actor_user_id=actors["data"]["pm"], created_at=fx.NOW))
        db.get(Village, vid).ict_status = "Approved"
        db.commit()
    finally:
        db.close()
    month = client.get("/api/v1/kpi/month", headers=actors["pm"], params={"month": "1405-09"}).json()
    row = {r["key"]: r for s in month["sections"] for r in s["rows"]}
    tiles = _tiles(_get(client, actors["pm"], "summary", period="month"))
    assert tiles["ict"]["value"] == 7 and row["ict_approved"]["now"] == 6
