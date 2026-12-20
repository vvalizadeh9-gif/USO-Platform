"""UEP-64: the CPM import keeps ICT/CRA Status text and dates recent approvals
from the letter date columns. Pure unit tests: no database is touched.

Run with:  cd backend && pytest tests/test_uep64_cpm_acceptance_status.py -q
"""
import os
import sys
from datetime import date, datetime

os.environ.setdefault("DATABASE_URL", "sqlite:////tmp/uep_uep64_pytest.db")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import pytest  # noqa: E402

from app.core import jalali  # noqa: E402
from app.models.acceptance import Acceptance  # noqa: E402
from app.models.workitem import Village  # noqa: E402
from app.services import cpm_columns as C  # noqa: E402
from app.services.cpm_import import CpmImportService, cpm_letter_day, letter_cutoff  # noqa: E402

TODAY = jalali.from_shamsi_date(1405, 9, 28)  # 19 Dec 2026
MEHR_21 = jalali.from_shamsi_date(1405, 7, 21)


@pytest.mark.parametrize("cell, expected", [
    (datetime(2026, 10, 13), MEHR_21),
    ("1405-07-21", MEHR_21),
    ("1405/07/21", MEHR_21),
    ("2026-10-13", MEHR_21),
    ((MEHR_21 - date(1899, 12, 30)).days, MEHR_21),  # an Excel day number
    (0, None),
    ("0", None),
    ("Depreciated", None),
    (None, None),
    (float("nan"), None),
])
def test_letter_dates_read_every_shape_in_the_file(cell, expected):
    assert cpm_letter_day(cell) == expected


def test_letter_dates_are_read_from_the_start_of_this_shamsi_year():
    assert letter_cutoff(TODAY) == (1405, 1)
    assert letter_cutoff(jalali.from_shamsi_date(1405, 2, 5)) == (1405, 1)


def _service() -> CpmImportService:
    service = CpmImportService.__new__(CpmImportService)
    service._today = TODAY
    service._letter_cutoff = letter_cutoff(TODAY)
    service._acceptance_touched = set()
    return service


def _row(**cells) -> list:
    raw = [None] * 70
    for key, value in cells.items():
        raw[C.COL_HISTORY[key]] = value
    return raw


def _village(*acceptances) -> Village:
    village = Village(village_code="V1")
    village.acceptances = list(acceptances)
    return village


def test_status_text_is_kept_and_a_blank_cell_keeps_it():
    service, village = _service(), _village()
    service._apply_acceptance(_row(ict_status=" Reject  - ReDrive", cra_status="Remain"), village)
    assert (village.cpm_ict_status, village.cpm_cra_status) == ("Reject - ReDrive", "Remain")
    service._apply_acceptance(_row(), village)
    assert village.cpm_cra_status == "Remain"


def test_a_recent_letter_dates_the_approval():
    service, village = _service(), _village()
    service._apply_acceptance(
        _row(ict_2g="2G", ict_3g="3G", ict_4g="4G", ict_letter_date="1405-07-21",
             cra_2g="2G", cra_3g="3G", cra_4g="4G", cra_letter_date="1404-03-04"),
        village,
    )
    by_tech = {a.technology: a for a in village.acceptances}
    assert all(a.ict_date == MEHR_21 for a in by_tech.values())
    # Last year: stays in the opening balance.
    assert all(a.cra_date is None for a in by_tech.values())


def test_an_existing_or_app_decided_date_is_never_overwritten():
    kept = date(2026, 11, 1)
    dated = Acceptance(technology="2G", ict_status="Approved", cra_status="Pending", ict_date=kept)
    app = Acceptance(technology="3G", ict_status="Approved", cra_status="Pending", ict_source="App")
    village = _village(dated, app)
    _service()._apply_acceptance(_row(ict_letter_date="1405-07-21"), village)
    assert dated.ict_date == kept and app.ict_date is None


def test_a_letter_date_never_dates_a_rejection_or_a_future_day():
    village = _village()
    _service()._apply_acceptance(_row(ict_2g=0, ict_letter_date="1405-07-21"), village)
    assert all(a.ict_date is None for a in village.acceptances)
    village = _village()
    _service()._apply_acceptance(_row(ict_2g="2G", ict_letter_date="1405-10-05"), village)
    assert all(a.ict_date is None for a in village.acceptances)
