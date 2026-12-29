"""UEP-113: what one CPM file changed against the CPM file before it.

Run with:  cd backend && pytest tests/test_uep113_cpm_comparison.py -q
"""
import io
import os
import sys
from datetime import date, datetime

import pandas as pd
import pytest

DB_PATH = "/tmp/uep113_pytest.db"
os.environ["DATABASE_URL"] = f"sqlite:///{DB_PATH}"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402
from openpyxl import load_workbook  # noqa: E402
from sqlalchemy import delete, select  # noqa: E402

from app.core.database import SessionLocal  # noqa: E402
from app.models.cpm_comparison import CpmChange, CpmComparison, CpmComparisonTotal  # noqa: E402
from app.models.reference import Province  # noqa: E402
from app.services import cpm_columns as C  # noqa: E402
from app.services import daily_jobs  # noqa: E402
from app.services.cpm_comparison import store  # noqa: E402
from app.services.cpm_comparison.compare import compare  # noqa: E402
from app.services.cpm_comparison.sheet import read_sheet  # noqa: E402
from tests.conftest import create_schema, login_form  # noqa: E402

API = "/api/v1/admin/cpm"
PASSWORD = "Test-Fixture-Passphrase"
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
KERMAN, FARS = "کرمان", "فارس"
TARGET, SATELLITE = "هدف", "اقماری"
DESIGN, ON_AIR = "طراحی", "راه_اندازی_دائم"
WIDTH = 70
HEADER = [f"c{i}" for i in range(WIDTH)]
for _field, _at in {**C.COL, **C.COL_HISTORY}.items():
    HEADER[_at] = C.HEADERS[_field]


def _row(site, village, *, site_type="New Site", province=KERMAN, flag=TARGET, tech="2G3G4G", stage=DESIGN, **more) -> list:
    row = [None] * WIDTH
    given = {"site_code": site, "site_type": site_type, "village_code": village, "village_name": f"V{village}",
             "province": province, "target_flag": flag, "requested_tech": tech, "last_stage": stage, **more}
    for name, value in given.items():
        row[{**C.COL, **C.COL_HISTORY}[name]] = value
    return row


# --------------------------------------------------------------------------
# Two sheets, no database
# --------------------------------------------------------------------------
def _compare(old: list, new: list):
    return compare(*(read_sheet(pd.DataFrame(rows, columns=HEADER)) for rows in (old, new)))


def _lines(difference) -> list[tuple]:
    return [(c.entity, c.kind, c.place.site_code, c.place.village_code, c.field, c.old, c.new) for c in difference.changes]


def _total(difference, entity, type_, province=KERMAN) -> tuple:
    t = difference.totals[(entity, type_, province)]
    assert t.before + t.added - t.removed + t.moved_in - t.moved_out == t.now
    return t.before, t.added, t.removed, t.moved_in, t.moved_out, t.now


def test_what_came_and_what_went():
    found = _compare([_row("K1", "1"), _row("K2", "2")], [_row("K1", "1"), _row("K1", "3"), _row("K4", "4")])
    assert set(_lines(found)) == {
        ("site", "added", "K4", None, None, None, None), ("site", "removed", "K2", None, None, None, None),
        ("village", "added", "K1", "3", None, None, None), ("village", "added", "K4", "4", None, None, None),
        ("village", "removed", "K2", "2", None, None, None),
    }
    assert _total(found, "site", "New Site") == (2, 1, 1, 0, 0, 2)
    assert _total(found, "village", TARGET) == (2, 2, 1, 0, 0, 3)


def test_the_same_value_typed_another_way_is_no_change():
    old = _row("K1", "1", site_contractor="Nokia  Siemens", ict_letter_number=512, ict_letter_date="1405-07-21",
               cra_status=0, project_name="طرح يك")
    new = _row("K1", "1", site_contractor="nokia siemens", ict_letter_number="512",
               ict_letter_date=datetime(2026, 10, 13), cra_status=None, project_name="طرح یک")
    assert _lines(_compare([old], [new])) == []


def test_a_changed_value_says_from_and_to():
    old = _row("K1", "1", ict_status="Pending", households=10)
    new = _row("K1", "1", stage=ON_AIR, tech="2G3G", launch_date_greg=date(2026, 10, 13), ict_status="Approved", households=12)
    assert set(_lines(_compare([old], [new]))) == {
        ("site", "value", "K1", None, "stage", DESIGN, "راه اندازی دائم"),
        ("site", "value", "K1", None, "technology", "2G3G4G", "2G3G"),
        ("site", "value", "K1", None, "on_air", None, "1405/07/21"),
        ("village", "value", "K1", "1", "ict", "Pending", "Approved"),
        ("village", "value", "K1", "1", "households", "10", "12"),
    }


def test_a_result_without_a_status_is_read_from_the_technologies():
    found = _compare([_row("K1", "1", cra_3g="0")], [_row("K1", "1", cra_2g="2G", cra_3g="No")])
    assert _lines(found) == [("village", "value", "K1", "1", "cra", None, "2G approved · 3G rejected")]


def test_a_village_that_becomes_a_target_changes_its_type():
    found = _compare([_row("K1", "1"), _row("K1", "2", flag=SATELLITE)], [_row("K1", "1"), _row("K1", "2")])
    assert _lines(found) == [("village", "type", "K1", "2", None, SATELLITE, TARGET)]
    assert _total(found, "village", TARGET) == (1, 0, 0, 1, 0, 2)
    assert _total(found, "village", SATELLITE) == (1, 0, 0, 0, 1, 0)


def test_a_site_that_gets_its_id_is_the_same_site():
    found = _compare([_row("No Site ID", "9")], [_row("K9", "9")])
    assert _lines(found) == [
        ("site", "type", "K9", None, None, C.NO_SITE_ID, "New Site"),
        ("village", "moved", "K9", "9", None, "No Site ID-9", "K9"),
    ]
    assert found.changes[0].note == "Was No Site ID-9"
    assert _total(found, "site", C.NO_SITE_ID) == (1, 0, 0, 0, 1, 0)
    assert _total(found, "village", TARGET) == (1, 0, 0, 0, 0, 1)


def test_a_village_without_an_id_that_joins_a_known_site():
    found = _compare([_row("K1", "1"), _row("No Site ID", "9")], [_row("K1", "1"), _row("K1", "9")])
    assert _lines(found)[0] == ("site", "removed", "No Site ID-9", None, None, None, None)
    assert found.changes[0].note == "Its village is now in K1"


def test_a_site_with_another_type_is_not_a_new_site():
    found = _compare([_row("K1", "1")], [_row("K1", "1", site_type="Add Tech")])
    assert _lines(found) == [("site", "type", "K1", None, None, "New Site", "Add Tech")]


def test_a_second_type_on_the_same_site_is_a_new_one():
    found = _compare([_row("K1", "1")], [_row("K1", "1"), _row("K1", "1", site_type="Add Tech")])
    assert [line[:3] for line in _lines(found)] == [("site", "added", "K1"), ("village", "added", "K1")]
    assert found.changes[0].note == "This site has another type too"


def test_a_province_corrected_in_the_cpm_keeps_the_totals_right():
    found = _compare([_row("K1", "1")], [_row("K1", "1", province=FARS)])
    assert _total(found, "site", "New Site") == (1, 0, 0, 0, 1, 0)
    assert _total(found, "site", "New Site", FARS) == (0, 0, 0, 1, 0, 1)
    assert _lines(found) == [("site", "value", "K1", None, "province", KERMAN, FARS)]


def test_the_first_file_has_a_size_and_no_changes():
    found = compare(None, read_sheet(pd.DataFrame([_row("K1", "1")], columns=HEADER)))
    assert found.changes == [] and _total_now(found) == 1


def _total_now(found) -> int:
    return found.totals[("site", "New Site", KERMAN)].now


# --------------------------------------------------------------------------
# With the import
# --------------------------------------------------------------------------
FIRST = [_row("K1", "1"), _row("K1", "2"), _row("K2", "3"), _row("K3", "4", ict_status="Approved", ict_2g="2G"),
         _row("F1", "5", province=FARS), _row("K5", "6", flag=SATELLITE), _row("No Site ID", "7")]
SECOND = [_row("K1", "1", stage=ON_AIR), _row("K1", "8"),  # village 2 went, 8 came
          _row("K2", "3", tech="2G3G"), _row("K2", "3", site_type="Add Tech"),
          _row("K3", "4"), _row("K7", "7"),
          _row("F2", "9", province=FARS), _row("K5", "6", flag=SATELLITE, ict_status="Remain")]


def _workbook(rows) -> bytes:
    out = io.BytesIO()
    pd.DataFrame([HEADER, *rows]).to_excel(out, sheet_name=C.SHEET_NAME, header=False, index=False, startrow=C.HEADER_ROW)
    return out.getvalue()


def _login(client, username="admin", password="Admin@12345") -> dict:
    r = client.post("/api/v1/auth/login", data=login_form(client, username, password))
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.cookies['uep_session']}"}


@pytest.fixture(scope="module")
def client():
    if os.path.exists(DB_PATH):
        os.remove(DB_PATH)
    create_schema()
    from app.main import app

    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="module")
def who(client) -> dict:
    admin = _login(client)
    roles = {r["name"]: r["id"] for r in client.get("/api/v1/reference/roles", headers=admin).json()}
    with SessionLocal() as db:
        fars = db.scalar(select(Province.id).where(Province.name == FARS))

    def user(username, role, provinces=None) -> dict:
        r = client.post("/api/v1/admin/users", headers=admin, json={
            "username": username, "password": PASSWORD, "first_name": username, "family_name": role,
            "role_id": roles[role], "sees_all_provinces": provinces is None, "province_ids": provinces or []})
        assert r.status_code == 201, r.text
        return _login(client, username, PASSWORD)

    return {"admin": admin, "pm": user("cmppm", "PM"), "coord": user("cmpcoord", "Coordinator", [fars]),
            "viewer": user("cmpviewer", "Viewer")}


def _send(client, who, path, name, rows):
    return client.post(f"{API}/{path}", headers=who["admin"], files={"file": (name, _workbook(rows), XLSX)})


@pytest.fixture(scope="module")
def files(client, who) -> list[dict]:
    """Both files imported; the comparisons, the newest first."""
    for name, rows in (("CPM 1.xlsx", FIRST), ("CPM 2.xlsx", SECOND)):
        r = _send(client, who, "import", name, rows)
        assert r.status_code == 200, r.text
    return client.get(f"{API}/comparisons", headers=who["pm"]).json()


def _changes(client, headers, file_id, **params) -> list[dict]:
    r = client.get(f"{API}/comparisons/{file_id}/changes", headers=headers, params=params)
    assert r.status_code == 200, r.text
    return r.json()


def _state(client, who, files, **about) -> str:
    rows = [c for c in _changes(client, who["pm"], files[0]["id"]) if all(c[k] == v for k, v in about.items())]
    assert len(rows) == 1, rows
    return rows[0]["state"]


def test_the_totals_of_every_file(files):
    new, first = files
    assert (first["filename"], first["previous"]) == ("CPM 1.xlsx", None)
    assert [(r["type"], r["before"], r["now"]) for r in first["sites"]] == [("New Site", 0, 4), (C.NO_SITE_ID, 0, 1)]
    assert new["previous"] == {"filename": "CPM 1.xlsx"} and new["by"] and new["import_id"]
    sites = {r["type"]: r for r in new["sites"]}
    assert (sites["New Site"]["before"], sites["New Site"]["added"], sites["New Site"]["removed"],
            sites["New Site"]["moved_in"], sites["New Site"]["now"]) == (4, 1, 1, 1, 5)
    assert sites["Add Tech"]["added"] == 1
    assert {(o["entity"], o["field"], o["count"]) for o in new["other"]} >= {("site", "stage", 1), ("site", "technology", 1)}


def test_what_became_of_each_change(client, who, files):
    def state(**about):
        return _state(client, who, files, **about)

    assert state(entity="site", field="stage") == "taken"
    assert state(entity="site", field="technology") == "waiting"
    assert state(entity="site", kind="added", site_type="Add Tech") == "waiting"
    assert state(entity="village", kind="added", site_code="K1") == "waiting"
    assert state(entity="village", kind="removed", site_code="K1") == "waiting"
    assert state(entity="site", kind="removed", site_code="F1") == "stays"
    assert state(entity="village", field="ict", village_code="4") == "kept"  # a blank never takes an approval back
    assert state(entity="village", field="ict", village_code="6") == "outside"


def test_an_answer_shows_on_the_changes(client, who, files):
    waiting = client.get(f"{API}/change-requests", headers=who["pm"]).json()
    by_type = {c["change_type"]: c["id"] for c in waiting if c["site_code"] in ("K1", "K2")}
    r = client.post(f"{API}/change-requests/decide", headers=who["pm"], json={"decisions": [
        {"id": by_type["requested_tech"], "decision": "Ignored"}, {"id": by_type["site_type"], "decision": "Accepted"}]})
    assert r.status_code == 204, r.text
    assert _state(client, who, files, entity="site", field="technology") == "refused"
    assert _state(client, who, files, entity="site", kind="added", site_type="Add Tech") == "taken"
    # The import asks for its villages with the next file.
    assert _state(client, who, files, entity="village", kind="added", site_type="Add Tech") == "later"
    assert _state(client, who, files, entity="village", kind="added", site_code="K1") == "waiting"


def test_a_coordinator_sees_own_provinces_only(client, who, files):
    assert client.get(f"{API}/comparisons/provinces", headers=who["coord"]).json() == [FARS]
    own = client.get(f"{API}/comparisons", headers=who["coord"]).json()[0]
    assert [(r["type"], r["before"], r["added"], r["removed"], r["now"]) for r in own["sites"]] == [("New Site", 1, 1, 1, 1)]
    assert {c["site_code"] for c in _changes(client, who["coord"], files[0]["id"])} == {"F1", "F2"}
    assert _changes(client, who["coord"], files[0]["id"], province=KERMAN) == []
    story = client.get(f"{API}/changes", headers=who["coord"], params={"site_code": "K1", "site_type": "New Site"})
    assert story.json() == []
    assert {c["site_code"] for c in _changes(client, who["pm"], files[0]["id"], province=FARS)} == {"F1", "F2"}


def test_who_may_open_it(client, who, files):
    for path in ("comparisons", "comparisons/provinces", f"comparisons/{files[0]['id']}/changes",
                 f"comparisons/{files[0]['id']}/changes.xlsx", "changes?site_code=K1&site_type=New Site"):
        assert client.get(f"{API}/{path}", headers=who["viewer"]).status_code == 403
        assert client.get(f"{API}/{path}", headers=who["admin"]).status_code == 200
    assert client.get(f"{API}/comparisons/999/changes", headers=who["pm"]).status_code == 404


def test_the_excel_file_is_the_list_of_the_page(client, who, files):
    def rows(**params):
        r = client.get(f"{API}/comparisons/{files[0]['id']}/changes.xlsx", headers=who["pm"], params=params)
        assert r.status_code == 200 and 'filename="CPM 2_changes.xlsx"' in r.headers["content-disposition"]
        return [list(line) for line in load_workbook(io.BytesIO(r.content)).active.iter_rows(values_only=True)]

    head, *body = rows(entity="site", kind="value", field="technology")
    assert head == ["Site", "Village ID", "Village", "Province", "Type", "Change", "From", "To", "Note", "What UEP did"]
    assert [line[0] for line in body] == ["K2"] and body[0][5:8] == ["Technology", "2G3G4G", "2G3G"]
    assert [line[0] for line in rows(entity="site", type=C.NO_SITE_ID)[1:]] == ["K7"]  # the type it had
    assert {line[0] for line in rows(entity="village", find="v8")[1:]} == {"K1"}


def test_the_story_of_one_place(client, who, files):
    def story(**params):
        return client.get(f"{API}/changes", headers=who["pm"], params=params).json()

    site = story(site_code="K1", site_type="New Site")
    assert [e["file"]["filename"] for e in site] == ["CPM 2.xlsx"]
    assert [c["field"] for c in site[0]["changes"]] == ["stage"]
    village = story(site_code="K7", site_type="New Site", village_code="7")
    assert [(c["kind"], c["old"]) for c in village[0]["changes"]] == [("moved", "No Site ID-7")]


def test_a_preview_has_the_same_totals_and_writes_nothing(client, who, files):
    third = [*SECOND, _row("K8", "10")]
    said = _send(client, who, "preview", "CPM 3.xlsx", third).json()["comparison"]
    assert said["previous"] == {"filename": "CPM 2.xlsx"}
    assert {r["type"]: r["added"] for r in said["sites"]}["New Site"] == 1
    assert len(client.get(f"{API}/comparisons", headers=who["pm"]).json()) == 2


def test_files_imported_before_are_compared_later(client, who, files):
    """The files kept before this release, oldest first, each once."""
    with SessionLocal() as db:
        for model in (CpmChange, CpmComparisonTotal, CpmComparison):
            db.execute(delete(model))
        db.commit()
        assert daily_jobs.compare_kept_cpm_files(db) == 2
        assert daily_jobs.compare_kept_cpm_files(db) == 0
    again = client.get(f"{API}/comparisons", headers=who["pm"]).json()
    assert [{k: f[k] for k in ("filename", "previous", "sites", "villages")} for f in again] == [
        {k: f[k] for k in ("filename", "previous", "sites", "villages")} for f in files]
    # The answers given meanwhile are known.
    assert _state(client, who, again, entity="site", field="technology") == "refused"


def test_a_comparison_that_fails_does_not_stop_the_import(client, who, files, monkeypatch):
    def broken(*_args, **_kwargs):
        raise RuntimeError("no comparison today")

    with monkeypatch.context() as patch:
        patch.setattr(store, "save", broken)
        assert _send(client, who, "import", "CPM 3.xlsx", SECOND).status_code == 200
    with SessionLocal() as db:
        assert daily_jobs.compare_kept_cpm_files(db) == 1
    newest = client.get(f"{API}/comparisons", headers=who["pm"]).json()[0]
    assert (newest["filename"], newest["other"]) == ("CPM 3.xlsx", [])


def test_erasing_the_cpm_data_keeps_the_history(client, who, files):
    before = client.get(f"{API}/comparisons", headers=who["pm"]).json()
    r = client.post(f"{API}/wipe-data", headers=who["admin"], json={"confirm": "ERASE ALL CPM DATA"})
    assert r.status_code == 200, r.text
    after = client.get(f"{API}/comparisons", headers=who["pm"]).json()
    assert [f["filename"] for f in after] == [f["filename"] for f in before]
    assert {f["import_id"] for f in after} == {None}
    states = {c["state"] for f in after for c in _changes(client, who["pm"], f["id"])}
    assert "unanswered" in states and "waiting" not in states
    # The first file of a fresh start is compared with the last one before it.
    assert _send(client, who, "import", "CPM 4.xlsx", [*SECOND, _row("K8", "10")]).status_code == 200
    newest = client.get(f"{API}/comparisons", headers=who["pm"]).json()[0]
    assert newest["previous"] == {"filename": "CPM 3.xlsx"}
    assert {r["type"]: r["added"] for r in newest["sites"]}["New Site"] == 1


def test_erasing_all_data_erases_the_history(client, who, files):
    r = client.post("/api/v1/admin/wipe-all-data", headers=who["admin"], json={"confirm": "ERASE ALL DATA"})
    assert r.status_code == 200, r.text
    assert client.get(f"{API}/comparisons", headers=who["pm"]).json() == []
