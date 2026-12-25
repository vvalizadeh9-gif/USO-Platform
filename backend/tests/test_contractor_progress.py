"""Insights, Contractors (UEP-100).

"Today" is pinned to 10 Mehr 1405. One contractor, four on-air sites with one
village each, all assigned 3/1:

    A  tested 6/1   ICT approved 7/1, CRA approved 7/5
    B  tested 6/1   ICT approved 7/1
    C  tested 7/5   nothing yet
    D  not tested

Run with:  cd backend && pytest tests/test_contractor_progress.py -q
"""
import os
import sys
from datetime import datetime, time, timezone

import pytest

os.environ["DATABASE_URL"] = "sqlite:////tmp/uep_contractor_progress_pytest.db"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402

from app.core import jalali  # noqa: E402
from app.core.database import SessionLocal  # noqa: E402
from tests.conftest import create_schema, login_as_role, login_form, seed_plan  # noqa: E402

DB_FILE = "/tmp/uep_contractor_progress_pytest.db"
TODAY = jalali.from_shamsi_date(1405, 7, 10)
API = "/api/v1/contractor-progress"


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
def world(client):
    cid = _seed()
    token = client.post("/api/v1/auth/login", data=login_form(client)).cookies["uep_session"]
    roles = ("PM", "Coordinator", "Viewer", "RegionalManager")
    return cid, {role: login_as_role(client, token, role) for role in roles}


def _seed() -> int:
    from app.models.acceptance_workflow import AcceptanceSubmission, AcceptanceSubmissionTech
    from app.models.reference import Contractor, Province
    from app.models.workitem import Assignment, Site, Village, WorkItem

    with SessionLocal() as db:
        province = db.query(Province).first()
        firm = Contractor(name="CP-Novin", type="drive_test")
        db.add(firm)
        db.flush()
        for code, tested, ict, cra in (("A", day(6, 1), day(7, 1), day(7, 5)), ("B", day(6, 1), day(7, 1), None),
                                       ("C", day(7, 5), None, None), ("D", None, None, None)):
            site = Site(site_code=f"CP-{code}", province_id=province.id)
            db.add(site)
            db.flush()
            item = WorkItem(site_id=site.id, site_type="A", requested_technology="2G", last_stage="راه_اندازی_دائم",
                            dt_status="Done" if tested else "Ongoing", dt_date_gregorian=tested, current_stage="New")
            db.add(item)
            db.flush()
            db.add(Assignment(work_item_id=item.id, assignment_type="first", contractor_id=firm.id,
                              assigned_at=at(day(3, 1)), is_active=True))
            village = Village(work_item_id=item.id, village_code=f"CP-v{code}", village_name=f"Village {code}",
                              target_classification="هدف", ict_status="Approved" if ict else "NotFiled",
                              cra_status="Approved" if cra else "NotFiled")
            db.add(village)
            db.flush()
            for authority, when in (("ICT", ict), ("CRA", cra)):
                if when:
                    sub = AcceptanceSubmission(village_id=village.id, authority=authority, round_no=1,
                                               letter_number="L", source="Contractor", review_status="Validated",
                                               submitted_at=at(when), reviewed_at=at(when))
                    sub.technologies = [AcceptanceSubmissionTech(technology="2G", claimed_status="Approved")]
                    db.add(sub)
        db.commit()
        cid = firm.id
    seed_plan(cid, 1405, 6, 5)
    return cid


def _row(data, step, cid):
    return next(r for r in data["steps"][step]["rows"] if r["id"] == cid)


def test_progress_days_and_late_work(client, world):
    cid, who = world
    data = client.get(API, headers=who["PM"]).json()
    assert [c["name"] for c in data["contractors"]] == ["CP-Novin"]

    dt = _row(data, "dt", cid)
    assert (dt["total"], dt["done"], dt["waiting"], dt["late"]) == (4, 3, 1, 1)
    assert [w["site_code"] for w in dt["oldest"]] == ["CP-D"]

    ict, cra, both = (_row(data, step, cid) for step in ("ict", "cra", "both"))
    assert (ict["total"], ict["done"], ict["waiting"], ict["late"]) == (3, 2, 1, 0)
    assert (cra["done"], cra["waiting"], cra["late"]) == (1, 2, 1)
    assert (both["done"], both["waiting"], both["late"]) == (1, 2, 1)
    assert cra["oldest"][0]["village"] == "Village B"
    assert ict["days"] == (day(7, 1) - day(6, 1)).days
    assert both["days"] == cra["days"] == (day(7, 5) - day(6, 1)).days
    assert sum(cra["bands"]) == 2


def test_months_and_plans(client, world):
    cid, who = world
    data = client.get(API, headers=who["PM"]).json()
    months = [(m["year"], m["month"]) for m in data["months"]]
    assert len(months) == 12 and months[-1] == (1405, 7)
    six = months.index((1405, 6))
    dt = data["monthly"]["dt"][str(cid)]
    assert (dt["done"][six], dt["done"][-1], dt["plan"][six], dt["plan"][-1]) == (2, 1, 5, None)
    assert data["monthly"]["ict"][str(cid)]["done"][-1] == 2
    assert data["monthly"]["both"][str(cid)]["done"][-1] == 1
    assert data["months"][six]["recorded"] == {"dt": True, "ict": False, "cra": False, "both": False}


def test_only_those_who_see_every_contractor(client, world):
    _, who = world
    for role in ("PM", "Coordinator", "Viewer"):
        assert client.get(API, headers=who[role]).status_code == 200, role
    for role in ("RegionalManager",):  # a contractor: test_role_access
        assert client.get(API, headers=who[role]).status_code == 403, role
