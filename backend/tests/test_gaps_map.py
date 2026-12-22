"""Lifecycle Gaps coverage map: the numbers, and who may see them.

The map is ICT approval by province and CRA approval by CRA region. What has to
hold: all 31 provinces and all 9 regions come back for a PM, the figures are
the hand-worked ones, a region is the sum of its provinces, the rows add up to
the total, and a non-PM's map is their own villages only.

The dataset below is small and every expected figure is worked out by hand in
``_seed``, so an assertion never agrees with whatever the code happened to
produce. It deliberately contains the cases that make the sums hard:

* a site whose CPM province cell matched none of the 31 (no province, so no
  regional manager, coordinator or CRA region either),
* a work item with no DT SC contractor,
* a province whose drive tests are not done, so it has reached nothing,
* villages CRA-approved with no ICT approval.

The overview (the Gaps tab) has its own file, ``test_gaps_overview.py``.

Run with:  cd backend && pytest tests/test_gaps_map.py -q
"""
import os
import sys

import pytest

os.environ["DATABASE_URL"] = "sqlite:////tmp/uep_gaps_pytest.db"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402

from app.core.database import SessionLocal  # noqa: E402
from app.services import gaps  # noqa: E402
from tests.conftest import create_schema, login_as_role, login_form  # noqa: E402

DB_FILE = "/tmp/uep_gaps_pytest.db"

TEHRAN = "تهران"
MAZANDARAN = "مازندران"
ARDABIL = "اردبیل"
ZANJAN = "زنجان"

ALPHA = "DT-Alpha"
BETA = "DT-Beta"

ON_AIR = "راه_اندازی_دائم"

# Who owns what, from app/core/province_directory.py, which seeds
# province_mapping on startup:
#
#   Tehran      North       Amir     Allahyar
#   Mazandaran  North       Amir     Nobakht
#   Ardabil     Azar        Hossein  Pirayesh
#   Zanjan      North West  Amir     Pirayesh

# ----- The country figures the seed produces, worked out by hand -----------
#
#   villages       10 + 8 + 6 + 5 + 3 + 4 + 2 + 2 = 40
#   ICT reached    10 + 8 + 6 + 0 + 3 + 4 + 2 + 0 = 33   (drive test done)
#   ICT stopped     4 + 0 + 4 + 0 + 3 + 0 + 2 + 0 = 13   (done, not ICT approved)
#   CRA reached    10 + 8 + 6 + 0 + 3 + 4 + 2 + 0 = 33   (drive test done, UEP-63)
#   CRA stopped    10 + 5 + 4 + 0 + 3 + 0 + 0 + 0 = 22   (done, not CRA approved)
COUNTRY_VILLAGES = 40
COUNTRY_ICT_REACHED = 33
COUNTRY_ICT_STOPPED = 13
COUNTRY_CRA_REACHED = 33
COUNTRY_CRA_STOPPED = 22

@pytest.fixture(scope="module")
def client():
    if os.path.exists(DB_FILE):
        os.remove(DB_FILE)
    create_schema()
    from app.main import app

    with TestClient(app) as c:
        _seed()
        yield c


def _villages(db, work_item_id, count, *, ict_approved=0, cra_approved=0):
    """``count`` target villages on one work item.

    The first ``ict_approved`` are ICT-approved and the first ``cra_approved``
    are CRA-approved, so CRA approval is a subset of ICT approval unless a test
    asks for otherwise.
    """
    from app.models.workitem import Village

    for index in range(count):
        db.add(
            Village(
                work_item_id=work_item_id,
                village_code=f"WI{work_item_id}-V{index}",
                target_classification="هدف",
                ict_status="Approved" if index < ict_approved else "NotFiled",
                cra_status="Approved" if index < cra_approved else "NotFiled",
            )
        )
    db.flush()


def _seed() -> None:
    """Seven work items, one per situation the map has to place somewhere."""
    from app.models.reference import Contractor, Province
    from app.models.workitem import Site, WorkItem

    db = SessionLocal()
    try:
        provinces = {
            name: db.query(Province).filter(Province.name == name).one()
            for name in (TEHRAN, MAZANDARAN, ARDABIL, ZANJAN)
        }
        alpha = Contractor(name=ALPHA, type="drive_test")
        beta = Contractor(name=BETA, type="drive_test")
        db.add_all([alpha, beta])
        db.flush()

        def site(code, province_name):
            row = Site(
                site_code=code,
                province_id=provinces[province_name].id if province_name else None,
            )
            db.add(row)
            db.flush()
            return row

        def work_item(site_row, contractor, *, dt_done: bool, site_type="A"):
            row = WorkItem(
                site_id=site_row.id,
                site_type=site_type,
                requested_technology="2G",
                last_stage=ON_AIR,
                dt_status="Done" if dt_done else "Ongoing",
                dt_sc_contractor_id=contractor.id if contractor else None,
                current_stage="New",
            )
            db.add(row)
            db.flush()
            return row

        tehran_site = site("S-TEH", TEHRAN)
        mazandaran_site = site("S-MAZ", MAZANDARAN)

        # 1. Tehran / Alpha. 10 DT-done villages, 6 ICT approved, 4 CRA.
        #    ICT stopped 4, CRA stopped 2.
        wi = work_item(tehran_site, alpha, dt_done=True)
        _villages(db, wi.id, 10, ict_approved=6, cra_approved=4)

        # 2. Mazandaran / Beta. 8 DT-done, all ICT approved, 3 CRA approved.
        #    ICT stopped 0, CRA stopped 5.
        wi = work_item(mazandaran_site, beta, dt_done=True)
        _villages(db, wi.id, 8, ict_approved=8, cra_approved=3)

        # 3. Ardabil / Alpha. 6 DT-done, 2 ICT approved and both CRA approved.
        wi = work_item(site("S-ARD", ARDABIL), alpha, dt_done=True)
        _villages(db, wi.id, 6, ict_approved=2, cra_approved=2)

        # 4. Zanjan / Beta. On air, drive test not done: reached nothing. The
        #    empty-state row -- it must be shown, reading zero and no rate.
        wi = work_item(site("S-ZAN", ZANJAN), beta, dt_done=False)
        _villages(db, wi.id, 5)

        # 5. A site whose CPM province cell matched none of the 31: no
        #    province, so no manager, coordinator or region owns it either.
        wi = work_item(site("S-UNK", None), alpha, dt_done=True)
        _villages(db, wi.id, 3)

        # 6. Tehran again, second site type, with no DT SC contractor at all.
        wi = work_item(tehran_site, None, dt_done=True, site_type="B")
        _villages(db, wi.id, 4, ict_approved=4)

        # 7. Mazandaran, second site type: two villages CRA-approved with no
        #    ICT approval. The two authorities are parallel; on the map these
        #    count as ICT stopped and have not reached the CRA stretch.
        wi = work_item(mazandaran_site, beta, dt_done=True, site_type="B")
        _villages(db, wi.id, 2, ict_approved=0, cra_approved=2)

        # 8. Zanjan, second site: not on air, no drive test, no contractor.
        #    Delivery's only off-air, unassigned site.
        wi = work_item(site("S-ZAN2", ZANJAN), None, dt_done=False)
        wi.last_stage = "Site Survey"
        wi.dt_status = None
        _villages(db, wi.id, 2)

        db.commit()
    finally:
        db.close()


# ----- Sign-in helpers ----------------------------------------------------


def _admin(client) -> dict:
    response = client.post("/api/v1/auth/login", data=login_form(client))
    return {"Authorization": f"Bearer {response.cookies['uep_session']}"}


def _token(client, role: str) -> dict:
    return login_as_role(client, _admin(client)["Authorization"].split()[1], role)


@pytest.fixture(scope="module")
def actors(client):
    """One signed-in account per role, linked the way the KPI page needs."""
    admin_h = _admin(client)
    pm = _token(client, "PM")
    rm = _token(client, "RegionalManager")
    coordinator = _token(client, "Coordinator")

    users = client.get("/api/v1/admin/users", headers=admin_h).json()
    by_username = {u["username"]: u for u in users}
    for username, name in (
        ("test_regionalmanager", "Pirayesh"),
        ("test_coordinator", "Hossein"),
    ):
        response = client.put(
            f"/api/v1/kpi/mapping/links/{by_username[username]['id']}",
            headers=pm,
            json={"kpi_person_name": name},
        )
        assert response.status_code == 200, response.text

    return {
        "admin": admin_h,
        "pm": pm,
        "rm": rm,
        "coordinator": coordinator,
        "contractor": _contractor_account(client, admin_h),
    }


def _contractor_account(client, admin_h) -> dict:
    """A contractor account pointed at DT-Alpha."""
    from app.models.reference import Contractor

    db = SessionLocal()
    contractor_id = db.query(Contractor).filter(Contractor.name == ALPHA).one().id
    db.close()

    roles = client.get("/api/v1/reference/roles", headers=admin_h).json()
    role_id = next(r["id"] for r in roles if r["name"] == "Contractor")
    password = "Gap-Road-Contractor-Passw0rd"
    existing = client.get("/api/v1/admin/users", headers=admin_h).json()
    if not any(u["username"] == "gap_contractor" for u in existing):
        created = client.post(
            "/api/v1/admin/users",
            headers=admin_h,
            json={
                "username": "gap_contractor",
                "password": password,
                "first_name": "Gap",
                "family_name": "Contractor",
                "role_id": role_id,
                "contractor_id": contractor_id,
                "sees_all_provinces": False,
                "province_ids": [],
            },
        )
        assert created.status_code == 201, created.text
    response = client.post(
        "/api/v1/auth/login", data=login_form(client, "gap_contractor", password)
    )
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.cookies['uep_session']}"}


# ----- Every lens is a partition -----------------------------------------


def test_every_lens_partitions_a_grid_with_no_owners_in_it():
    """The same property, asserted on the fold itself.

    The endpoint test above runs against seeded data where every province has
    a current ``province_mapping`` row, because startup seeds all 31. This one
    takes the three cases where a cell has no owner at all -- no province, no
    contractor, and a province with no mapping row -- and checks that each
    lens still places every village exactly once.
    """
    grid = {
        (TEHRAN, ALPHA): gaps.Cell(villages=10, ict_stopped=4),
        (ARDABIL, None): gaps.Cell(villages=6, ict_stopped=6),
        (None, BETA): gaps.Cell(villages=3, ict_stopped=1),
        (None, None): gaps.Cell(villages=2, ict_stopped=2),
    }
    # Ardabil is deliberately absent: a province with no current mapping row.
    mapping = {
        TEHRAN: {
            gaps.kpi.LENS_RM: "Allahyar",
            gaps.kpi.LENS_COORDINATOR: "Amir",
            gaps.kpi.LENS_REGION: "North",
        }
    }
    total = sum(cell.ict_stopped for cell in grid.values())

    for lens in gaps.LENSES:
        folded = gaps._fold(
            grid,
            lambda province, contractor, lens=lens: gaps._owner(
                lens, province, contractor, mapping
            ),
        )
        assert sum(cell.ict_stopped for cell in folded.values()) == total, lens
        assert sum(cell.villages for cell in folded.values()) == 21, lens


def test_a_province_with_no_mapping_row_becomes_its_own_row():
    """The ``unmapped`` case, on the function that decides it.

    Every province is given a mapping row at startup, so this is the state a
    reassignment could leave behind rather than one the seed can reach.
    """
    assert gaps._owner("rm", ARDABIL, None, {}) == (gaps.UNMAPPED_LABEL, gaps.UNMAPPED)
    assert gaps._owner("province", ARDABIL, None, {}) == ("Ardabil", gaps.OWNED)


# ----- The coverage map ----------------------------------------------------
#
# Every province by its CPM province, every CRA region by the mapping.

from app.core.province_directory import PROVINCE_DIRECTORY  # noqa: E402


def _map(client, headers):
    response = client.get("/api/v1/gaps/map", headers=headers)
    assert response.status_code == 200, response.text
    return response.json()


def _named(rows, name):
    return next(row for row in rows if row["name"] == name)


def test_pm_gets_every_province_and_every_region(client, actors):
    """All 31 provinces and all 9 regions, keyed by the Persian name the map
    asset is keyed by -- including the 27 with no villages in the seed, which
    read zero rather than disappearing from the map."""
    payload = _map(client, actors["pm"])
    owned = [row for row in payload["provinces"] if row["attribution"] == gaps.OWNED]
    assert {row["key"] for row in owned} == {row.fa for row in PROVINCE_DIRECTORY}
    assert len(owned) == 31

    regions = [row for row in payload["regions"] if row["attribution"] == gaps.OWNED]
    assert {row["name"] for row in regions} == {r.cra_region for r in PROVINCE_DIRECTORY}
    assert len(regions) == 9
    assert sum(len(row["provinces"]) for row in regions) == 31

    qom = _named(payload["provinces"], "Qom")
    assert qom["ict"] == {
        "stopped": 0,
        "reached": 0,
        "rate": None,
        "low_sample": True,
        "sites": {"approved": 0, "reached": 0},
        "villages": {"approved": 0, "reached": 0},
        # UEP-48: not compared (nothing reached), so no place in the ranking.
        "approval_rate": None,
        "rank": None,
        "of": qom["ict"]["of"],
    }


def test_each_province_carries_its_mapping_region(client, actors):
    region_of = {row.fa: row.cra_region for row in PROVINCE_DIRECTORY}
    for row in _map(client, actors["pm"])["provinces"]:
        if row["key"] is not None:
            assert row["region"] == region_of[row["key"]], row["name"]


# Worked out by hand from _seed: (ICT stopped, ICT reached, CRA stopped,
# CRA reached) per province.
#   Tehran      WI1 10 DT done, 6 ICT, 4 CRA + WI6 4 DT done, 4 ICT, 0 CRA
#   Mazandaran  WI2 8 DT done, 8 ICT, 3 CRA  + WI7 2 DT done, 0 ICT, 2 CRA
#   Ardabil     WI3 6 DT done, 2 ICT, 2 CRA
#   Zanjan      WI4 drive test not done + WI8 not on air, no drive test
#   Unknown     WI5 3 DT done, nothing approved
MAP_BY_PROVINCE = {
    "Tehran": (4, 14, 10, 14),
    "Mazandaran": (2, 10, 5, 10),
    "Ardabil": (4, 6, 4, 6),
    "Zanjan": (0, 0, 0, 0),
    "Unknown province": (3, 3, 3, 3),
}


def test_the_province_figures_are_the_hand_worked_ones(client, actors):
    rows = _map(client, actors["pm"])["provinces"]
    for name, expected in MAP_BY_PROVINCE.items():
        row = _named(rows, name)
        got = (
            row["ict"]["stopped"],
            row["ict"]["reached"],
            row["cra"]["stopped"],
            row["cra"]["reached"],
        )
        assert got == expected, name


def test_a_region_is_the_sum_of_its_provinces(client, actors):
    payload = _map(client, actors["pm"])
    by_key = {row["key"]: row for row in payload["provinces"]}
    # The real nine. The "Unknown province" row has no provinces by definition.
    for region in (r for r in payload["regions"] if r["attribution"] == gaps.OWNED):
        for stretch in ("ict", "cra"):
            for counter in ("stopped", "reached"):
                members = sum(by_key[fa][stretch][counter] for fa in region["provinces"])
                assert members == region[stretch][counter], (region["name"], stretch)


def test_the_total_is_the_country_and_the_rows_add_up_to_it(client, actors):
    payload = _map(client, actors["pm"])
    assert payload["total"]["villages"] == COUNTRY_VILLAGES
    assert payload["total"]["ict"]["reached"] == COUNTRY_ICT_REACHED
    assert payload["total"]["ict"]["stopped"] == COUNTRY_ICT_STOPPED
    assert payload["total"]["cra"]["reached"] == COUNTRY_CRA_REACHED
    for rows in (payload["provinces"], payload["regions"]):
        assert sum(r["ict"]["stopped"] for r in rows) == COUNTRY_ICT_STOPPED
        assert sum(r["cra"]["stopped"] for r in rows) == COUNTRY_CRA_STOPPED


def test_villages_with_no_province_are_a_row_not_a_shape(client, actors):
    """They have no province to colour, so their row has no key -- the page
    lists it under the table instead of dropping three villages."""
    unknown = _named(_map(client, actors["pm"])["provinces"], "Unknown province")
    assert unknown["key"] is None
    assert unknown["attribution"] == gaps.UNKNOWN_PROVINCE
    assert unknown["ict"]["stopped"] == 3


def test_low_sample_is_the_kpi_pages_threshold(client, actors):
    payload = _map(client, actors["pm"])
    assert payload["low_sample_threshold"] == gaps.kpi.LOW_SAMPLE_DT_DONE == 10
    # Tehran reached 14 on ICT, Ardabil 6.
    assert _named(payload["provinces"], "Tehran")["ict"]["low_sample"] is False
    assert _named(payload["provinces"], "Ardabil")["ict"]["low_sample"] is True


@pytest.mark.parametrize(
    "actor,provinces,regions",
    [
        # Hossein coordinates Ardabil only.
        ("coordinator", {"Ardabil"}, {"Azar"}),
        # Pirayesh manages Ardabil and Zanjan.
        ("rm", {"Ardabil", "Zanjan"}, {"Azar", "North West"}),
        # DT-Alpha works Tehran, Ardabil and the site with no province.
        (
            "contractor",
            {"Tehran", "Ardabil", "Unknown province"},
            {"North", "Azar", "Unknown province"},
        ),
    ],
)
def test_a_non_pm_sees_only_their_own(client, actors, actor, provinces, regions):
    payload = _map(client, actors[actor])
    assert payload["scoped"] is True
    assert {row["name"] for row in payload["provinces"]} == provinces
    assert {row["name"] for row in payload["regions"]} == regions


def test_a_contractors_figures_are_their_work_items_only(client, actors):
    """Tehran has DT-Alpha's work item (10 villages, 4 ICT stopped) and one
    with no contractor (4 villages). DT-Alpha's Tehran is the first alone."""
    tehran = _named(_map(client, actors["contractor"])["provinces"], "Tehran")
    assert (tehran["ict"]["stopped"], tehran["ict"]["reached"]) == (4, 10)


def test_admin_is_refused_the_map(client, actors):
    response = client.get("/api/v1/gaps/map", headers=actors["admin"])
    assert response.status_code == 403


def test_the_map_asset_has_every_province_and_region_and_nothing_else():
    """``iranMap.json`` is built once by ``scripts/build-iran-map.py`` and
    committed. It must be keyed by exactly the 31 Persian names the API sends,
    carry each province's directory region, and hold exactly the nine regions.
    A mismatch means the asset and province_directory.py have drifted, and a
    province would silently draw with no figures."""
    import json
    from pathlib import Path

    asset = json.loads(
        (
            Path(__file__).resolve().parents[2]
            / "frontend/src/pages/insights/map/iranMap.json"
        ).read_text(encoding="utf-8")
    )
    assert {fa: p["region"] for fa, p in asset["provinces"].items()} == {
        row.fa: row.cra_region for row in PROVINCE_DIRECTORY
    }
    assert set(asset["regions"]) == {row.cra_region for row in PROVINCE_DIRECTORY}
    assert len(asset["provinces"]) == 31 and len(asset["regions"]) == 9
    for shape in [*asset["provinces"].values(), *asset["regions"].values()]:
        assert shape["path"].startswith("M") and len(shape["label"]) == 2


# ----- The detail panel ---------------------------------------------------
#
# Each province and region carries delivery (assigned, on air, drive test),
# then ICT and CRA (approved, pending), every figure in sites and villages. A
# site is a work item; it is approved when every one of its villages is.
#
# Worked out by hand from _seed (sites / villages):
#
#   WI  province    DT SC  on air  DT  villages  ICT ok  CRA ok
#   1   Tehran      Alpha  yes     yes 10        6       4
#   2   Mazandaran  Beta   yes     yes  8        8       3
#   3   Ardabil     Alpha  yes     yes  6        2       2
#   4   Zanjan      Beta   yes     no   5        0       0
#   5   (none)      Alpha  yes     yes  3        0       0
#   6   Tehran      --     yes     yes  4        4       0
#   7   Mazandaran  Beta   yes     yes  2        0       2
#   8   Zanjan      --     no      no   2        0       0
#
#   assigned      1 2 3 4 5 7      6 / 34
#   on air        1 2 3 4 5 6 7    7 / 38
#   drive test    1 2 3 5 6 7      6 / 33
#   ICT approved  2 6              2 / 20 (villages: 6+8+2+0+4+0)
#   ICT pending   1 3 5 7          4 / 13
#   CRA approved  7                1 / 11 (villages: 4+3+2+0+0+2)
#   CRA pending   1 2 3 5 6        5 / 22
#
# The map's own stretches, in sites: ICT 2 of 6 DT-done sites; CRA 1 of 6 and
# ICT + CRA 0 of 6 (UEP-63).

_DETAIL_SHAPE = {
    "delivery": {"assigned", "on_air", "dt"},
    "ict": {"approved", "pending"},
    "cra": {"approved", "pending"},
    "both": {"approved"},
}


def _fig(sites, villages):
    return {"sites": sites, "villages": villages}


def _leaves(detail):
    for group, figures in detail.items():
        for name, leaf in figures.items():
            yield f"{group}.{name}", leaf


def _shapes(payload):
    return [*payload["provinces"], *payload["regions"], payload["total"]]


def test_the_detail_has_sites_and_villages_for_every_figure(client, actors):
    for row in _shapes(_map(client, actors["pm"])):
        detail = row["detail"]
        assert {k: set(v) for k, v in detail.items()} == _DETAIL_SHAPE, row.get("name")
        for path, leaf in _leaves(detail):
            assert set(leaf) == {"sites", "villages"}, path
            assert all(isinstance(v, int) for v in leaf.values()), path


def test_the_removed_fields_are_gone(client, actors):
    for row in _shapes(_map(client, actors["pm"])):
        assert "owners" not in row["detail"]
        for stretch in ("ict", "cra"):
            assert not {"base", "remained"} & set(row["detail"][stretch])


def test_the_country_detail_is_the_hand_worked_one(client, actors):
    assert _map(client, actors["pm"])["total"]["detail"] == {
        "delivery": {
            "assigned": _fig(8, 40),
            "on_air": _fig(7, 38),
            "dt": _fig(6, 33),
        },
        "ict": {"approved": _fig(2, 20), "pending": _fig(4, 13)},
        "cra": {"approved": _fig(1, 11), "pending": _fig(5, 22)},
        "both": {"approved": _fig(0, 9)},
    }


def test_a_province_detail_is_the_hand_worked_one(client, actors):
    """Tehran: WI1 (Alpha, 10 villages, 6 ICT, 4 CRA) and WI6 (no contractor,
    4 villages, all ICT) on the same site."""
    rows = _map(client, actors["pm"])["provinces"]
    assert _named(rows, "Tehran")["detail"] == {
        "delivery": {
            "assigned": _fig(2, 14),
            "on_air": _fig(2, 14),
            "dt": _fig(2, 14),
        },
        "ict": {"approved": _fig(1, 10), "pending": _fig(1, 4)},
        "cra": {"approved": _fig(0, 4), "pending": _fig(2, 10)},
        "both": {"approved": _fig(0, 4)},
    }
    assert _named(rows, "Zanjan")["detail"]["delivery"] == {
        "assigned": _fig(2, 7),
        "on_air": _fig(1, 5),
        "dt": _fig(0, 0),
    }


def test_the_tooltip_counts_sites_on_the_maps_stretches(client, actors):
    total = _map(client, actors["pm"])["total"]
    assert total["ict"]["sites"] == {"approved": 2, "reached": 6}
    assert total["cra"]["sites"] == {"approved": 1, "reached": 6}


def test_approved_and_pending_make_the_drive_tested_base(client, actors):
    """For ICT and for CRA, in sites and in villages, on every shape."""
    problems = []
    for row in _shapes(_map(client, actors["pm"])):
        detail = row["detail"]
        base = detail["delivery"]["dt"]
        for stretch in ("ict", "cra"):
            for unit in ("sites", "villages"):
                got = detail[stretch]["approved"][unit] + detail[stretch]["pending"][unit]
                if got != base[unit]:
                    problems.append(f"{row.get('name')}/{stretch}/{unit}: {got} != {base[unit]}")
    assert not problems, "\n".join(problems)


def test_sites_never_exceed_villages(client, actors):
    for row in _shapes(_map(client, actors["pm"])):
        for path, leaf in _leaves(row["detail"]):
            assert leaf["sites"] <= leaf["villages"], (row.get("name"), path)
        for stretch in ("ict", "cra"):
            sites = row[stretch]["sites"]
            assert sites["approved"] <= sites["reached"], (row.get("name"), stretch)


def test_a_region_detail_is_the_sum_of_its_provinces(client, actors):
    payload = _map(client, actors["pm"])
    by_key = {p["key"]: p for p in payload["provinces"]}
    for region in payload["regions"]:
        if region["attribution"] != gaps.OWNED:
            continue
        for path, leaf in _leaves(region["detail"]):
            group, name = path.split(".")
            for unit in ("sites", "villages"):
                members = sum(by_key[k]["detail"][group][name][unit] for k in region["provinces"])
                assert members == leaf[unit], (region["name"], path, unit)


def test_the_total_detail_is_the_sum_of_the_regions_and_of_the_provinces(client, actors):
    payload = _map(client, actors["pm"])
    for rows in (payload["regions"], payload["provinces"]):
        for path, leaf in _leaves(payload["total"]["detail"]):
            group, name = path.split(".")
            for unit in ("sites", "villages"):
                assert sum(r["detail"][group][name][unit] for r in rows) == leaf[unit], (path, unit)
    for stretch in ("ict", "cra"):
        for counter in ("approved", "reached"):
            got = sum(r[stretch]["sites"][counter] for r in payload["regions"])
            assert got == payload["total"][stretch]["sites"][counter], (stretch, counter)


def test_a_site_is_in_exactly_one_cell(client):
    """Site counts add across (province, contractor) cells only if no site
    spans two. Each work item has one Site (one province) and one DT SC
    contractor, so the fold must count every site exactly once: the cells add
    up to a direct count of distinct work items -- including WI1 and WI6, two
    work items on one site under two contractors."""
    from sqlalchemy import func, select

    from app.models.workitem import Village, WorkItem
    from app.services import mojri_tracker

    db = SessionLocal()
    try:
        grid = gaps._site_grid(db)
        on_air = db.execute(
            select(func.count(func.distinct(WorkItem.id)))
            .select_from(Village)
            .join(WorkItem, Village.work_item_id == WorkItem.id)
            .where(
                *mojri_tracker.live_target_village(db),
                WorkItem.last_stage.in_(gaps.kpi.onair_values(db)),
            )
        ).scalar_one()
    finally:
        db.close()
    assert sum(cell.on_air_sites for cell in grid.values()) == on_air == 7
    assert sum(cell.dt_sites for cell in grid.values()) == 6
    # Tehran's one site carries two work items, in two cells.
    assert grid[(TEHRAN, ALPHA)].dt_sites == 1
    assert grid[(TEHRAN, None)].dt_sites == 1


def test_the_drive_tested_villages_are_the_gaps_tabs_eligible(client, actors):
    """The panel's drive-test villages are the Gaps tab's base, so the ICT and
    CRA rows under them count the same villages the overview does."""
    payload = _map(client, actors["pm"])
    overview = client.get("/api/v1/gaps/overview", headers=actors["pm"]).json()
    detail = payload["total"]["detail"]
    assert detail["delivery"]["dt"]["villages"] == overview["totals"]["eligible"]
    assert detail["ict"]["pending"]["villages"] == overview["gaps"]["pending_ict"]["count"]
    assert detail["cra"]["pending"]["villages"] == overview["gaps"]["pending_cra"]["count"]


def test_a_scoped_detail_is_their_own_cells_only(client, actors):
    """DT-Alpha sees Tehran's WI1 alone, not WI6 (no contractor)."""
    tehran = _named(_map(client, actors["contractor"])["provinces"], "Tehran")
    assert tehran["detail"] == {
        "delivery": {
            "assigned": _fig(1, 10),
            "on_air": _fig(1, 10),
            "dt": _fig(1, 10),
        },
        "ict": {"approved": _fig(0, 6), "pending": _fig(1, 4)},
        "cra": {"approved": _fig(0, 4), "pending": _fig(1, 6)},
        "both": {"approved": _fig(0, 4)},
    }


def test_a_shape_names_its_regional_managers(client, actors):
    payload = _map(client, actors["pm"])
    tehran = next(p for p in payload["provinces"] if p["key"] == TEHRAN)
    assert tehran["managers"] == ["Allahyar"]
    north = next(r for r in payload["regions"] if r["name"] == "North")
    assert "Allahyar" in north["managers"] and "Nobakht" in north["managers"]


def test_the_drive_test_and_both_stretches(client, actors):
    """UEP-63: Drive test is work items (on-air sites that are drive-tested);
    ICT + CRA is the villages both approved, over the drive-tested ones."""
    payload = _map(client, actors["pm"])
    total = payload["total"]
    assert (total["dt"]["reached"], total["dt"]["stopped"]) == (7, 1)
    assert total["dt"]["sites"] == {"approved": 6, "reached": 7}
    assert (total["both"]["reached"], total["both"]["stopped"]) == (33, 24)
    assert total["both"]["sites"] == {"approved": 0, "reached": 6}
    assert set(payload["national"]) == {"onair", "dt", "ict", "cra", "both"}
    for row in payload["provinces"]:
        assert row["dt"]["reached"] >= row["dt"]["sites"]["approved"], row["name"]


def test_every_step_is_a_subset_of_the_one_above_it(client, actors):
    """UEP-71: assignment is every live target site, so on air never exceeds it."""
    payload = _map(client, actors["pm"])
    for row in [*payload["provinces"], *payload["regions"], payload["total"]]:
        d = row["detail"]["delivery"]
        for unit in ("sites", "villages"):
            assert d["assigned"][unit] >= d["on_air"][unit], row.get("name")
            assert d["on_air"][unit] >= d["dt"][unit], row.get("name")


def test_the_on_air_stretch_is_assigned_sites_that_are_on_air(client, actors):
    total = _map(client, actors["pm"])["total"]
    assert total["onair"]["sites"] == {"approved": 7, "reached": 8}
    assert (total["onair"]["reached"], total["onair"]["stopped"]) == (8, 1)


# ----- UEP-77: every step in one shape, the workbook and the details panel ------

LAYERS = ("onair", "dt", "ict", "cra", "both")
UNITS = ("sites", "villages")
#: The panel's selection for what a layer has pending.
PENDING_FILTERS = {
    "onair": ["col:on_air_pending"],
    "dt": ["col:dt", "onair:yes"],
    "ict": ["col:ict"],
    "cra": ["col:cra"],
    "both": ["col:both_pending"],
}
STEP_HEADERS = {
    "onair": ("On air", "On air pending sites"),
    "dt": ("Drive test done", "Drive test pending sites"),
    "ict": ("ICT approved", "ICT pending villages"),
    "cra": ("CRA approved", "CRA pending villages"),
    "both": ("Both approved", "Both pending villages"),
}


def _layer_unit(layer):
    return "sites" if layer in ("onair", "dt") else "villages"


def _pending_of(row, layer, unit):
    return row[layer][unit]["reached"] - row[layer][unit]["approved"]


def _book(client, headers, status=200, **params):
    from io import BytesIO

    from openpyxl import load_workbook

    response = client.get("/api/v1/gaps/map/export.xlsx", headers=headers, params=params)
    assert response.status_code == status, response.text
    return load_workbook(BytesIO(response.content)) if status == 200 else None


def _lines(sheet) -> list[dict]:
    header, *rows = sheet.iter_rows(values_only=True)
    return [dict(zip(header, row, strict=True)) for row in rows]


def _panel(client, headers, filters):
    params = [("f", f) for f in filters]
    panel = client.get("/api/v1/kpi/status/panel", headers=headers, params=params)
    assert panel.status_code == 200, panel.text
    listed = client.get("/api/v1/kpi/status/panel/villages", headers=headers,
                        params=[*params, ("limit", 500)])
    file = client.get("/api/v1/kpi/status/panel/villages.xlsx", headers=headers, params=params)
    return panel.json(), listed.json(), file


@pytest.mark.parametrize("actor", ["pm", "rm", "coordinator", "contractor"])
def test_every_layer_adds_up_in_sites_and_villages(client, actors, actor):
    """Provinces and regions add up to the total, and the layer's own unit is
    the pair of counts it is coloured by."""
    payload = _map(client, actors[actor])
    for layer in LAYERS:
        for unit in UNITS:
            for count in ("approved", "reached"):
                whole = payload["total"][layer][unit][count]
                for rows in (payload["provinces"], payload["regions"]):
                    assert sum(r[layer][unit][count] for r in rows) == whole, (layer, unit, count)
        for row in _shapes(payload):
            unit = _layer_unit(layer)
            assert row[layer][unit]["reached"] == row[layer]["reached"]
            assert _pending_of(row, layer, unit) == row[layer]["stopped"]


def test_the_steps_are_the_hand_worked_ones(client, actors):
    total = _map(client, actors["pm"])["total"]
    assert {layer: (total[layer]["sites"], total[layer]["villages"]) for layer in LAYERS} == {
        "onair": ({"approved": 7, "reached": 8}, {"approved": 38, "reached": 40}),
        "dt": ({"approved": 6, "reached": 7}, {"approved": 33, "reached": 38}),
        "ict": ({"approved": 2, "reached": 6}, {"approved": 20, "reached": 33}),
        "cra": ({"approved": 1, "reached": 6}, {"approved": 11, "reached": 33}),
        "both": ({"approved": 0, "reached": 6}, {"approved": 9, "reached": 33}),
    }


@pytest.mark.parametrize("sheet,rows_key,label", [
    ("Provinces", "provinces", "Province"), ("CRA regions", "regions", "CRA region"),
])
def test_the_workbook_says_what_the_map_says(client, actors, sheet, rows_key, label):
    payload = _map(client, actors["pm"])
    book = _book(client, actors["pm"])
    assert book.sheetnames == ["Provinces", "CRA regions", "Villages"]
    lines = _lines(book[sheet])
    assert lines[-1][label] == "National"
    assert lines[-2][label] == "No province"
    names = [line[label] for line in lines[:-2]]
    assert names == sorted(names, key=str.casefold)
    figures = {row["name"]: row for row in payload[rows_key]}
    figures |= {"National": payload["total"], "No province": figures.pop("Unknown province")}
    assert set(figures) == {line[label] for line in lines}
    for line in lines:
        row = figures[line[label]]
        assert line["Total sites"] == row["detail"]["delivery"]["assigned"]["sites"]
        assert line["Total villages"] == row["detail"]["delivery"]["assigned"]["villages"]
        for layer, (name, pending) in STEP_HEADERS.items():
            unit = _layer_unit(layer)
            part = row[layer][unit]
            share = part["approved"] / part["reached"] if part["reached"] else None
            assert line[f"{name} sites"] == row[layer]["sites"]["approved"]
            assert line[f"{name} villages"] == row[layer]["villages"]["approved"]
            assert line[f"{name} %"] == (share if share is None else pytest.approx(share))
            assert line[pending] == _pending_of(row, layer, unit)


def test_the_sheets_can_be_filtered_without_moving_the_total(client, actors):
    book = _book(client, actors["pm"])
    for sheet in book:
        assert sheet.freeze_panes == "B2"
        assert sheet["A1"].fill.fgColor.rgb == "00FFCC00"
        total_lines = 0 if sheet.title == "Villages" else 1
        assert sheet.auto_filter.ref.endswith(str(sheet.max_row - total_lines))
    provinces = book["Provinces"]
    shares = [c for c in provinces[1] if c.value.endswith("%")]
    assert len(shares) == 5
    assert {provinces.cell(row=2, column=c.column).number_format for c in shares} == {"0%"}


def test_the_villages_sheet_is_the_scope_once_each(client, actors):
    """The rows of the Status file, for whoever asks."""
    from app.models.workitem import Village

    lines = _lines(_book(client, actors["pm"])["Villages"])
    db = SessionLocal()
    codes = {code for (code,) in db.query(Village.village_code)}
    db.close()
    assert len(lines) == COUNTRY_VILLAGES
    assert {line["Village ID"] for line in lines} == codes
    status_file = client.get("/api/v1/kpi/status.xlsx", headers=actors["pm"])
    from io import BytesIO

    from openpyxl import load_workbook

    assert _lines(load_workbook(BytesIO(status_file.content))["Villages"]) == lines


@pytest.mark.parametrize("params,column,name,filename", [
    ({"province": TEHRAN}, "Province", "Tehran", "UEP-Map-Tehran-"),
    ({"region": "North"}, "CRA region", "North", "UEP-Map-North-"),
])
def test_a_chosen_place_keeps_its_own_villages(client, actors, params, column, name, filename):
    payload = _map(client, actors["pm"])
    rows = payload["provinces" if "province" in params else "regions"]
    response = client.get("/api/v1/gaps/map/export.xlsx", headers=actors["pm"], params=params)
    assert filename in response.headers["content-disposition"]
    book = _book(client, actors["pm"], **params)
    lines = _lines(book["Villages"])
    assert {line[column] for line in lines} == {name}
    assert len(lines) == _named(rows, name)["villages"]
    # The other two sheets stay whole, to compare the place with.
    assert _lines(book["Provinces"])[-1]["Total villages"] == COUNTRY_VILLAGES


def test_an_unknown_place_is_refused(client, actors):
    _book(client, actors["pm"], status=422, province="Nowhere")
    _book(client, actors["pm"], status=422, province=TEHRAN, region="North")


@pytest.mark.parametrize("actor,own,other", [
    ("coordinator", {"province": ARDABIL}, {"province": TEHRAN}),
    ("rm", {"region": "Azar"}, {"region": "North"}),
    ("contractor", {"province": TEHRAN}, {"province": MAZANDARAN}),
])
def test_a_limited_account_exports_no_other_area(client, actors, actor, own, other):
    payload = _map(client, actors[actor])
    names = {row["name"] for row in payload["provinces"]}
    book = _book(client, actors[actor])
    lines = _lines(book["Provinces"])
    assert lines[-1]["Province"] == "Your area"
    assert {line["Province"] for line in lines[:-1]} <= names | {"No province"}
    villages = _lines(book["Villages"])
    assert len(villages) == payload["total"]["villages"]
    assert {v["Province"] or "Unknown province" for v in villages} == names
    assert 0 < len(_lines(_book(client, actors[actor], **own)["Villages"])) <= len(villages)
    _book(client, actors[actor], status=403, **other)


def test_the_export_needs_its_permission(client, actors):
    _book(client, actors["admin"], status=403)


@pytest.mark.parametrize("actor", ["pm", "rm", "coordinator", "contractor"])
@pytest.mark.parametrize("layer", LAYERS)
def test_the_details_are_what_the_layer_has_pending(client, actors, actor, layer):
    """The panel, its list and its file hold the pending of the map, for the
    whole scope and for each place on it."""
    from io import BytesIO

    from openpyxl import load_workbook

    payload = _map(client, actors[actor])
    places = [(payload["total"], [])]
    places += [(row, [f"province:{row['key']}"]) for row in payload["provinces"] if row["key"]]
    places += [(row, [f"province:{fa}" for fa in row["provinces"]])
               for row in payload["regions"] if row["provinces"]]
    checked = 0
    for row, place in places:
        if not row["villages"]:
            continue
        panel, listed, file = _panel(client, actors[actor], [*PENDING_FILTERS[layer], *place])
        assert panel["unit"] == _layer_unit(layer)
        for unit in UNITS if layer in ("onair", "dt") else ("villages",):
            assert panel[unit] == _pending_of(row, layer, unit), (place, unit)
        lines = _lines(load_workbook(BytesIO(file.content))["Villages"])
        codes = [line["Village ID"] for line in lines]
        assert codes == [v["village_id"] for v in listed["rows"]]
        assert len(codes) == len(set(codes)) == panel["villages"]
        checked += 1
    assert checked > 1


def test_the_on_air_filter_knows_two_answers(client, actors):
    response = client.get("/api/v1/kpi/status/panel", headers=actors["pm"],
                          params=[("f", "col:dt"), ("f", "onair:maybe")])
    assert response.status_code == 422
