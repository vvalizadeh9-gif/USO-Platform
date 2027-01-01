"""Every report that leaves UEP as a file is in the audit trail (UEP-93).

Run with:  cd backend && pytest tests/test_exports_recorded.py -q
"""
import os
import sys

import pytest

os.environ["DATABASE_URL"] = "sqlite:////tmp/uep_exports_recorded_pytest.db"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402

from app.api import acceptance, budget, daybook, drive_test, explorer, gaps, kpi, ranking  # noqa: E402
from app.core import audit_actions  # noqa: E402
from app.core.activity_labels import label  # noqa: E402
from app.core.database import SessionLocal  # noqa: E402
from app.models.acceptance import AuditLog  # noqa: E402
from tests.conftest import create_schema, login_as_role, login_form  # noqa: E402

DB_FILE = "/tmp/uep_exports_recorded_pytest.db"
API = "/api/v1"

#: path with its query -> (module, report, filters kept)
EXPORTS = {
    "/explorer/sites/export?q=W1&type=A&type=B": ("Explorer", "Sites", {"q": "W1", "type": ["A", "B"]}),
    "/drive-test/export": ("Insights", "Drive test", {}),
    "/drive-test/sites/export?bucket=done": ("Insights", "Drive test sites", {"bucket": "done"}),
    "/drive-test/dashboard/drill/export?root=pending&f=state:ongoing":
        ("Insights", "Drive test details", {"root": "pending", "f": "state:ongoing"}),
    "/acceptance/sites/export?metric=approved": ("Insights", "Acceptance sites", {"metric": "approved"}),
    "/acceptance/progress/export": ("Insights", "Acceptance progress", {}),
    "/acceptance/dashboard/export?root=remaining": ("Insights", "Acceptance", {"root": "remaining"}),
    "/kpi/month.xlsx": ("Insights", "Month", {}),
    "/kpi/area.xlsx": ("Insights", "Region", {}),
    "/kpi/status.xlsx": ("Insights", "Status", {}),
    "/kpi/status/drill.xlsx?column=dt": ("Insights", "Status details", {"column": "dt"}),
    "/kpi/status/panel/villages.xlsx?f=col:dt": ("Insights", "Status details", {"f": "col:dt"}),
    "/kpi/daybook/export.xlsx?period=week": ("Insights", "Activity", {"period": "week"}),
    "/kpi/daybook/feed.xlsx?type=ict": ("Insights", "Activity list", {"type": "ict"}),
    "/kpi/ranking/grade.xlsx?work=both": ("Insights", "Ranking", {"work": "both"}),
    "/gaps/export.xlsx": ("Insights", "Lifecycle gaps", {}),
    "/gaps/villages.xlsx?gap=pending_ict": ("Insights", "Lifecycle gaps villages", {"gap": "pending_ict"}),
    "/gaps/map/export.xlsx": ("Insights", "Map", {}),
}
#: Files recorded with an entry of their own, or that hold no report.
OWN_ENTRY = {
    "/explorer/sites/{work_item_id}/villages/export",
    "/budget/sources/{key}/template.xlsx", "/budget/sources/errors.xlsx",
}
REPORTS = (acceptance, budget, daybook, drive_test, explorer, gaps, kpi, ranking)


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
    token = client.post(f"{API}/auth/login", data=login_form(client)).cookies["uep_session"]
    return {"Admin": {"Authorization": f"Bearer {token}"},
            **{role: login_as_role(client, token, role) for role in ("PM", "CpgPower")}}


def _entries() -> list[AuditLog]:
    db = SessionLocal()
    try:
        return db.query(AuditLog).filter(AuditLog.action == audit_actions.EXPORTED).order_by(AuditLog.id).all()
    finally:
        db.close()


@pytest.mark.parametrize("path", EXPORTS)
def test_an_export_leaves_one_entry_without_its_rows(client, actors, path):
    before = len(_entries())
    who = "Admin" if path.startswith("/kpi/daybook/") else "PM"  # Activity is Admin's.
    response = client.get(API + path, headers=actors[who])
    assert response.status_code == 200, response.text
    entries = _entries()
    assert len(entries) == before + 1
    entry = entries[-1]
    module, report, filters = EXPORTS[path]
    assert (entry.module, entry.new_value) == (module, {"report": report, "filters": filters})
    assert entry.user_id is not None
    assert label(entry.action, entry.entity_type) == ("Exported a report", "export")


@pytest.mark.parametrize("path, status", [
    ("/kpi/status.xlsx", 403), ("/gaps/map/export.xlsx", 403), ("/drive-test/export", 403), ("/budget/export.xlsx", 403),
])
def test_a_refused_export_leaves_none(client, actors, path, status):
    before = len(_entries())
    assert client.get(API + path, headers=actors["CpgPower"]).status_code == status
    assert len(_entries()) == before


def test_an_export_that_fails_leaves_none(client, actors):
    before = len(_entries())
    assert client.get(f"{API}/gaps/villages.xlsx?gap=nothing", headers=actors["PM"]).status_code in (400, 422)
    # The budget has no files yet.
    assert client.get(f"{API}/budget/export.xlsx", headers=actors["PM"]).status_code == 409
    assert len(_entries()) == before


def test_no_report_is_exported_unrecorded():
    """A new export in these modules names its report, or is listed above."""
    exports = {
        route.path: route for module in REPORTS for route in module.router.routes
        if route.path.endswith(("export", ".xlsx", ".pdf"))
    }
    assert len(exports) >= len(EXPORTS)
    unrecorded = {
        path for path, route in exports.items()
        if not any(d.call.__module__ == "app.api.exports" for d in route.dependant.dependencies)
    }
    assert unrecorded == OWN_ENTRY
