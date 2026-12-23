"""UEP-83: the Drive test app's lists as Excel: one row per village, the
problem category beside the contractor's words, and only the caller's sites.

Run with:  cd backend && pytest tests/test_uep83_exports.py -q
"""
import io
import os
import sys

import pytest
from openpyxl import load_workbook

os.environ["DATABASE_URL"] = "sqlite:////tmp/uep83_exports_pytest.db"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402

from app.core import audit_actions  # noqa: E402
from app.core.database import SessionLocal  # noqa: E402
from app.models.acceptance import AuditLog  # noqa: E402
from app.models.workitem import Village  # noqa: E402
from tests import test_dt_evidence_and_history as flow  # noqa: E402
from tests.conftest import create_schema  # noqa: E402

DB_FILE = "/tmp/uep83_exports_pytest.db"
LISTS = "/api/v1/drive-test/lists"
COMMENT = "برق ندارد"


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


@pytest.fixture(scope="module")
def failed(client, pm):
    """A site with two villages, sent to a team."""
    wi_id = flow._fresh_site()
    with SessionLocal() as db:
        db.query(Village).filter(Village.work_item_id == wi_id).delete()
        db.add_all([Village(work_item_id=wi_id, village_code=c, village_name=f"ده {c}") for c in ("901", "902")])
        db.commit()
    r = client.post("/api/v1/hc/assignments", headers=pm,
                    json={"contractor_id": flow._contractor_id(), "work_item_ids": [wi_id]})
    task_id = r.json()["tasks"][0]["id"]
    client.post(f"/api/v1/hc/tasks/{task_id}/result", headers=pm, json={"technology_results": [
        {"technology": "2G", "result": "NotNormal", "comment": COMMENT}]})
    client.post(f"/api/v1/hc/tasks/{task_id}/review", headers=pm, json={"problem_categories": ["Temp Power"]})
    return wi_id


def _export(client, headers, key, ids):
    return client.post(f"{LISTS}/{key}/export", headers=headers, json={"work_item_ids": ids})


def _lines(response) -> list[dict]:
    assert response.status_code == 200, response.text
    sheet = load_workbook(io.BytesIO(response.content)).active
    head, *rows = sheet.iter_rows(values_only=True)
    return [dict(zip(head, row, strict=True)) for row in rows]


def test_problematic_has_the_category_and_the_words(client, pm, failed):
    rows = _lines(_export(client, pm, "problematic", [failed]))
    assert [r["Village ID"] for r in rows] == ["901", "902"]
    assert {r["Problem"] for r in rows} == {"Temp Power"}
    assert {r["Contractor's comment"] for r in rows} == {f"2G: {COMMENT}"}
    assert {r["Owning team"] for r in rows} == {"CPG Power"}


def test_only_the_sites_asked_for(client, pm, failed):
    other = flow._fresh_site()
    rows = _lines(_export(client, pm, "hc-assign", [other]))
    assert len({r["Site ID"] for r in rows}) == 1
    assert _lines(_export(client, pm, "hc-assign", [failed])) == []  # it waits for its fix


@pytest.mark.parametrize("key", ["dt-assign", "dt-review", "dt-with", "dt-reviewed"])
def test_every_list_builds(client, pm, key):
    assert _lines(_export(client, pm, key, [1])) == []


def test_a_contractor_and_an_unknown_list_are_refused(client, pm):
    assert _export(client, flow._h(client, "sc"), "problematic", [1]).status_code == 403
    assert _export(client, pm, "anything", [1]).status_code == 404


def test_history_filters_and_is_on_record(client, pm, failed):
    rows = _lines(client.get(f"{LISTS}/history/export.xlsx", headers=pm, params={"rejected": True}))
    assert [(r["Times rejected"], r["Now"], r["Owning team"]) for r in rows] == [(1, "Problematic", "Temp Power")]
    with SessionLocal() as db:
        entry = db.query(AuditLog).filter(AuditLog.action == audit_actions.DT_APP_EXPORT).order_by(AuditLog.id.desc()).first()
        assert entry.new_value["list"] == "history"
