"""Admin > Data: the monthly file is sent once, and History has file sizes.

Run with:  cd backend && pytest tests/test_data_upload.py -q
"""
import io
import os
import sys
from datetime import datetime

import pytest
from openpyxl import Workbook, load_workbook

os.environ["DATABASE_URL"] = "sqlite:////tmp/uep_data_upload_pytest.db"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402

from app.services import cpm_columns as C  # noqa: E402
from app.services import cpm_workbook  # noqa: E402
from tests.conftest import create_schema, login_as_role, login_form, sample_cpm_path  # noqa: E402

API = "/api/v1"


@pytest.fixture(scope="module")
def client():
    if os.path.exists("/tmp/uep_data_upload_pytest.db"):
        os.remove("/tmp/uep_data_upload_pytest.db")
    create_schema()
    from app.main import app

    with TestClient(app) as c:
        yield c


def _token(client) -> str:
    return client.post(f"{API}/auth/login", data=login_form(client)).cookies["uep_session"]


@pytest.fixture(scope="module")
def admin(client) -> dict:
    return {"Authorization": f"Bearer {_token(client)}"}


@pytest.fixture(scope="module")
def workbook() -> bytes:
    path = sample_cpm_path()
    if path is None:
        pytest.skip("no CPM workbook available")
    with open(path, "rb") as f:
        return f.read()


def _recognise(client, who, content):
    return client.post(f"{API}/admin/files/recognise", headers=who, files={"file": ("cpm.xlsx", content)})


def _held(upload, name="CPM 1405-10.xlsx"):
    return {"upload": upload, "filename": name}


def test_a_recognised_cpm_file_is_checked_and_brought_in_without_being_sent_again(client, admin, workbook):
    upload = _recognise(client, admin, workbook).json()["upload"]
    seen = client.post(f"{API}/admin/cpm/preview", headers=admin, data=_held(upload))
    assert seen.status_code == 200, seen.text
    done = client.post(f"{API}/admin/cpm/import", headers=admin, data=_held(upload))
    assert done.status_code == 200, done.text
    assert done.json()["new_count"] == seen.json()["new_count"] > 0

    newest = client.get(f"{API}/admin/cpm/import-history", headers=admin).json()[0]
    assert (newest["filename"], newest["size_bytes"]) == ("CPM 1405-10.xlsx", len(workbook))
    kept = client.get(f"{API}/admin/cpm/imports/{newest['id']}/workbook", headers=admin)
    assert kept.content == workbook


@pytest.mark.parametrize("fields, status", [
    (_held("0" * 64), 409),
    ({"upload": "0" * 64}, 400),
    (_held("0" * 64, "notes.txt"), 400),
    ({}, 400),
])
def test_a_missing_or_nameless_upload_is_refused(client, admin, fields, status):
    for step in ("preview", "import"):
        r = client.post(f"{API}/admin/cpm/{step}", headers=admin, data=fields or {"x": "1"})
        assert r.status_code == status, r.text


def test_only_who_may_import_has_the_file_held(client, admin, workbook):
    pm = login_as_role(client, _token(client), "PM")
    assert _recognise(client, pm, workbook).json() == {"kind": "cpm"}
    assert client.post(f"{API}/admin/cpm/import", headers=pm, data=_held("0" * 64)).status_code == 403


def test_the_sheet_is_read_with_the_values_openpyxl_reads():
    """Dates, Shamsi text, zeros, blanks and a date far ahead, one of each."""
    book = Workbook()
    sheet = book.active
    sheet.title = C.SHEET_NAME
    for _ in range(C.HEADER_ROW):
        sheet.append([None])
    sheet.append(["text", "number", "day", "shamsi", "blank", "far"])
    sheet.append(["آسیا", 0, datetime(2025, 12, 1), "1404/09/10", None,
                  datetime(2389, 8, 8)])
    sheet.append([" padded ", 12.5, 45992, "Depreciated", "", True])
    out = io.BytesIO()
    book.save(out)
    content = out.getvalue()

    read = cpm_workbook.read_sheet(io.BytesIO(content))
    other = load_workbook(io.BytesIO(content), data_only=True)[C.SHEET_NAME]
    expected = [[None if v == "" else v for v in row] for row in
                other.iter_rows(min_row=C.HEADER_ROW + 2, values_only=True)]
    got = [[None if v != v else v for v in row] for row in read.values.tolist()]
    assert got == expected
