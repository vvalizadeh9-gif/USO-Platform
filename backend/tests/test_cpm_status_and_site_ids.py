"""What a CPM file counts as: the ICT / CRA Status column decides approvals,
0 is a blank cell, and a "No Site ID" village is a site of its own.

Run with:  cd backend && pytest tests/test_cpm_status_and_site_ids.py -q
"""
import io
import os
import sys

os.environ.setdefault("DATABASE_URL", "sqlite:////tmp/uep_cpm_status_pytest.db")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON, create_engine  # noqa: E402

_pg.JSONB = JSON

import pandas as pd  # noqa: E402
import pytest  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

import app.models  # noqa: E402,F401
from app.core.database import Base  # noqa: E402
from app.models.acceptance import CpmChangeRequest  # noqa: E402
from app.models.acceptance_case import AcceptanceCase, AcceptanceCaseEvent  # noqa: E402
from app.models.workitem import Site, Village, WorkItem  # noqa: E402
from app.services import cpm_columns as C  # noqa: E402
from app.services.cpm_acceptance import verdicts  # noqa: E402
from app.services.cpm_apply import apply_change_request  # noqa: E402
from app.services.cpm_import import CpmImportService  # noqa: E402

ON_AIR = "راه_اندازی_دائم"
KERMAN, FARS = "کرمان", "فارس"
FULL = {"2G": "2G", "3G": "3G", "4G": "4G"}
ZERO = {"2G": "0", "3G": "0", "4G": "0"}
REQUESTED = ["2G", "3G", "4G"]


def _village_verdict(status, cells) -> str:
    said = verdicts(status, cells, REQUESTED)
    values = {said.get(tech, "Pending") for tech in REQUESTED}
    return "Rejected" if "Rejected" in values else "Approved" if values == {"Approved"} else "Pending"


@pytest.mark.parametrize("status, cells, expected", [
    ("Approved", FULL, "Approved"),
    ("Approved", ZERO, "Approved"),  # the Status column decides
    ("Pending", ZERO, "Pending"),
    ("Remain", ZERO, "Pending"),
    ("WF Letter", FULL, "Pending"),
    ("Partiall", FULL, "Pending"),
    ("Verbally Approval", ZERO, "Pending"),
    ("Reject", ZERO, "Rejected"),
    ("Reject - ReDrive", FULL, "Rejected"),
    ("reject", ZERO, "Rejected"),
    (None, FULL, "Approved"),
    ("0", FULL, "Approved"),
    (None, ZERO, "Pending"),  # 0 is blank, never a rejection
    (None, {"2G": "no"}, "Rejected"),
])
def test_the_status_column_decides(status, cells, expected):
    assert _village_verdict(status, cells) == expected


def test_part_of_a_village_stays_approved_while_the_rest_waits():
    said = verdicts("Pending", {"2G": "2G", "3G": "0", "4G": "0"}, REQUESTED)
    assert said == {"2G": "Approved", "3G": "Pending", "4G": "Pending"}


def test_a_row_that_says_nothing_changes_nothing():
    assert verdicts(None, ZERO, REQUESTED) == {}


# ----- the import ------------------------------------------------------------
@pytest.fixture
def db():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        yield session


def _row(site, village, province=KERMAN, stage="طراحی", **history) -> list:
    row = [None] * 70
    for field, value in {"site_code": site, "site_type": "New Site", "village_code": village, "province": province,
                         "target_flag": "هدف", "requested_tech": "2G3G4G", "last_stage": stage}.items():
        row[C.COL[field]] = value
    for field, value in history.items():
        row[{**C.COL, **C.COL_HISTORY}[field]] = value
    return row


def _import(db, *rows) -> None:
    header = [f"c{i}" for i in range(70)]
    for field, idx in {**C.COL, **C.COL_HISTORY}.items():
        header[idx] = C.HEADERS[field]
    out = io.BytesIO()
    pd.DataFrame([header, *rows]).to_excel(
        out, sheet_name=C.SHEET_NAME, header=False, index=False, startrow=C.HEADER_ROW)
    out.seek(0)
    CpmImportService(db, None).import_file(out, "cpm.xlsx")


def _tested(ict_status) -> list:
    return _row("KR01", "1", stage=ON_AIR, dt_status="Done", ict_status=ict_status,
                ict_2g="2G", ict_3g="3G", ict_4g="4G")


def _ict(db) -> tuple[str, str]:
    db.expire_all()
    return db.query(Village).one().ict_status, db.query(AcceptanceCase).filter_by(authority="ICT").one().state


def test_a_later_file_can_take_an_approval_back(db):
    _import(db, _tested("Approved"))
    assert _ict(db) == ("Approved", "approved")
    _import(db, _tested("WF Letter"))
    status, case = _ict(db)
    assert status != "Approved" and case == "waiting"


def test_a_case_somebody_worked_on_is_kept(db):
    _import(db, _tested("Approved"))
    case = db.query(AcceptanceCase).filter_by(authority="ICT").one()
    db.add(AcceptanceCaseEvent(case_id=case.id, kind="comment", comment="called", created_at=case.village.created_at))
    db.commit()
    _import(db, _tested("WF Letter"))
    assert _ict(db)[1] == "approved"
    assert db.query(AcceptanceCaseEvent).filter_by(kind="comment").count() == 1


def _sites(db) -> dict[str, str]:
    return {wi.site.site_code: wi.site.province.name
            for wi in db.query(WorkItem).filter(WorkItem.deleted_at.is_(None))}


def test_each_village_with_no_site_id_is_its_own_site(db):
    _import(db, _row("No Site ID", "11", KERMAN), _row("No site ID", "12", FARS), _row("KR01", "13"))
    assert _sites(db) == {"No Site ID-11": KERMAN, "No Site ID-12": FARS, "KR01": KERMAN}
    _import(db, _row("No Site ID", "11", KERMAN), _row("No site ID", "12", FARS), _row("KR01", "13"))
    assert len(_sites(db)) == 3 and db.query(CpmChangeRequest).count() == 0


def test_the_shared_site_of_an_older_import_is_split(db):
    for site_code, codes in (("No Site ID", ("11", "12")), ("No site ID", ("13",))):
        shared = WorkItem(site=Site(site_code=site_code), site_type="New Site", requested_technology="2G3G4G")
        db.add_all([Village(work_item=shared, village_code=code, target_classification="هدف") for code in codes])
    db.commit()
    _import(db, _row("No Site ID", "11", KERMAN), _row("No Site ID", "12", FARS), _row("No site ID", "13", FARS))
    assert _sites(db) == {"No Site ID-11": KERMAN, "No Site ID-12": FARS, "No Site ID-13": FARS}
    assert db.query(Village).count() == 3 and db.query(CpmChangeRequest).count() == 0


def test_a_village_that_gets_its_site_id_leaves_the_placeholder(db):
    _import(db, _row("No Site ID", "11", KERMAN), _row("KR01", "13"))
    _import(db, _row("KR02", "11", KERMAN), _row("KR01", "13"))
    change = db.query(CpmChangeRequest).one()
    assert (change.site_code, change.change_type) == ("No Site ID-11", "village_qty")
    apply_change_request(db, change)
    db.commit()
    assert set(_sites(db)) == {"KR01", "KR02"}
    assert db.query(Village).count() == 2


def test_the_first_row_of_a_site_speaks_for_it_on_every_import(db):
    """Two rows of one site that disagree gave another On air on a second import."""
    rows = (_row("KR01", "1", stage=ON_AIR), _row("KR01", "2", stage="Site Survey", requested_tech="4G"))
    for _ in range(2):
        _import(db, *rows)
        assert db.query(WorkItem).one().last_stage == ON_AIR
    assert db.query(CpmChangeRequest).count() == 0
