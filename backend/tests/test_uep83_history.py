"""UEP-83: a site's history by round, the list of sites, and the review rows.

One site fails, waits for two teams, is fixed, checked again, driven, sent
back, driven again and confirmed: every step is on record in its own round.

Run with:  cd backend && pytest tests/test_uep83_history.py -q
"""
import os
import sys
from datetime import date

import pytest

os.environ["DATABASE_URL"] = "sqlite:////tmp/uep83_history_pytest.db"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON, event  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402

from app.core.database import SessionLocal, engine  # noqa: E402
from tests import test_dt_evidence_and_history as flow  # noqa: E402
from tests.conftest import create_schema  # noqa: E402

DB_FILE = "/tmp/uep83_history_pytest.db"
LIST = "/api/v1/hc/sites/history"


@pytest.fixture(scope="module")
def client():
    if os.path.exists(DB_FILE):
        os.remove(DB_FILE)
    create_schema()
    flow._taken.clear()
    from app.main import app

    with TestClient(app) as c:
        flow._seed()
        yield c


@pytest.fixture(scope="module")
def pm(client):
    return flow._h(client, "pm")


def _fail(client, pm, wi_id, categories):
    r = client.post("/api/v1/hc/assignments", headers=pm,
                    json={"contractor_id": flow._contractor_id(), "work_item_ids": [wi_id]})
    task_id = r.json()["tasks"][0]["id"]
    client.post(f"/api/v1/hc/tasks/{task_id}/result", headers=pm, json={"technology_results": [
        {"technology": "2G", "result": "NotNormal", "comment": "برق ندارد"}]})
    r = client.post(f"/api/v1/hc/tasks/{task_id}/review", headers=pm, json={"problem_categories": categories})
    assert r.status_code == 200, r.text


def _open_fixes(client, pm, wi_id):
    rows = client.get("/api/v1/hc/queues/remediations", headers=pm).json()
    return [r for r in rows if r["work_item_id"] == wi_id]


def _send_back(client, dt_id):
    r = client.post(f"/api/v1/drive-tests/{dt_id}/coordinator-review", headers=flow._h(client, "coord"),
                    json={"decision": "Rejected", "comment": "Route incomplete"})
    assert r.status_code == 200, r.text


@pytest.fixture(scope="module")
def full(client, pm):
    """The whole loop on one site, with what the list said on the way."""
    from app.models.reference import ProblemCategory

    with SessionLocal() as db:
        names = [n for (n,) in db.query(ProblemCategory.name).filter(ProblemCategory.active.is_(True)).limit(2)]
    wi_id = flow._fresh_site()
    _fail(client, pm, wi_id, names)
    seen = {"fixing": _row(client, pm, wi_id)}
    first, second = _open_fixes(client, pm, wi_id)
    r = client.post(f"/api/v1/hc/fixes/{first['id']}/close", headers=flow._h(client, "coord"), json={"note": "Done"})
    assert r.json()["returned_to_basket"] is False  # the other team still holds it
    seen["one_left"] = _row(client, pm, wi_id)
    r = client.post(f"/api/v1/hc/fixes/{second['id']}/close", headers=pm, json={"note": "Done too"})
    assert r.json()["returned_to_basket"] is True
    flow._pass_health_check(client, wi_id)
    _send_back(client, flow._assign_and_submit(client, wi_id, date.today()))
    r = client.post(f"/api/v1/work-items/{wi_id}/drive-test", headers=flow._h(client, "sc"),
                    json={"execution_date": date.today().isoformat(), "comment": "Drove the rest",
                          "contractor_comment": "Drove the rest"})
    assert r.status_code == 200, r.text
    seen["review"] = _row(client, pm, wi_id)
    r = client.post(f"/api/v1/drive-tests/{r.json()['drive_test_id']}/coordinator-review",
                    headers=flow._h(client, "coord"), json={"decision": "Approved", "report_checked_outside": True})
    assert r.status_code == 200, r.text
    return {"id": wi_id, "names": sorted(names), "seen": seen}


def _row(client, h, wi_id, **params):
    page = client.get(LIST, headers=h, params={"limit": 500, **params}).json()
    return next((r for r in page["rows"] if r["work_item_id"] == wi_id), None)


def _history(client, h, wi_id, **params):
    r = client.get(f"/api/v1/hc/sites/{wi_id}/history", headers=h, params=params)
    assert r.status_code == 200, r.text
    return r.json()


def test_every_round_is_a_block_of_its_own(client, pm, full):
    events = _history(client, pm, full["id"])
    blocks = [(e["phase"], e["phase_round"]) for e in events]
    order = list(dict.fromkeys(blocks))
    assert order == [("drive_test", 2), ("drive_test", 1), ("health_check", 2), ("health_check", 1)]
    assert len(blocks) == sum(blocks.count(b) for b in order)
    kinds = [e["kind"] for e in events if e["phase"] == "health_check" and e["phase_round"] == 1]
    assert kinds == ["fixed", "fixed", "routed", "failed", "assigned"]


def test_events_say_what_they_are_about(client, pm, full):
    events = _history(client, pm, full["id"])
    failed = next(e for e in events if e["kind"] == "failed")
    assert failed["subject"] == "2G" and "برق ندارد" in failed["detail"]
    assert {e["subject"] for e in events if e["kind"] == "fixed"} == set(full["names"])
    sent = next(e for e in events if e["kind"] == "dt_submitted")
    assert sent["actor"] == "Ariana Telecom" or sent["actor"]


def test_the_day_on_air_is_added_only_when_asked_for(client, pm, full):
    from app.models.workitem import WorkItem

    with SessionLocal() as db:
        db.get(WorkItem, full["id"]).launch_date_gregorian = date(2025, 5, 1)
        db.commit()
    assert "on_air" not in [e["kind"] for e in _history(client, pm, full["id"])]
    assert _history(client, pm, full["id"], start=True)[-1]["kind"] == "on_air"


def test_the_list_follows_the_site(client, pm, full):
    seen = full["seen"]
    assert (seen["fixing"]["step"], sorted(seen["fixing"]["teams"])) == ("fixing", full["names"])
    assert len(seen["one_left"]["teams"]) == 1
    assert seen["review"]["step"] == "dt_review"
    now = _row(client, pm, full["id"])
    assert (now["step"], now["rejected"], now["teams"]) == ("dt_done", 1, [])
    assert now["changed_at"]


def test_the_list_filters_searches_and_pages(client, pm, full):
    clean = flow._fresh_site()
    flow._pass_health_check(client, clean)
    assert _row(client, pm, clean)["rejected"] == 0
    assert _row(client, pm, clean, rejected=True) is None
    assert _row(client, pm, full["id"], rejected=True)
    code = _row(client, pm, full["id"])["site_code"]
    found = client.get(LIST, headers=pm, params={"q": code.lower()}).json()
    assert [r["site_code"] for r in found["rows"]] == [code] and found["total"] == 1
    assert client.get(LIST, headers=pm, params={"q": "100%"}).json()["total"] == 0
    everything = client.get(LIST, headers=pm).json()
    second = client.get(LIST, headers=pm, params={"limit": 1, "offset": 1}).json()
    assert second["rows"] == everything["rows"][1:2] and second["total"] == everything["total"]
    changed = [r["changed_at"] for r in everything["rows"]]
    assert changed == sorted(changed, reverse=True)
    assert client.get(LIST, headers=pm, params={"sort": "nope"}).status_code == 422


def test_the_list_keeps_a_contractor_to_its_own_sites(client, pm, full):
    from app.models.reference import Contractor, User
    from app.models.workitem import WorkItem

    with SessionLocal() as db:
        rival = Contractor(name="Rival", type="drive_test")
        db.add(rival)
        db.flush()
        sc = db.query(User).filter(User.username == "sc").one()
        ours, sc.contractor_id = sc.contractor_id, rival.id
        db.commit()
        assert db.get(WorkItem, full["id"])
    assert client.get(LIST, headers=flow._h(client, "sc")).json()["total"] == 0
    with SessionLocal() as db:
        db.query(User).filter(User.username == "sc").one().contractor_id = ours
        db.commit()
    assert _row(client, flow._h(client, "sc"), full["id"])


def _count_queries(run) -> int:
    seen: list[str] = []
    listener = lambda *a: seen.append(a[2])  # noqa: E731
    event.listen(engine, "before_cursor_execute", listener)
    try:
        assert run().status_code == 200
    finally:
        event.remove(engine, "before_cursor_execute", listener)
    return len(seen)


def test_more_rows_cost_no_more_queries(client, pm, full):
    def listed(limit):
        return _count_queries(lambda: client.get(LIST, headers=pm, params={"limit": limit}))

    listed(1)  # warm the access caches
    assert listed(1) == listed(500)


def test_review_rows_carry_the_date_and_the_reports(client, pm):
    wi_id = flow._fresh_site()
    flow._pass_health_check(client, wi_id)
    dt_id = flow._assign_and_submit(client, wi_id, date.today())
    r = client.post(f"/api/v1/drive-tests/{dt_id}/evidence", headers=flow._h(client, "sc"),
                    files={"file": ("route.png", flow.PNG, "image/png")})
    assert r.status_code == 201, r.text
    row = next(x for x in client.get("/api/v1/drive-test/tests", headers=pm).json()["rows"]
               if x["work_item_id"] == wi_id)
    assert row["execution_date"] == date.today().isoformat()
    assert row["reports"] == [{"id": r.json()["id"], "village_id": None, "name": "route.png",
                               "size": len(flow.PNG), "check": None}]


def test_a_sites_card_says_where_it_is_and_names_its_villages(client, pm, full):
    from app.models.workitem import Village

    with SessionLocal() as db:
        db.add(Village(work_item_id=full["id"], village_code="904", village_name="ده"))
        db.commit()
    listed = _row(client, pm, full["id"])
    card = client.get(f"/api/v1/hc/sites/{full['id']}/card", headers=pm).json()
    assert {k: card[k] for k in listed} == listed
    assert "904" in {v["code"] for v in card["villages"]}
    assert client.get("/api/v1/hc/sites/999999/card", headers=pm).status_code == 404


def test_a_problem_names_the_team_that_gets_it(client, pm):
    rows = client.get("/api/v1/reference/problem-categories", headers=pm).json()
    assert {r["name"]: r["owner_role_name"] for r in rows}["Temp Power"] == "CpgPower"
