"""The redesigned Acceptance dashboard (UEP-46): the essentials only.

* Every stream counts in villages and sites, and approved + waiting +
  rejected = DT done in both units (sites follow their worst village).
* The Fully accepted splits and the rejection reasons sum to their group.
* The province and contractor filters narrow; a province hides the plans.
* A past year rebuilds DT done / approved from dates and flags the split.
* The drill panel's sections add up to the selection.
* The panel, its village list and the Excel file hold the same villages for
  every figure and filter, one row per village (UEP-75).

Run with:  cd backend && pytest tests/test_acceptance_dashboard.py -q
"""
import os
import sys

import pytest

os.environ["DATABASE_URL"] = "sqlite:////tmp/uep_acc_dashboard_pytest.db"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON  # noqa: E402

_pg.JSONB = JSON

import io  # noqa: E402
from datetime import date, timedelta  # noqa: E402

from fastapi.testclient import TestClient  # noqa: E402
from openpyxl import load_workbook  # noqa: E402

from app.core import count_cache, jalali  # noqa: E402
from app.core.database import SessionLocal  # noqa: E402
from tests.conftest import create_schema, login_form  # noqa: E402

URL = "/api/v1/acceptance/dashboard"
ONAIR = "راه_اندازی_دائم"
OLD = date(2021, 6, 1)  # Khordad 1400


@pytest.fixture(scope="module")
def client():
    if os.path.exists("/tmp/uep_acc_dashboard_pytest.db"):
        os.remove("/tmp/uep_acc_dashboard_pytest.db")
    create_schema()
    from app.main import app

    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="module")
def world(client):
    """Four DT-done sites, six villages, every state in every stream.

    S1 (Kerman, Alfa): A1 fully accepted in 1400; A2 ICT ok, CRA not filed.
    S2 (Kerman, Alfa): B1 rejected by ICT ("Bad signal"), CRA ok.
    S3 (Yazd, Beta):   C1 nothing filed; C2 ICT in review.
    S4 (Yazd, Beta):   D1 rejected by both, no case.
    S5 (Yazd):         on air, drive test not done.
    """
    from app.models.acceptance import Acceptance
    from app.models.acceptance_case import AcceptanceCase, AcceptanceRejectionCategory
    from app.models.reference import Contractor, Province
    from app.models.workitem import Site, Village, WorkItem

    r = client.post("/api/v1/auth/login", data=login_form(client))
    admin = {"Authorization": f"Bearer {r.cookies['uep_session']}"}
    db = SessionLocal()
    alfa = Contractor(name="Alfa", type="drive_test", active=True)
    beta = Contractor(name="Beta", type="drive_test", active=True)
    kerman, yazd = Province(name="Kerman"), Province(name="Yazd")
    cat = AcceptanceRejectionCategory(code="signal", label="Bad signal", basket_role="Contractor")
    db.add_all([alfa, beta, kerman, yazd, cat])
    db.flush()

    def site(code, province, contractor, villages, dt="Done"):
        s = Site(site_code=code, province_id=province.id)
        db.add(s)
        db.flush()
        wi = WorkItem(site_id=s.id, site_type="A", last_stage=ONAIR, current_stage="New",
                      dt_status=dt, dt_date_gregorian=OLD, requested_technology="2G",
                      dt_sc_contractor_id=contractor.id if contractor else None)
        db.add(wi)
        db.flush()
        out = []
        for code_, (ict, cra, ict_s, cra_s) in villages.items():
            v = Village(work_item_id=wi.id, village_code=code_, target_classification="هدف",
                        ict_status=ict_s, cra_status=cra_s)
            db.add(v)
            db.flush()
            db.add(Acceptance(village_id=v.id, technology="2G", ict_status=ict, cra_status=cra,
                              ict_date=OLD if ict != "Pending" else None,
                              cra_date=OLD if cra != "Pending" else None))
            out.append(v)
        return out

    site("S1", kerman, alfa, {"A1": ("Approved", "Approved", "Approved", "Approved"),
                              "A2": ("Approved", "Pending", "Approved", "NotFiled")})
    (b1,) = site("S2", kerman, alfa, {"B1": ("Rejected", "Approved", "Rejected", "Approved")})
    site("S3", yazd, beta, {"C1": ("Pending", "Pending", "NotFiled", "NotFiled"),
                            "C2": ("Pending", "Pending", "Pending", "NotFiled")})
    site("S4", yazd, beta, {"D1": ("Rejected", "Rejected", "Rejected", "Rejected")})
    site("S5", yazd, None, {"E1": ("Pending", "Pending", "NotFiled", "NotFiled")}, dt=None)
    db.add(AcceptanceCase(village_id=b1.id, authority="ICT", state="rejected",
                          category_id=cat.id, state_since=OLD))
    db.commit()
    ids = {"kerman": kerman.id, "alfa": alfa.id}
    db.close()
    return {"admin": admin, **ids}


@pytest.fixture(scope="module")
def dated(client, world):
    """Figures the first four sites cannot show (UEP-75). Added when a test
    first asks for them, after the tests that read ``world`` alone.

    S6 (Kerman, Alfa): F1 has no village code and was accepted in Tir 1401;
                       F2 was accepted in Mehr 1401, so the site is Mehr's.
    S7 (Yazd, Beta):   G1 rejected by ICT with CPM's own category, 20 days ago.
    """
    from app.models.acceptance import Acceptance
    from app.models.acceptance_case import AcceptanceCase
    from app.models.reference import Contractor
    from app.models.workitem import Site, Village, WorkItem

    db = SessionLocal()
    beta = db.query(Contractor).filter_by(name="Beta").one()
    yazd = db.query(Site).filter_by(site_code="S3").one().province_id
    tir, mehr = jalali.from_shamsi_date(1401, 4, 10), jalali.from_shamsi_date(1401, 7, 10)

    def item(code, province_id, contractor_id, tested):
        site = Site(site_code=code, province_id=province_id)
        db.add(site)
        db.flush()
        wi = WorkItem(site_id=site.id, site_type="A", last_stage=ONAIR, current_stage="New",
                      dt_status="Done", dt_date_gregorian=tested, requested_technology="2G",
                      dt_sc_contractor_id=contractor_id)
        db.add(wi)
        db.flush()
        return wi

    def village(wi, code, verdict, on, **extra):
        v = Village(work_item_id=wi.id, village_code=code, target_classification="هدف",
                    ict_status=verdict[0], cra_status=verdict[1], **extra)
        db.add(v)
        db.flush()
        db.add(Acceptance(village_id=v.id, technology="2G", ict_status=verdict[0],
                          cra_status="Pending" if verdict[1] == "NotFiled" else verdict[1],
                          ict_date=on, cra_date=on if verdict[1] == "Approved" else None))
        return v

    s6 = item("S6", world["kerman"], world["alfa"], OLD)
    village(s6, None, ("Approved", "Approved"), tir, village_name="No code")
    village(s6, "F2", ("Approved", "Approved"), mehr, village_name="=F2()")
    s7 = item("S7", yazd, beta.id, OLD)
    g1 = village(s7, "G1", ("Rejected", "NotFiled"), OLD, cpm_ict_status="Weak coverage")
    db.add(AcceptanceCase(village_id=g1.id, authority="ICT", state="rejected",
                          state_since=jalali.tehran_today() - timedelta(days=20)))
    db.commit()
    db.close()
    return world


def _get(client, headers, **params):
    r = client.get(URL, headers=headers, params=params)
    assert r.status_code == 200, r.text
    return r.json()


def test_every_stream_adds_up_in_villages_and_sites(client, world):
    data = _get(client, world["admin"])
    assert data["totals"]["on_air"] == {"sites": 5, "villages": 7}
    for key, t in data["totals"]["streams"].items():
        for unit in ("villages", "sites"):
            parts = t["approved"][unit] + t["waiting"][unit] + t["rejected"][unit]
            assert parts == t["dt_done"][unit], (key, unit)
            assert t["remaining"][unit] == t["waiting"][unit] + t["rejected"][unit]
    full = data["totals"]["streams"]["village"]
    assert full["dt_done"] == {"sites": 4, "villages": 6}
    assert full["approved"] == {"sites": 0, "villages": 1}  # S1 has a waiting village
    assert full["rejected"] == {"sites": 2, "villages": 2}


def test_splits_and_reasons_sum_to_their_group(client, world):
    data = _get(client, world["admin"])
    for key, rem in data["remaining"].items():
        rows = rem["rows"]
        for group in ("wt", "rj"):
            head = next(r for r in rows if r["key"] == group)
            subs = [r for r in rows if r["group"] == group and r["level"] == "sub"]
            for unit in ("villages", "sites"):
                assert sum(r[unit] for r in subs) == head[unit], (key, group, unit)
    full = {r["key"]: r["villages"] for r in data["remaining"]["village"]["rows"]}
    assert (full["w_cra"], full["w_both"], full["r_ict"], full["r_both"]) == (1, 2, 1, 1)
    ict = {r["label"]: r["villages"] for r in data["remaining"]["ict"]["rows"] if r["group"] == "rj"}
    assert ict == {"Rejected": 2, "Bad signal": 1, "Uncategorized": 1}
    ages = data["remaining"]["ict"]["ages"]
    assert sum(a["counts"].get("wt", {}).get("villages", 0) for a in ages) == 2


def test_month_series_reconciles_with_the_totals(client, world):
    data = _get(client, world["admin"], year="1400")
    khordad = data["periods"][2]
    assert khordad["label"] == "Khordad 1400"
    assert khordad["dt_done"]["villages"] == 6
    assert khordad["approved"]["ict"]["villages"] == 2  # A1, A2
    assert khordad["approved"]["village"] == {"sites": 0, "villages": 1}  # S1 not whole
    assert data["status_today_only"] is True
    assert data["totals"]["streams"]["ict"]["approved"]["villages"] == 2


def test_filters_narrow_and_a_province_hides_plans(client, world):
    data = _get(client, world["admin"], province_id=world["kerman"])
    assert data["totals"]["streams"]["village"]["dt_done"]["villages"] == 3
    assert data["plans_available"] is False
    data = _get(client, world["admin"], contractor_id=world["alfa"])
    assert data["totals"]["streams"]["village"]["dt_done"] == {"sites": 2, "villages": 3}
    assert data["plans_available"] is True


def test_drill_sections_add_up(client, world):
    r = client.get(f"{URL}/drill", headers=world["admin"],
                   params={"root": "rejected", "stream": "ict"})
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["count"]["villages"] == 2
    keys = [s["key"] for s in data["sections"]]
    assert keys[0] == "cat" and "province" in keys
    for s in data["sections"]:
        assert sum(row["villages"] for row in s["rows"]) == 2
    r = client.get(f"{URL}/drill", headers=world["admin"],
                   params={"root": "remaining", "f": ["sub:w_both"]})
    assert r.json()["count"]["villages"] == 2
    assert client.get(f"{URL}/drill", headers=world["admin"],
                      params={"root": "remaining", "f": ["bogus:1"]}).status_code == 422


def test_a_category_row_opens_exactly_its_villages(client, world):
    lists = _get(client, world["admin"])["remaining"]["village"]["by_authority"]
    for authority in ("ict", "cra"):
        rows = [r for r in lists[authority] if r["level"] == "sub"]
        assert rows
        for row in rows:
            r = client.get(f"{URL}/drill", headers=world["admin"], params={
                "root": "remaining", "stream": authority,
                "f": [f"state:{row['group']}", f"cat:{row['label']}"]})
            assert r.status_code == 200, r.text
            assert r.json()["count"]["villages"] == row["villages"]


# ------------------------------------------- CRA works by region (UEP-123)
@pytest.fixture
def regions(world):
    """Kerman is in one CRA region, Yazd in another."""
    from app.models.kpi import ProvinceMapping

    db = SessionLocal()
    rows = [ProvinceMapping(province_fa=name, province_en=name, cra_region=region, pso_coordinator="-",
                            regional_manager="-", effective_from=OLD)
            for name, region in (("Kerman", "South East"), ("Yazd", "Central"))]
    db.add_all(rows)
    db.commit()
    count_cache.clear()
    yield
    for row in rows:
        db.delete(row)
    db.commit()
    db.close()
    count_cache.clear()


def test_a_cra_region_narrows_like_its_provinces(client, world, regions):
    data = _get(client, world["admin"], cra_region="South East")
    kerman = _get(client, world["admin"], province_id=world["kerman"])
    assert (data["cra_region"], data["province_id"], data["plans_available"]) == ("South East", None, False)
    assert {"Central", "South East"} <= set(data["cra_regions"])
    assert data["totals"] == kerman["totals"]
    assert data["totals"]["streams"]["cra"]["dt_done"]["villages"] == 3
    progress = [client.get("/api/v1/acceptance/progress", headers=world["admin"], params={"year": 1400, **place}).json()
                for place in ({"cra_region": "South East"}, {"province_id": world["kerman"]})]
    assert progress[0] == progress[1]
    assert progress[0]["plans_available"] is False
    listed = client.get(f"{URL}/villages", headers=world["admin"],
                        params={"root": "dtdone", "cra_region": "South East"}).json()
    assert {row["province"] for row in listed["rows"]} == {"Kerman"}


def test_a_region_is_known_and_not_with_a_province(client, world, regions):
    for place in ({"cra_region": "Atlantis"}, {"cra_region": "Central", "province_id": world["kerman"]}):
        for path in (URL, f"{URL}/drill", "/api/v1/acceptance/progress"):
            r = client.get(path, headers=world["admin"], params={"root": "dtdone", **place})
            assert r.status_code == 422, (path, place)


def test_only_cra_is_cut_by_region(client, world, regions):
    for stream, place in (("village", "province"), ("ict", "province"), ("cra", "region")):
        for root in ("dtdone", "approved", "remaining", "waiting", "rejected"):
            sections = {s["key"]: s for s in client.get(
                f"{URL}/drill", headers=world["admin"], params={"root": root, "stream": stream}).json()["sections"]}
            assert {"province", "region"} & set(sections) == {place}, (stream, root)
    assert sections["region"]["title"] == "By CRA region"
    r = client.get(f"{URL}/drill", headers=world["admin"],
                   params={"root": "dtdone", "stream": "cra", "f": ["region:South East"]}).json()
    assert r["count"]["villages"] == 3
    assert "region" not in {s["key"] for s in r["sections"]}


def test_an_authority_has_two_open_states(client, world):
    data = client.get(f"{URL}/drill", headers=world["admin"], params={"root": "remaining", "stream": "ict"}).json()
    assert [(r["label"], r["villages"]) for r in data["sections"][0]["rows"]] == [("No answer yet", 2), ("Rejected", 2)]


def test_open_answers_are_listed_with_their_waiting_time(client, world, regions):
    data = _get(client, world["admin"])["remaining"]
    assert data["village"]["waiting_by"] is None
    for stream in ("ict", "cra"):
        by = data[stream]["waiting_by"]
        assert by["key"] == "contractor"
        head = next(r for r in data[stream]["rows"] if r["key"] == "wt")
        assert sum(r["villages"] for r in by["rows"]) == head["villages"]
        for row in by["rows"]:
            ages = sum(a["counts"].get(f"wt:{row['key']}", {}).get("villages", 0) for a in data[stream]["ages"])
            assert ages == row["villages"]
            opened = client.get(f"{URL}/drill", headers=world["admin"], params={
                "root": "waiting", "stream": stream, "f": [f"contractor:{row['key']}"]}).json()
            assert opened["count"]["villages"] == row["villages"]
    one = _get(client, world["admin"], contractor_id=world["alfa"])["remaining"]
    assert (one["ict"]["waiting_by"]["key"], one["cra"]["waiting_by"]["key"]) == ("province", "region")
    assert [r["label"] for r in one["cra"]["waiting_by"]["rows"]] == ["South East"]


def test_today_is_reported_in_shamsi(client, world):
    data = _get(client, world["admin"])
    year, month = jalali.current_shamsi_period()
    assert (data["today"]["year"], data["today"]["month"]) == (year, month)


def test_a_contractor_sees_only_its_own_villages(client, world):
    from tests.test_dt_breakdowns import _make_user

    alfa = _make_user(client, world["admin"], "acc_dash_alfa", "Contractor", world["alfa"])
    data = _get(client, alfa, contractor_id=999)
    assert data["totals"]["streams"]["village"]["dt_done"]["villages"] <= 3
    assert [c["id"] for c in data["contractors"]] == [world["alfa"]]


# ------------------------------------------------- one selection (UEP-75)
def _drill(client, headers, path="drill", **params):
    r = client.get(f"{URL}/{path}", headers=headers, params=params)
    assert r.status_code == 200, r.text
    return r


def _file(client, headers, **params) -> list[dict]:
    """The Excel file's rows by column name."""
    book = load_workbook(io.BytesIO(_drill(client, headers, "export", **params).content))
    header, *rows = list(book.active.iter_rows(min_row=5, values_only=True))
    return [dict(zip(header, row, strict=True)) for row in rows]


def _same_everywhere(client, headers, **params) -> int:
    """Panel count = village list = file rows; returns that number."""
    count = _drill(client, headers, **params).json()["count"]["villages"]
    listing = _drill(client, headers, "villages", limit=500, **params).json()
    rows = _file(client, headers, **params)
    assert (listing["total"], len(listing["rows"]), len(rows)) == (count, count, count), params
    assert [r["village_code"] for r in listing["rows"]] == [r["Village ID"] for r in rows]
    return count


SELECTIONS = [
    *({"root": root, "stream": stream}
      for root in ("dtdone", "approved", "remaining", "waiting", "rejected")
      for stream in ("village", "ict", "cra")),
    *({"root": root, "stream": stream, "year": year}
      for root in ("dtdone", "approved", "remaining")
      for stream in ("village", "ict", "cra") for year in ("1400", "1401")),
]


@pytest.mark.parametrize("params", SELECTIONS, ids=lambda p: "-".join(p.values()))
def test_panel_list_and_file_hold_the_same_villages(client, dated, params):
    """For the figure itself, and for every row its panel offers."""
    total = _same_everywhere(client, dated["admin"], **params)
    sections = _drill(client, dated["admin"], **params).json()["sections"]
    for section in sections:
        rows = [r for r in section["rows"]
                if _same_everywhere(client, dated["admin"], **params,
                                    f=[f"{section['key']}:{r['key']}"]) == r["villages"]]
        assert rows == section["rows"]
        assert sum(r["villages"] for r in rows) == total


@pytest.mark.parametrize("year", ["1400", "1401", None])
def test_every_card_opens_its_own_number(client, dated, year):
    scope = {"year": year} if year else {}
    streams = _get(client, dated["admin"], **scope)["totals"]["streams"]
    for stream, totals in streams.items():
        for root, key in (("dtdone", "dt_done"), ("approved", "approved"), ("remaining", "remaining"),
                          ("waiting", "waiting"), ("rejected", "rejected")):
            count = _drill(client, dated["admin"], root=root, stream=stream, **scope).json()["count"]
            assert count == totals[key], (stream, root)
        for unit in ("villages", "sites"):
            assert totals["approved"][unit] + totals["remaining"][unit] == totals["dt_done"][unit]


def test_a_month_opens_the_approvals_of_its_column(client, dated):
    periods = _get(client, dated["admin"], year="1401")["periods"]
    for p in periods:
        for stream in ("village", "ict", "cra"):
            params = {"root": "approved", "stream": stream, "period": f"{p['year']}-{p['month']:02d}"}
            assert _drill(client, dated["admin"], **params).json()["count"] == p["approved"][stream]
            _same_everywhere(client, dated["admin"], **params)
    assert periods[3]["approved"]["village"] == {"sites": 0, "villages": 1}
    assert periods[6]["approved"]["village"] == {"sites": 1, "villages": 1}


def test_a_month_opens_the_drive_tests_of_its_column(client, dated):
    for p in _get(client, dated["admin"], year="1400")["periods"]:
        params = {"root": "dtdone", "stream": "cra", "period": f"{p['year']}-{p['month']:02d}"}
        assert _drill(client, dated["admin"], **params).json()["count"] == p["dt_done"]


def test_period_is_checked(client, dated):
    for params in ({"root": "approved", "period": "1401-13"}, {"root": "approved", "period": "1401"},
                   {"root": "remaining", "period": "1401-04"}):
        assert client.get(f"{URL}/drill", headers=dated["admin"], params=params).status_code == 422


def test_a_waiting_band_opens_its_own_villages(client, dated):
    ages = _get(client, dated["admin"])["remaining"]["ict"]["ages"]
    for band in ages:
        for key, name in (("wt", "state:wt"), ("rj", "state:rj"), ("cat:Weak coverage", "cat:Weak coverage")):
            want = band["counts"].get(key, {}).get("villages", 0)
            assert _same_everywhere(client, dated["admin"], root="remaining", stream="ict",
                                    f=[name, f"age:{band['key']}"]) == want


def test_rejection_categories_are_counted_by_waiting_time(client, dated):
    ict = _get(client, dated["admin"])["remaining"]
    rows = [r for r in ict["village"]["by_authority"]["ict"] if r["group"] == "rj" and r["level"] == "sub"]
    assert "Weak coverage" in [r["label"] for r in rows]
    for row in rows:
        counted = sum(a["counts"].get(row["key"], {}).get("villages", 0) for a in ict["ict"]["ages"])
        assert counted == row["villages"], row["label"]


def test_the_file_has_one_row_per_village(client, dated):
    rows = _file(client, dated["admin"], root="dtdone")
    assert len(rows) == 9
    assert list(rows[0]) == [
        "Village ID", "Village name", "Site ID", "Province", "Contractor", "Drive test date",
        "ICT status", "ICT reason", "ICT approval date", "CRA status", "CRA reason",
        "CRA approval date", "Days waiting"]
    assert [r["Site ID"] for r in rows].count("S1") == 2  # both villages of one site
    unnamed = next(r for r in rows if r["Village name"] == "No code")
    assert unnamed["Village ID"] is None  # kept, with an empty cell
    assert (unnamed["ICT approval date"], unnamed["Days waiting"]) == ("1401/04/10", None)
    refused = next(r for r in rows if r["Village ID"] == "G1")
    assert (refused["ICT status"], refused["ICT reason"], refused["Days waiting"]) == (
        "Rejected", "Weak coverage", 20)
    assert (refused["CRA status"], refused["CRA reason"], refused["Contractor"]) == ("No answer yet", None, "Beta")
    risky = next(r for r in rows if r["Village ID"] == "F2")
    assert not risky["Village name"].startswith("=")


def test_the_list_is_paged(client, dated):
    first = _drill(client, dated["admin"], "villages", root="dtdone", limit=4).json()
    rest = _drill(client, dated["admin"], "villages", root="dtdone", limit=10, offset=4).json()
    assert (first["total"], len(first["rows"]), len(rest["rows"])) == (9, 4, 5)
    assert len({r["id"] for r in first["rows"] + rest["rows"]}) == 9


def test_a_contractor_never_gets_another_contractors_villages(client, dated):
    from tests.test_dt_breakdowns import _make_user

    alfa = _make_user(client, dated["admin"], "acc_file_alfa", "Contractor", dated["alfa"])
    others = {"S3", "S4", "S7"}
    for root in ("dtdone", "approved", "remaining"):
        for scope in ({}, {"contractor_id": 999}, {"year": "1401"}):
            listing = _drill(client, alfa, "villages", root=root, **scope).json()
            assert not others & {r["site_code"] for r in listing["rows"]}
    r = client.get(f"{URL}/export", headers=alfa, params={"root": "dtdone"})
    assert r.status_code in (200, 403)  # the Exports permission decides
    if r.status_code == 200:
        assert not others & {row["Site ID"] for row in _file(client, alfa, root="dtdone")}


def test_the_file_needs_the_exports_permission(client, dated):
    from tests.test_dt_breakdowns import _login, _role_id

    api, password = "/api/v1/admin", "Test-Fixture-Passphrase"
    role = client.post(f"{api}/access/roles", headers=dated["admin"], json={
        "source_role_id": _role_id(client, dated["admin"], "Viewer"), "name": "No files"}).json()
    r = client.put(f"{api}/access/roles/{role['id']}", headers=dated["admin"],
                   json={"grants": {"exports": "none"}})
    assert r.status_code == 200, r.text
    r = client.post(f"{api}/users", headers=dated["admin"], json={
        "username": "acc_no_files", "password": password, "first_name": "No", "family_name": "Files",
        "role_id": role["id"], "sees_all_provinces": True, "province_ids": []})
    assert r.status_code == 201, r.text
    reader = _login(client, "acc_no_files", password)
    assert _drill(client, reader, "villages", root="dtdone").json()["total"] == 9
    assert client.get(f"{URL}/export", headers=reader, params={"root": "dtdone"}).status_code == 403
