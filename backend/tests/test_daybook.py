"""Insights, Activity (UEP-43b, UEP-78): who did what, on the shared fixture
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
from sqlalchemy import JSON, select  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402
from openpyxl import load_workbook  # noqa: E402

from app.core import access, jalali  # noqa: E402
from app.core.database import SessionLocal  # noqa: E402
from app.models.access import RoleFeatureGrant  # noqa: E402
from app.models.reference import Role  # noqa: E402
from app.services.activity import periods as P  # noqa: E402
from tests import activity_fixture as fx  # noqa: E402
from tests.conftest import create_schema, login_as_role  # noqa: E402

DB_FILE = "/tmp/uep_daybook_pytest.db"
API = "/api/v1/kpi/daybook"
NO_CONTRACTOR, NO_COORDINATOR, NO_PROVINCE = "No contractor", "No coordinator", "No province"
NO_RM = "No regional manager"
METRICS = ("dt", "filed", "ict", "cra")
LENSES = ("contractor", "coordinator", "rm", "province")
MONDAY = {"from": "2026-11-30"}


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
    # Activity is Admin's alone. What the others would see stays tested, for
    # the day Admin > Access gives it to one of them.
    with SessionLocal() as db:
        names = ("PM", "Viewer", "Coordinator", "Contractor")
        for role_id in db.scalars(select(Role.id).where(Role.name.in_(names))):
            db.add(RoleFeatureGrant(role_id=role_id, feature_key="insights_activity", level="view"))
        access.bump_version(db)
        db.commit()
    coordinator_id = next(u["id"] for u in client.get("/api/v1/admin/users", headers=admin_h).json()
                          if u["username"] == "test_coordinator")
    client.put(f"/api/v1/kpi/mapping/links/{coordinator_id}", headers=pm, json={"kpi_person_name": "Amir"})
    ids = {
        "admin": admin_h, "pm": pm, "viewer": login_as_role(client, token, "Viewer"),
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


def _totals(client, who, **params):
    return _get(client, who, "summary", **{"period": "day", **params})["totals"]


def _rows(payload):
    return {r["key"]: r for r in payload["rows"]}


def _table(client, who, lens, **params):
    return _rows(_get(client, who, "summary", **{"period": "day", "lens": lens, **params}))


@pytest.mark.parametrize("lens", LENSES)
def test_admin_sees_everything(client, actors, lens):
    table = _table(client, actors["admin"], lens, period="month")
    assert table and table == _table(client, actors["pm"], lens, period="month")
    _get(client, actors["admin"], "table", lens=lens, period="month")


def _feed(client, who, **params):
    return _get(client, who, "feed", **{"period": "day", **params})


def _whole_list(client, who, **params):
    page = _feed(client, who, **params)
    items = page["items"]
    while page["has_more"]:
        page = _feed(client, who, before=items[-1]["key"], **params)
        items += page["items"]
    return items


def _book(client, who, path, **params):
    response = client.get(f"{API}/{path}", headers=who, params={"period": "day", **params})
    assert response.status_code == 200, response.text
    return load_workbook(io.BytesIO(response.content))


def _coordinator_of(province):
    from app.services.performance.ownership import Ownership

    with SessionLocal() as db:
        return Ownership.load(db).at(province, fx.TODAY).coordinator


@pytest.fixture(scope="module", autouse=True)
def _monday(actors):
    """Monday 30 Nov, on top of the shared fixture: Alpha files S5's village
    for ICT and Beta files it again three hours later; and a drive test is
    confirmed on S8, a site with no province, no contractor and no village."""
    from app.models.acceptance_workflow import AcceptanceSubmission
    from app.models.reference import User
    from app.models.workitem import DriveTest, Site, WorkItem

    with SessionLocal() as db:
        users = {u.username: u.id for u in db.query(User)}
        for name, hour, state in (("db_alpha", 6, "Returned"), ("db_beta", 9, "Pending")):
            db.add(AcceptanceSubmission(
                village_id=actors["data"]["villages"]["s5"][0], authority="ICT", round_no=1, letter_number=f"M-{name}",
                source="Contractor", review_status=state, submitted_by=users[name],
                submitted_at=fx.utc(11, 30, hour)))
        site = Site(site_code="=S8")
        db.add(site)
        db.flush()
        item = WorkItem(site_id=site.id, site_type="A", requested_technology="2G", current_stage="New")
        db.add(item)
        db.flush()
        db.add(DriveTest(work_item_id=item.id, status="Approved", submitted_at=fx.utc(11, 29),
                         coordinator_reviewed_by=users["test_pm"], coordinator_reviewed_at=fx.utc(11, 30, 7),
                         source="app"))
        db.commit()


# ----- The cards ---------------------------------------------------------------------


def test_the_day_cards_count_what_was_recorded_today(client, actors):
    assert _totals(client, actors["pm"]) == {
        "dt": 3, "dt_villages": 6, "filed": 7, "filed_ict": 5, "filed_cra": 2,
        "ict": 5, "ict_rejected": 1, "cra": 1, "cra_rejected": 0}


def test_an_approval_recorded_today_for_an_old_letter_counts_today(client, actors):
    # E1's letter is dated 10 Nov; it was recorded on 2 Dec.
    letter = next(i for i in _feed(client, actors["pm"], type="ict")["items"]
                  if i["letter"] == "A-100" and i["type"] == "approved")
    assert len(letter["villages"]) == 3
    assert _totals(client, actors["pm"], **{"from": "2026-12-01"})["ict"] == 1  # E6 only


def test_the_week_includes_the_days_before(client, actors):
    week = _totals(client, actors["pm"], period="week")
    assert (week["dt"], week["ict"], week["filed"]) == (5, 6, 8)


# ----- Imports are never activity ----------------------------------------------------------


def test_an_import_counts_nothing(client, actors):
    items = _whole_list(client, actors["pm"])
    # S3: an imported drive test and marked case events; S7: Done in CPM only.
    assert {i["site_code"] for i in items if i["type"] == "dt"} == {"S1", "S2", "S4"}
    assert not {"S3", "S7"} & {i["site_code"] for i in items}
    assert "IMP-1" not in {i["letter"] for i in items}  # F3


def test_an_imported_assignment_is_not_credit(client, actors):
    # S4: its only assignment was imported.
    assert _table(client, actors["pm"], "contractor")[NO_CONTRACTOR]["dt"] == 1


# ----- Whose work it is ----------------------------------------------------------------------


def test_a_reassigned_site_credits_the_company_that_held_it(client, actors):
    rows = _table(client, actors["pm"], "contractor")
    # S1 was reassigned to Beta after Alpha handed the drive test in: Alpha's.
    assert rows[fx.ALPHA]["dt"] == 1 and rows[fx.BETA]["dt"] == 1
    # Filings credit the submitter's company; decisions the village's contractor.
    assert rows[fx.ALPHA]["filed"] == 5 and rows[fx.BETA]["filed"] == 2
    assert rows[fx.ALPHA]["ict"] == 2 and (rows[fx.BETA]["ict"], rows[fx.BETA]["cra"]) == (3, 1)


def test_a_contractors_own_filing_counts_for_the_provinces_coordinator(client, actors):
    rows = _table(client, actors["pm"], "coordinator")
    tehran = rows[_coordinator_of(fx.TEHRAN)]
    assert tehran["filed"] >= 3  # F1: Alpha filed the 3 villages of S1 itself
    assert sum(r["filed"] for r in rows.values()) == 7


@pytest.mark.parametrize("lens", LENSES)
def test_everyone_is_listed_also_with_nothing_done(client, actors, lens):
    from app.services import kpi

    with SessionLocal() as db:
        everyone = kpi.lens_options(db, lens)
    rows = _table(client, actors["pm"], lens, **{"from": "2026-11-02"})
    assert sorted(rows) == sorted(everyone)
    assert not any(row[m] for row in rows.values() for m in METRICS)


@pytest.mark.parametrize("lens, nobody", zip(LENSES, (NO_CONTRACTOR, NO_COORDINATOR, NO_RM, NO_PROVINCE), strict=True))
def test_work_without_an_owner_is_the_last_row(client, actors, lens, nobody):
    rows = _get(client, actors["pm"], "summary", period="day", lens=lens, **MONDAY)["rows"]
    assert (rows[-1]["key"], rows[-1]["dt"], rows[-1]["nobody"]) == (nobody, 1, True)


def test_a_village_two_contractors_filed_counts_once_for_the_later_one(client, actors):
    rows = _table(client, actors["pm"], "contractor", **MONDAY)
    assert (rows[fx.ALPHA]["filed"], rows[fx.BETA]["filed"]) == (0, 1)
    assert _totals(client, actors["pm"], **MONDAY)["filed"] == 1
    # Both filings happened, so the open list shows both.
    assert len(_feed(client, actors["pm"], type="filed", **MONDAY)["items"]) == 2
    assert _feed(client, actors["pm"], type="filed", contractor=fx.ALPHA, **MONDAY)["total"] == 0


@pytest.mark.parametrize("who", ["pm", "coordinator", "alpha", "beta"])
@pytest.mark.parametrize("params", [{"period": "day"}, {"period": "day", **MONDAY}, {"period": "week"},
                                    {"period": "month"}], ids=["day", "monday", "week", "month"])
def test_every_table_adds_up_and_every_number_opens_its_list(client, actors, who, params):
    lenses = _get(client, actors[who], "summary", **params)["lenses"]
    for lens in lenses:
        payload = _get(client, actors[who], "summary", lens=lens, **params)
        for metric in METRICS:
            total = payload["totals"][metric]
            assert sum(r[metric] for r in payload["rows"]) == total
            assert _feed(client, actors[who], type=metric, **params)["counts"][metric] == total
            for row in (r for r in payload["rows"] if r[metric]):
                behind = _feed(client, actors[who], type=metric, **{lens: row["key"]}, **params)
                assert behind["counts"][metric] == row[metric] and behind["items"]


def test_the_filter_never_changes_the_cards_or_the_table(client, actors):
    plain = _get(client, actors["pm"], "summary", period="day", lens="province")
    assert _get(client, actors["pm"], "summary", period="day", lens="province", province=fx.TEHRAN, type="dt") == plain


# ----- The page's table (UEP-124) ------------------------------------------------------------

#: The numbers of a row of each tab, and the figure the list's answer holds.
TABS = {
    "all": {"dt": ["dt_villages"], "filed": ["filed"], "ict": ["ict"], "cra": ["cra"],
            "rejected": ["ict_rejected", "cra_rejected"]},
    "dt": {"dt": ["dt_villages", "dt"]},
    "ict": {"filed": ["filed_ict"], "ict": ["ict"], "rejected": ["ict_rejected"]},
    "cra": {"filed": ["filed_cra"], "cra": ["cra"], "rejected": ["cra_rejected"]},
}


@pytest.mark.parametrize("who", ["pm", "coordinator", "alpha"])
@pytest.mark.parametrize("work", TABS)
def test_every_number_of_a_row_opens_what_it_counts(client, actors, who, work):
    params = {"period": "last7", "work": work}
    for lens in _get(client, actors[who], "table", **params)["lenses"]:
        payload = _get(client, actors[who], "table", lens=lens, **params)
        for step, figures in TABS[work].items():
            for figure in figures:
                assert sum(r[figure] for r in payload["rows"]) == payload["totals"][figure]
            for row in payload["rows"]:
                behind = _feed(client, actors[who], **{**params, "step": step, lens: row["key"]})
                assert [behind["counts"][f] for f in figures] == [row[f] for f in figures], (lens, row["key"], step)


def test_a_row_has_its_last_14_days_without_rejections_and_its_last_work(client, actors):
    payload = _get(client, actors["pm"], "table", period="day", lens="contractor")
    assert (len(payload["days"]), payload["days"][-1], payload["period"]["last"]) == (14, "2026-12-02", "2026-12-02")
    alpha, beta = (_rows(payload)[name] for name in (fx.ALPHA, fx.BETA))
    # Alpha today: S1 tested (3 villages), 5 filed, and S6's 2 approved by ICT.
    assert alpha["days"][-1] == 10 and alpha["days"][-3] == 0 and alpha["last"].startswith("2026-12-02T")
    # Beta on Monday: the later of two filings of one village.
    assert beta["days"][-3] == 1
    only_dt = _rows(_get(client, actors["pm"], "table", period="day", work="dt"))[fx.ALPHA]
    assert only_dt["days"][-1] == 3
    early = _get(client, actors["pm"], "table", period="day", **{"from": "2026-09-25"})
    assert early["days"][0] == "2026-09-23" and len(early["days"]) == 3


def test_any_days_can_be_asked_for(client, actors):
    days = {"period": "custom", "from": "2026-11-30", "to": "2026-12-02"}
    table = _get(client, actors["pm"], "table", **days)
    assert table["period"]["label"] == "30 Nov to 2 Dec 2026"
    each = [_get(client, actors["pm"], "table", period="day", **{"from": f"2026-{d}"})["totals"]
            for d in ("11-30", "12-01", "12-02")]
    assert table["totals"]["dt"] == sum(t["dt"] for t in each)
    _get(client, actors["pm"], "table", status=422, period="custom", **{"from": "2026-11-30"})
    _get(client, actors["pm"], "table", status=422, period="custom", **{"from": "2026-12-02", "to": "2026-11-30"})
    _get(client, actors["pm"], "table", status=422, work="nope")
    _get(client, actors["pm"], "feed", status=422, step="nope")


def test_the_files_follow_the_tab_and_the_step(client, actors):
    book = _book(client, actors["pm"], "export.xlsx", work="cra")
    assert [c.value for c in book.worksheets[0][1]] == [
        "Contractor", "Filed at CRA (villages)", "CRA approved (villages)", "CRA rejected (villages)"]
    rows = _lines(_book(client, actors["pm"], "feed.xlsx", work="ict", step="rejected").active)
    assert {r["Activity"] for r in rows} == {"ICT rejected"}


def test_the_table_has_the_scope_of_the_page(client, actors):
    alpha = _get(client, actors["alpha"], "table")
    assert alpha["lenses"] == ["province"]
    _get(client, actors["alpha"], "table", status=403, lens="rm")


# ----- The list -------------------------------------------------------------------------------


def test_a_letter_is_one_activity_with_its_villages(client, actors):
    items = _feed(client, actors["pm"])["items"]
    assert {(i["type"], i["letter"], len(i["villages"])) for i in items if len(i["villages"]) > 1 and i["letter"]} == {
        ("filed", "A-100", 3), ("filed", "C-7", 2), ("approved", "A-100", 3)}


def test_no_real_letter_number_means_never_grouped(client, actors):
    page = _feed(client, actors["pm"])
    loose = [i for i in page["items"] if i["letter"] is None and i["type"] in ("filed", "approved")]
    assert len(loose) == 4 and all(len(i["villages"]) == 1 for i in loose)
    assert page["total"] == len(page["items"]) == 12  # 3 DT + 4 filings + 5 decisions


def test_an_activity_names_its_site_its_villages_and_who_recorded_it(client, actors):
    item = next(i for i in _feed(client, actors["pm"])["items"] if i["letter"] == "C-7" and i["type"] == "filed")
    assert (item["contractor"], item["province"]) == (fx.BETA, "Mazandaran") and item["by"]
    assert item["villages"][0] == {"id": actors["data"]["villages"]["s2"][0], "code": "S2-v0",
                                   "work_item_id": actors["data"]["sites"]["s2"]}


def test_the_list_is_newest_first_and_goes_on(client, actors):
    page = _feed(client, actors["pm"])
    keys = [i["key"] for i in page["items"]]
    assert keys == sorted(keys, reverse=True) and page["latest_key"] == keys[0]
    assert [i["key"] for i in _feed(client, actors["pm"], before=keys[5])["items"]] == keys[6:]


def test_feed_new_counts_the_activities_after_a_key(client, actors):
    keys = [i["key"] for i in _feed(client, actors["pm"])["items"]]
    new = lambda **params: _get(client, actors["pm"], "feed/new", **params)["count"]  # noqa: E731
    assert new(since=keys[0]) == 0 and new(since=keys[3]) == 3
    assert new(since=keys[3], period="month") == 3
    midnight = f"{int(fx.utc(12, 1, 20, 30).timestamp() * 1000):013d}::0"  # 00:00 on 2 Dec in Tehran
    assert new(since=midnight) == 12 and new(since=midnight, type="dt") == 3


def test_an_empty_list_still_knows_where_new_work_starts(client, actors):
    empty = _feed(client, actors["pm"], contractor="Nobody Ltd")
    assert empty["items"] == [] and empty["latest_key"]
    assert _get(client, actors["pm"], "feed/new", since=empty["latest_key"])["count"] == 12


def test_an_approval_filter_brings_the_rejections_along(client, actors):
    page = _feed(client, actors["pm"], type="ict")
    assert {i["type"] for i in page["items"]} == {"approved", "rejected"}
    assert (page["counts"]["ict"], page["counts"]["ict_rejected"]) == (5, 1)


# ----- Excel ----------------------------------------------------------------------------------


def _lines(sheet):
    header, *rows = sheet.iter_rows(values_only=True)
    return [dict(zip(header, row, strict=True)) for row in rows]


def test_the_page_file_has_every_grouping_and_every_village(client, actors):
    book = _book(client, actors["pm"], "export.xlsx")
    assert book.sheetnames == ["Contractors", "Coordinators", "Regional managers", "Provinces", "Activity by village"]
    for sheet in book.worksheets[:4]:
        assert sheet["A1"].fill.fgColor.rgb.endswith("FFCC00") and sheet.freeze_panes == "B2"
        *rows, total = sheet.iter_rows(min_row=2, values_only=True)
        assert total == ("Total", 6, 3, 5, 5, 1, 2, 1, 0)
        assert tuple(sum(column) for column in list(zip(*rows, strict=True))[1:]) == total[1:]
        assert sheet.auto_filter.ref == f"A1:I{len(rows) + 1}"  # not the total
    assert book["Activity by village"].auto_filter.ref == "A1:K21"


@pytest.mark.parametrize("params", [{}, {"type": "ict"}, {"contractor": fx.ALPHA}, {"period": "month"},
                                    {"type": "filed", "province": fx.TEHRAN, "period": "week"}])
def test_the_list_file_has_one_row_per_village_of_the_list(client, actors, params):
    rows = _lines(_book(client, actors["pm"], "feed.xlsx", **params).active)
    items = _whole_list(client, actors["pm"], **params)
    assert len(rows) == sum(max(len(i["villages"]), 1) for i in items)


def test_a_village_row_says_everything_and_stays_without_an_id(client, actors):
    rows = _lines(_book(client, actors["pm"], "feed.xlsx", **MONDAY).active)
    filed = rows[0]
    assert str(filed["Date"].date()) == "2026-11-30" and filed["Time"] == "12:30"
    assert (filed["Activity"], filed["Village ID"], filed["Site ID"], filed["Letter"]) == (
        "ICT filed", "S5-v0", "S5", "M-db_beta")
    assert (filed["Contractor"], filed["Province"]) == (fx.BETA, "Tehran")
    bare = next(r for r in rows if r["Activity"] == "Drive-tested")
    assert (bare["Village ID"], bare["Village name"], bare["Province"]) == (None, None, NO_PROVINCE)
    assert bare["Site ID"] == "'=S8"  # never a formula


# ----- Scope --------------------------------------------------------------------------------------


def test_a_contractor_sees_only_their_own_company_by_province(client, actors):
    alpha = _get(client, actors["alpha"], "summary", period="day")
    assert (alpha["lens"], alpha["lenses"]) == ("province", ["province"])
    assert {r["label"] for r in alpha["rows"]} == {"Tehran", "Mazandaran"}
    totals = alpha["totals"]
    assert (totals["dt"], totals["filed"], totals["ict"]) == (1, 5, 2)  # S1; F1 + F4; E7
    assert {i["contractor"] for i in _feed(client, actors["alpha"])["items"]} == {fx.ALPHA}
    # Its own filing stays its own work, also when another company filed later.
    assert _totals(client, actors["alpha"], **MONDAY)["filed"] == 1
    book = _book(client, actors["alpha"], "export.xlsx")
    assert book.sheetnames == ["Provinces", "Activity by village"]
    assert "Coordinator" not in _lines(book["Activity by village"])[0]


def test_a_contractor_asking_for_anyone_else_gets_403(client, actors):
    for path in ("summary", "feed", "feed.xlsx", "export.xlsx"):
        _get(client, actors["alpha"], path, status=403, period="day", contractor=fx.BETA)
        for lens in ("contractor", "coordinator"):
            _get(client, actors["alpha"], path, status=403, period="day", lens=lens)
    _get(client, actors["alpha"], "summary", period="day", contractor=fx.ALPHA)


def test_a_coordinator_sees_their_own_provinces(client, actors):
    payload = _get(client, actors["coordinator"], "summary", period="day", lens="province")
    mine = {r["key"] for r in payload["rows"]}
    everyone = _table(client, actors["pm"], "province")
    assert mine and mine < set(everyone)
    assert payload["totals"]["dt"] == sum(everyone[p]["dt"] for p in mine)
    outside = next(p for p in everyone if p not in mine and p != NO_PROVINCE)
    _get(client, actors["coordinator"], "feed", status=403, period="day", province=outside)


def test_viewer_sees_everything_and_a_basket_team_nothing(client, actors):
    assert _totals(client, actors["viewer"])["dt"] == 3
    team = login_as_role(client, actors["admin"]["Authorization"].split()[1], "CpgPower")
    for path in ("summary", "feed", "feed.xlsx", "export.xlsx"):
        _get(client, team, path, status=403, period="day")


def test_the_files_need_the_exports_permission(client, actors, monkeypatch):
    from app.core import access

    monkeypatch.setattr(access, "has", lambda _user, feature, *_: feature != access.Feature.EXPORTS)
    for path in ("feed.xlsx", "export.xlsx"):
        _get(client, actors["pm"], path, status=403, period="day")


def test_bad_input_is_a_422(client, actors):
    _get(client, actors["pm"], "summary", status=422, period="year")
    _get(client, actors["pm"], "summary", status=422, period="custom")
    _get(client, actors["pm"], "summary", status=422, period="day", lens="region")
    _get(client, actors["pm"], "feed", status=422, period="day", type="nope")


def test_a_date_out_of_range_shows_the_nearest_period(client, actors):
    early = _get(client, actors["pm"], "summary", period="month", **{"from": "2026-08-10"})["period"]
    assert (early["label"], early["prev"]) == ("Mehr 1405", None)
    late = _get(client, actors["pm"], "summary", period="day", **{"from": "2027-01-01"})["period"]
    assert (late["from"], late["current"]) == ("2026-12-02", True)


# ----- Month totals agree with the Month tab ---------------------------------------------------------


def test_activity_month_totals_equal_the_month_tab_for_ict_and_cra_approved(client, actors):
    """VERIFY: Month dates an approval by the validated filing's ``reviewed_at``,
    Activity by the approval event. Through the normal flow (a validated filing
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
    totals = _totals(client, actors["pm"], period="month")
    assert totals["ict"] == row["ict_approved"]["now"] == 6  # E1 3 + E7 2 + E6 1
    assert totals["cra"] == row["cra_approved"]["now"] == 1


def test_an_approval_with_no_validated_filing_counts_in_activity_not_in_month(client, actors):
    """REPORTED DIFFERENCE (see the PR): Month needs the village's side status
    Approved and a validated filing to date an approval; Activity counts the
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
    totals = _totals(client, actors["pm"], period="month")
    assert totals["ict"] == 7 and row["ict_approved"]["now"] == 6
