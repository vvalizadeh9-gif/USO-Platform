"""UEP-92: the Budget page's rules, its four Excel sources and its access.

* the rules: price book by day, a year that is over, back and forward, the new
  price, and that every year and province adds up;
* each source: template, a good file, every refusal, every warning;
* a file goes in, is used, is taken out, and the one before it is back;
* only people who see all Iran open the page.
"""
import io
import os
import sys
from datetime import date

import pytest

DB_PATH = "/tmp/uep_budget_pytest.db"
os.environ["DATABASE_URL"] = f"sqlite:///{DB_PATH}"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402
from openpyxl import Workbook, load_workbook  # noqa: E402

from app.core import jalali  # noqa: E402
from app.services import cpm_columns, cpm_template  # noqa: E402
from app.services.budget import calc, sources as S  # noqa: E402
from tests.conftest import create_schema  # noqa: E402

API = "/api/v1/budget"
TODAY = date(2026, 12, 24)
BN = 10**9


# --------------------------------------------------------------------------
# The rules
# --------------------------------------------------------------------------
def job(id_, when, month=1, price=10, extra=0, **more):
    on_air = jalali.from_shamsi_date(when, month, 1)
    return calc.Job(**{**dict(id=id_, site_type="new site", technology="4G", villages=1, province="Fars", assigned=on_air,
                              on_air=on_air, assigned_year=when, year=when, extra=extra, price=price), **more})


def balances(jobs, rows, homes):
    """Nothing is lost: what the years pay and what waits is the first cost and the price rises."""
    assert sum(r["used"] for r in rows) + rows[-1]["next"] == sum(j.due for j in jobs) + sum(r["raised"] for r in rows)
    for r in rows:
        assert r["used"] <= r["budget"] and r["left"] == r["budget"] - r["used"]
    assert sum(cost for _, cost in homes.values()) == sum(r["used"] for r in rows)


def test_what_does_not_fit_goes_back_first_and_then_forward():
    jobs = [job(1, 1401, price=4), job(2, 1402, 1, price=10), job(3, 1402, 2, price=5), job(4, 1402, 3, price=7)]
    rows, homes = calc.fill(jobs, {1401: 10, 1402: 12, 1403: 9}, [1401, 1402, 1403], None)
    # Job 2 fills 1402; job 3 fits in what 1401 has left; job 4 waits for 1403.
    assert {i: home[0] for i, home in homes.items()} == {1: 1401, 2: 1402, 3: 1401, 4: 1403}
    assert (rows[0]["took_back"], rows[1]["sent_back"], rows[1]["next"], rows[2]["came_in"]) == (5, 5, 7, 7)
    balances(jobs, rows, homes)


def test_a_moved_job_takes_the_new_price_and_never_a_lower_one():
    jobs = [job(1, 1401, 1, price=10), job(2, 1401, 2, price=8, extra=1), job(3, 1401, 3, price=8)]
    new = {2: 12, 3: 5}
    rows, homes = calc.fill(jobs, {1401: 10, 1402: 50}, [1401, 1402], lambda j, year: new[j.id])
    assert homes == {1: (1401, 10), 2: (1402, 13), 3: (1402, 8)}
    assert rows[1]["raised"] == 4
    balances(jobs, rows, homes)
    rows, homes = calc.fill(jobs, {1401: 10, 1402: 50}, [1401, 1402], None)
    assert homes[2] == (1402, 9) and rows[1]["raised"] == 0


def test_a_job_can_wait_for_years_and_past_the_last_one():
    jobs = [job(1, 1401, price=20), job(2, 1401, 2, price=30)]
    rows, homes = calc.fill(jobs, {1401: 5, 1402: 5, 1403: 20}, [1401, 1402, 1403], None)
    assert homes == {1: (1403, 20)}
    assert [r["next"] for r in rows] == [50, 50, 30] and rows[2]["came_used"] == 20
    balances(jobs, rows, homes)


def test_the_same_day_is_settled_by_the_older_job():
    jobs = [job(9, 1401, price=6), job(4, 1401, price=6)]
    _, homes = calc.fill(jobs, {1401: 6, 1402: 6}, [1401, 1402], None)
    assert homes[4][0] == 1401 and homes[9][0] == 1402


def test_the_price_book_changes_in_the_middle_of_a_year():
    book = calc.PriceBook([(314, date(2021, 2, 14), "new site", "4G", (1, 2, 3)), (336, date(2022, 7, 31), "new site", "4G", (4, 5, 6))])
    j = job(1, 1401)
    assert book.price(j, date(2022, 7, 30)) == 1 and book.price(j, date(2022, 7, 31)) == 4
    j.villages = 7
    assert book.price(j, date(2023, 1, 1)) == 6
    assert book.price(j, date(2019, 1, 1)) == 3  # before the first book: the first
    j.technology = "2G"
    assert book.price(j, date(2023, 1, 1)) is None and book.price(j, None) is None


def test_every_step_adds_up_over_years_and_provinces():
    jobs = [job(1, 1401, price=10, extra=2, tested=True, accepted=True, depreciated=True),
            job(2, 1401, 2, price=10, tested=True, accepted=True, depreciated=True, listed=11, extra=4, province="Yazd"),
            job(3, 1402, price=10), job(4, 1402, price=9, year=None, on_air=None, province="Yazd")]
    years = [1401, 1402]
    _, homes = calc.fill(jobs, {1401: 30, 1402: 30}, years, None)
    steps, provinces = calc.summarise(jobs, homes, years)
    assert {k: steps["total"][k] for k in calc.STEPS} == {"asg": 45, "air": 36, "dt": 26, "ok": 26, "dep": 23}
    assert steps["total"]["extra"] == {"asg": 6, "air": 6, "dt": 6, "ok": 6, "dep": 3}
    assert [y["asg"] for y in steps["years"]] == [26, 19]  # assigned by assignment, on air or not
    for key in calc.STEPS:
        assert sum(p["total"][key] for p in provinces.values()) == steps["total"][key]
        for i in range(2):
            assert sum(p["years"][i][key] for p in provinces.values()) == steps["years"][i][key]


# --------------------------------------------------------------------------
# Files
# --------------------------------------------------------------------------
def xlsx(headers, *rows, sheet="Data") -> bytes:
    book = Workbook()
    book.active.title = sheet
    for line in (headers, *rows):
        book.active.append(line)
    out = io.BytesIO()
    book.save(out)
    return out.getvalue()


def headers_of(key):
    return [c.header for c in S.SOURCES[key].columns]


def allocated(*rows):
    return xlsx(headers_of("allocated"), *rows)


def price(resolution=314, start="1399/11/26", kind="New Site", tech="4G", one=10 * BN, two=12 * BN, three=14 * BN):
    return [resolution, start, kind, tech, one, two, three]


def prices(*rows):
    return xlsx(headers_of("prices"), *(rows or [price()]))


def problems(content):
    return [(p.row, p.column, p.message) for p in S.read(content, TODAY).problems]


@pytest.mark.parametrize("key", S.SOURCES)
def test_a_template_reads_back_as_its_own_source(key):
    source = S.SOURCES[key]
    book = load_workbook(io.BytesIO(S.build_template(source, [])))
    assert book.sheetnames == ["How to fill", "Data", "Lists"] and book["Lists"].sheet_state == "hidden"
    assert [c.value for c in book["Data"][1]] == headers_of(key)
    assert S.recognise(headers_of(key)) is source
    with pytest.raises(S.FileRefused, match="no rows"):
        S.read(S.build_template(source, []), TODAY)


def test_a_filled_template_comes_back_the_same():
    rows = [{"resolution": 314, "valid_from": "2021-02-14", "site_type": "New Site", "technology": "2G/4G",
             "price_1": 1, "price_2": 2, "price_3": 3}]
    assert S.read(S.build_template(S.SOURCES["prices"], rows), TODAY).rows == rows


def test_cells_are_read_the_way_people_type_them():
    read = S.read(xlsx(["  extra COST (rial)", "Site ID", "Site type", "PO date"], ["۱۲,۵۰۰", "E1", "new-site", "1405/07/23"]), TODAY)
    assert read.source.key == "extra" and not read.problems
    assert read.rows[0] | {"amount": 12500, "site_type": "New Site", "po_date": "2026-10-15", "po_number": None} == read.rows[0]


def test_wrong_cells_are_named_by_row_and_column():
    assert problems(allocated([1401, -5], ["x", 5], [99, 5], [1402, None])) == [
        (2, "Allocated budget (rial)", "The number is below zero"), (3, "Year", "x is not a number"),
        (4, "Year", "99 is not a Shamsi year"), (5, "Allocated budget (rial)", "This cell is empty")]
    assert [m for _, _, m in problems(prices(price(kind="Tower"), price(tech="6G"), price(start="1399/13/01")))] == [
        "Tower is not one of: New Site, Repeater, Add Tech, Optimization", "6G is not a technology UEP knows",
        "1399/13/01 is not a real date"]


def test_a_row_that_is_there_twice_is_refused():
    assert problems(allocated([1401, 5], [1401, 6])) == [(3, "", "The same as row 2")]
    assert problems(prices(price(tech="4G/2G"), price(tech="2G4G"))) == [(3, "", "The same as row 2")]
    assert problems(prices(price(), price(tech="2G", start="1400/01/01"))) == [
        (3, "Valid from", "Resolution 314 starts on another day in row 2")]
    assert problems(prices(price(), price(resolution=336))) == [
        (2, "Valid from", "Two resolutions start on this day"), (3, "Valid from", "Two resolutions start on this day")]
    head = ["Site ID", "Extra cost (rial)", "PO number", "PO line"]
    assert problems(xlsx(head, ["E1", 5, "P1", 1], ["E2", 5, "P1", 1])) == [(3, "", "The same as row 2")]
    assert not problems(xlsx(head, ["E1", 5, "P1", 1], ["E1", 5, "P1", 2], ["E1", 5, None, None], ["E1", 5, None, None]))


def test_a_file_that_is_not_ours_says_what_is_missing():
    with pytest.raises(S.FileRefused, match="Extra costs: the column Site ID is missing"):
        S.read(xlsx(["Extra cost (rial)"], [5]), TODAY)
    with pytest.raises(S.FileRefused, match="not one of the budget files"):
        S.read(xlsx(["Name"], ["x"]), TODAY)
    with pytest.raises(S.FileRefused, match="could not be read"):
        S.read(b"PK nothing", TODAY)


def test_the_cpm_template_has_every_column_the_import_reads():
    sheet = load_workbook(io.BytesIO(cpm_template.build()))[cpm_columns.SHEET_NAME]
    header = [c.value for c in sheet[cpm_columns.HEADER_ROW + 1]]
    assert cpm_columns.find_header_mismatches(header) == []
    assert set(cpm_columns.HEADERS) == set(cpm_columns.COL) | set(cpm_columns.COL_HISTORY)


# --------------------------------------------------------------------------
# The page and its files, through the API
# --------------------------------------------------------------------------
@pytest.fixture(scope="module")
def world():
    if os.path.exists(DB_PATH):
        os.remove(DB_PATH)
    create_schema()
    from app.core.bootstrap import init_db

    init_db()
    from app.core import user_status
    from app.core.database import SessionLocal
    from app.core.security import create_access_token
    from app.main import app
    from app.models.reference import Province, Role, User
    from app.models.workitem import Site, Village, WorkItem

    db = SessionLocal()
    roles = {r.name: r for r in db.query(Role)}
    fars, yazd = db.query(Province).order_by(Province.id).limit(2)

    def site(code, province, day, villages, *, approved=False, stage=cpm_columns.STAGE_PERM_ONAIR, dt="Done"):
        s = Site(site_code=code, province_id=province.id)
        db.add(s)
        db.flush()
        when = jalali.parse_shamsi(day)
        w = WorkItem(site_id=s.id, site_type="New Site", requested_technology="4G", dt_status=dt, last_stage=stage,
                     launch_date_gregorian=when, referral_date_gregorian=when, current_stage="New")
        db.add(w)
        db.flush()
        status = "Approved" if approved else "NotFiled"
        db.add_all(Village(work_item_id=w.id, village_code=f"{code}-{n}", target_classification="هدف",
                           ict_status=status, cra_status=status) for n in range(villages))

    site("B1", fars, "1401/02/01", 1, approved=True)
    site("B2", fars, "1401/03/01", 2)
    site("B3", yazd, "1402/01/05", 1, approved=True, dt=None)
    site("B4", yazd, "1402/01/05", 1, stage="طراحی", dt=None)

    def user(name, role, **more):
        u = User(username=name, password_hash="x", first_name=name, family_name="T", role_id=roles[role].id,
                 status=user_status.ACTIVE, **more)
        db.add(u)
        db.flush()
        return {"Authorization": f"Bearer {create_access_token(u.id, {'ver': u.token_version})}"}

    headers = {"pm": user("bu_pm", "PM", sees_all_provinces=True), "viewer": user("bu_viewer", "Viewer", sees_all_provinces=True),
               "local": user("bu_local", "PM", sees_all_provinces=False), "admin": user("bu_admin", "Admin", sees_all_provinces=True)}
    db.commit()
    out = {"client": TestClient(app), "h": headers, "provinces": (fars.name, yazd.name), "Session": SessionLocal}
    db.close()
    return out


def send(world, path, content, who="pm", name="f.xlsx", **fields):
    return world["client"].post(f"{API}{path}", headers=world["h"][who], files={"file": (name, content)}, data=fields)


def get(world, path="", who="pm", **params):
    return world["client"].get(f"{API}{path}", headers=world["h"][who], params=params)


def bring(world, content):
    seen = send(world, "/sources/preview", content)
    assert seen.status_code == 200, seen.text
    done = send(world, "/sources/commit", content, digest=seen.json()["digest"])
    assert done.status_code == 200, done.text
    return {**seen.json(), "id": done.json()["id"]}


EXTRA = ["Site ID", "Extra cost (rial)"]
LISTED = ["Site ID", "Site type", "Depreciated amount (rial)"]


@pytest.fixture(scope="module")
def filled(world):
    """The four files, brought in once, in the order a person would."""
    assert get(world).json() == {"ready": False, "missing": ["Allocated budget", "Price book"]}
    assert get(world, "/export.xlsx").status_code == 409
    first = {"allocated": bring(world, allocated([1401, 20 * BN], [1402, 30 * BN]))}
    assert get(world).json()["missing"] == ["Price book"]
    first["prices"] = bring(world, prices())
    first["extra"] = bring(world, xlsx(EXTRA, ["b1", 1 * BN], ["B1", 2 * BN], ["B4", 5 * BN], ["ZZ", 1 * BN]))
    first["depreciated"] = bring(world, xlsx(LISTED, ["B1", "New Site", None], ["B2", "New Site", None], ["ZZ", "New Site", 5]))
    return first


def test_the_files_say_what_they_bring_and_what_needs_a_look(filled):
    assert filled["allocated"]["after"] == "2 years, 0.1 T" and filled["allocated"]["new"] == 2
    assert filled["prices"]["after"] == "1 resolution, 1 price row" and filled["prices"]["warnings"] == []
    assert "1 site not in UEP: ZZ." in filled["extra"]["warnings"][0]
    warnings = " ".join(filled["depreciated"]["warnings"])
    assert "1 site not in UEP: ZZ." in warnings and "1 site on the list, but not accepted in UEP: B2 New Site" in warnings


def test_the_page_adds_up(world, filled):
    data = get(world).json()
    assert data["ready"] and data["years"] == [1401, 1402] and data["current_year"] == jalali.current_shamsi_period()[0]
    total = data["steps"]["total"]
    # B1 10 + 3 extra, B2 12 (two villages), B3 10; B4 is assigned and not on air.
    assert {k: total[k] for k in calc.STEPS} == {"asg": 45, "air": 35, "dt": 25, "ok": 23, "dep": 13}
    assert total["extra"]["air"] == 3 and total["jobs"] == 3
    first, second = data["rows"]
    assert (first["used"], first["next"], second["came_in"], second["used"]) == (13, 12, 12, 22)
    fars, yazd = world["provinces"]
    assert data["provinces"][fars]["total"]["air"] == 25 and data["provinces"][yazd]["total"]["air"] == 10
    assert data["to_check"] == [{"what": "Extra cost without a site on air", "count": 2, "amount": 6}]
    assert get(world, price_date="assigned", moved="same").status_code == 200
    assert get(world, price_date="never").status_code == 422


def test_the_export_has_the_same_numbers(world, filled):
    r = get(world, "/export.xlsx")
    book = load_workbook(io.BytesIO(r.content))
    assert book.sheetnames == ["Years", "Provinces", "Sites", "To check"]
    assert [c.value for c in book["Years"][2]][:2] == [1401, 20 * BN]
    assert book["Sites"].max_row == 5


def test_a_new_file_takes_the_place_of_the_old_one_until_it_is_taken_out(world, filled):
    seen = bring(world, allocated([1401, 200 * BN], [1403, 1 * BN]))
    assert (seen["new"], seen["changed"], seen["removed"], seen["before"]) == (1, 1, 1, "2 years, 0.1 T")
    assert "10 times" in seen["warnings"][0]
    assert get(world).json()["years"] == [1401, 1402, 1403]
    listing = {s["source"]: s for s in get(world, "/sources").json()}
    assert listing["allocated"]["current"]["id"] == seen["id"] and len(listing["allocated"]["files"]) == 2
    out = world["client"].post(f"{API}/files/{seen['id']}/take-out", headers=world["h"]["pm"])
    assert out.status_code == 204
    assert get(world).json()["years"] == [1401, 1402]
    assert world["client"].post(f"{API}/files/{seen['id']}/take-out", headers=world["h"]["pm"]).status_code == 409
    listing = {s["source"]: s for s in get(world, "/sources").json()}
    assert listing["allocated"]["current"]["id"] == filled["allocated"]["id"]
    assert load_workbook(io.BytesIO(get(world, f"/files/{seen['id']}").content))["Data"]["A2"].value == 1401


def test_a_downloaded_file_changes_nothing_when_it_comes_back(world, filled):
    for key in S.SOURCES:
        content = get(world, f"/sources/{key}/template.xlsx", current=1).content
        seen = send(world, "/sources/preview", content).json()
        assert (seen["source"], seen["new"], seen["changed"], seen["removed"], seen["error_count"]) == (key, 0, 0, 0, 0)


def test_toman_in_place_of_rial_and_falling_prices_are_pointed_out(world):
    two = prices(price(), price(resolution=336, start="1401/05/09", one=1 * BN, two=1 * BN, three=BN // 2))
    text = " ".join(send(world, "/sources/preview", two).json()["warnings"])
    assert "resolution 336" in text and "More villages cost less than fewer: 336 New Site 4G" in text


def test_a_file_with_errors_or_another_file_is_not_saved(world):
    bad = allocated([1401, -5])
    seen = send(world, "/sources/preview", bad).json()
    assert seen["error_count"] == 1 and seen["errors"][0]["row"] == 2 and seen["after"] is None
    assert send(world, "/sources/commit", bad, digest=seen["digest"]).status_code == 400
    assert load_workbook(io.BytesIO(send(world, "/sources/errors.xlsx", bad).content)).active["A2"].value == 2
    assert send(world, "/sources/commit", allocated([1401, 5]), digest=seen["digest"]).status_code == 409
    assert send(world, "/sources/preview", b"x", name="f.xls").status_code == 400
    assert send(world, "/sources/preview", b"not a zip").status_code == 400


def test_the_one_upload_place_knows_the_budget_files(world):
    r = world["client"].post("/api/v1/admin/files/recognise", headers=world["h"]["pm"], files={"file": ("a.xlsx", prices())})
    assert r.json() == {"kind": "budget"}
    r = world["client"].get("/api/v1/admin/cpm/template.xlsx", headers=world["h"]["admin"])
    assert r.status_code == 200 and "UEP_CPM_template.xlsx" in r.headers["content-disposition"]


def test_only_people_who_see_all_iran_open_the_page(world):
    assert get(world, who="viewer").status_code == 403
    assert get(world, "/sources", who="viewer").status_code == 403
    assert send(world, "/sources/preview", prices(), who="viewer").status_code == 403
    assert get(world, who="local").status_code == 403
    assert get(world, "/export.xlsx", who="local").status_code == 403
    from app.models.reference import Role
    from app.services import access_admin

    with world["Session"]() as db:
        role = db.query(Role).filter_by(name="RegionalManager").one()
        with pytest.raises(access_admin.AccessRuleError, match="all provinces"):
            access_admin.validate_role(db, role, {"insights_budget": "view"}, "provinces")
        access_admin.validate_role(db, role, {"insights_budget": "view"}, "all")


def test_every_change_of_a_file_is_in_the_audit_log(world, filled):
    from app.models.acceptance import AuditLog

    with world["Session"]() as db:
        actions = [a for (a,) in db.query(AuditLog.action).filter(AuditLog.module == "budget")]
    assert actions.count("budget.file_added") >= 4 and "budget.file_taken_out" in actions
