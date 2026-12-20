"""The redesigned Acceptance dashboard (UEP-46): the essentials only.

* Every stream counts in villages and sites, and approved + waiting +
  rejected = DT done in both units (sites follow their worst village).
* The Fully accepted splits and the rejection reasons sum to their group.
* The province and contractor filters narrow; a province hides the plans.
* A past year rebuilds DT done / approved from dates and flags the split.
* The drill panel's sections add up to the selection.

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

from datetime import date  # noqa: E402

from fastapi.testclient import TestClient  # noqa: E402

from app.core import jalali  # noqa: E402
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
    assert keys[0] == "reason" and "province" in keys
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
