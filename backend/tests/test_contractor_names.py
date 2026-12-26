"""Only companies become contractors: "DT SC" is found by its header, and the
row's own site key is never a name.

Run with:  cd backend && pytest tests/test_contractor_names.py -q
"""
import io
import os
import sys

os.environ.setdefault("DATABASE_URL", "sqlite:////tmp/uep_contractor_names_pytest.db")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON, create_engine  # noqa: E402

_pg.JSONB = JSON

import pandas as pd  # noqa: E402
import pytest  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

import app.models  # noqa: E402,F401
from app.core.database import Base  # noqa: E402
from app.models.reference import Contractor  # noqa: E402
from app.models.workitem import Assignment, Site, WorkItem  # noqa: E402
from app.services import cpm_columns as C  # noqa: E402
from app.services.cpm_import import CpmImportService  # noqa: E402

AV = C.COL_HISTORY["dt_sc"]
ROWS = [("YZ01", "Site Co", "DT Co"), ("YZ02", "Both Co", "DT Co"), ("YZ03", "Site Co", "Both Co")]


@pytest.fixture
def db():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        yield session


def _book(change=None) -> io.BytesIO:
    header = [f"c{i}" for i in range(70)]
    for field, idx in {**C.COL, **C.COL_HISTORY}.items():
        header[idx] = C.HEADERS[field]
    sheet = [header]
    for n, (site, builder, dt_sc) in enumerate(ROWS):
        row = [None] * 70
        for field, value in {"village_code": f"9{n}", "site_code": site, "site_type": "New Site",
                             "target_flag": "هدف", "site_contractor": builder}.items():
            row[C.COL[field]] = value
        row[AV], row[C.COL_HISTORY["dt_status"]] = dt_sc, "Done"
        row[C.COL_HISTORY["dt_assignment"]] = "2026-08-10"
        sheet.append(row)
    for row in sheet:
        key = "Key" if row is header else f"{row[C.COL['site_code']]}-New Site"
        if change == "inserted":
            row.insert(AV, key)
        if change == "replaced":
            row[AV] = key
    out = io.BytesIO()
    pd.DataFrame(sheet).to_excel(out, sheet_name=C.SHEET_NAME, header=False, index=False, startrow=C.HEADER_ROW)
    out.seek(0)
    return out


def _import(db, change=None) -> list[str]:
    return CpmImportService(db, None).import_file(_book(change), "cpm.xlsx").header_warnings


def _offered(db) -> list[str]:
    return sorted(c.name for c in db.query(Contractor).filter_by(type="drive_test") if c.show_in_dt)


@pytest.mark.parametrize("change", [None, "inserted"])
def test_dt_sc_is_read_wherever_its_header_is(db, change):
    assert _import(db, change) == []
    # "Both Co" is met first as a site contractor.
    assert _offered(db) == ["Both Co", "DT Co"]
    assert {wi.dt_status for wi in db.query(WorkItem)} == {"Done"}


def test_a_site_key_is_no_company_and_the_next_import_fills_the_name(db):
    assert any("DT SC" in w for w in _import(db, "replaced"))
    assert _offered(db) == []
    _import(db)
    assert _offered(db) == ["Both Co", "DT Co"]
    assert db.query(Assignment).count() == len(ROWS)


def test_a_re_import_never_replaces_a_contractor(db):
    _import(db)
    mine = Contractor(name="Mine", type="drive_test")
    item = db.query(WorkItem).join(Site).filter(Site.site_code == "YZ01").one()
    item.dt_sc_contractor = mine
    db.commit()
    _import(db)
    assert item.dt_sc_contractor is mine


@pytest.mark.parametrize("value, is_key", [
    ("YZ01", True), ("yz01-New Site", True), ("YZ01 - 90", True), ("YZ011 Co", False), ("DT Co", False), (None, False),
])
def test_site_key(value, is_key):
    assert C.is_site_key(value, "YZ01") is is_key
    assert not C.is_site_key(value, None)
