"""UEP-85: a drive test report against Resolution 283.

Run with:  cd backend && pytest tests/test_dt_report_check.py -q
"""
import os
import sys

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.services import dt_report_check  # noqa: E402
from app.services.dt_report_check import ReportProblem, check  # noqa: E402
from tests.report_fixture import report, ssv_zip  # noqa: E402

ALL = ("2G", "3G", "4G")


def run(content, extension="xlsx", code="252416", technologies=ALL):
    return check(content, extension, village_code=code, technologies=technologies, limit=50 * 1024 * 1024)


def failed(result):
    return [c["label"] for c in result["criteria"] if not c["ok"]]


def test_a_good_report_passes_twelve_criteria_and_lists_what_the_form_lacks():
    result = run(report())
    assert (result["status"], result["passed"], result["total"]) == ("green", 12, 12)
    assert "4G voice quality (MOS)" in result["missing"]
    assert result["warnings"] == []


@pytest.mark.parametrize(("counts", "averages", "label"), [
    ({"RXLEV": (960, 0, 40, 0)}, {}, "2G signal level"),
    ({"RXQUAL": (960, 0, 40, 0)}, {}, "2G signal quality"),
    ({"RSCP": (960, 0, 0, 40)}, {}, "3G signal level"),
    ({"ECIO": (890, 110, 0, 0)}, {}, "3G signal quality"),
    ({"RSRP": (960, 0, 40, 0)}, {}, "4G signal level"),
    ({"RSRQ": (890, 0, 110, 0)}, {}, "4G signal quality"),
    ({}, {"WCDMA-FTP-DL": 1499}, "3G download, average"),
    ({"WCDMA-FTP-DL": (970, 30, 0, 0)}, {}, "3G download, minimum"),
    ({}, {"WCDMA-FTP-UL": 255}, "3G upload, average"),
    ({}, {"LTE-FTP-DL": 4999}, "4G download, average"),
    ({"LTE-FTP-DL": (970, 0, 0, 30)}, {}, "4G download, minimum"),
    ({}, {"LTE-FTP-UL": 999}, "4G upload, average"),
])
def test_each_criterion_can_fail_on_its_own(counts, averages, label):
    result = run(report(counts=counts, averages=averages))
    assert result["status"] == "red" and failed(result) == [label]


@pytest.mark.parametrize(("counts", "averages"), [
    ({"RXLEV": (970, 0, 30, 0), "RXQUAL": (970, 0, 30, 0), "RSCP": (970, 0, 30, 0), "ECIO": (900, 0, 100, 0)}, {}),
    ({"RSRP": (970, 0, 30, 0), "RSRQ": (900, 0, 100, 0), "LTE-FTP-DL": (980, 20, 0, 0)}, {}),
    ({}, {"WCDMA-FTP-DL": 1500, "WCDMA-FTP-UL": 256, "LTE-FTP-DL": 5000, "LTE-FTP-UL": 1000}),
])
def test_a_value_on_the_limit_passes(counts, averages):
    assert run(report(counts=counts, averages=averages))["status"] == "green"


def test_a_lower_level_counts_only_while_the_quality_passes():
    low = {"RSRP": (900, 80, 20, 0)}
    passed = run(report(counts=low))
    assert passed["status"] == "green"
    assert next(c for c in passed["criteria"] if c["label"] == "4G signal level")["note"]
    assert failed(run(report(counts=low | {"RSRQ": (800, 200, 0, 0)}))) == ["4G signal level", "4G signal quality"]


def test_only_the_technologies_asked_of_the_site_are_checked():
    result = run(report(counts={"RSCP": (0, 0, 1000, 0)}), technologies=("2G", "4G"))
    assert result["status"] == "green" and {c["tech"] for c in result["criteria"]} == {"2G", "4G"}
    assert run(report(), technologies=())["total"] == 12


def test_a_table_without_samples_fails():
    result = run(report(counts={"RSRP": (0, 0, 0, 0)}))
    assert failed(result) == ["4G signal level"]
    assert next(c for c in result["criteria"] if not c["ok"])["value"] is None


def test_a_cover_that_disagrees_is_a_warning_not_a_result():
    result = run(report(cover_refuses=("WCDMA - FTP", "LTE - FTP")))
    assert result["status"] == "green" and "3G FTP, 4G FTP" in result["warnings"][0]


@pytest.fixture
def matching(monkeypatch):
    monkeypatch.setattr(dt_report_check, "MATCH_VILLAGE", True)


def test_a_report_is_judged_by_its_measurements_whatever_village_it_names():
    result = run(report(), code="252417")
    assert (result["status"], result["warnings"]) == ("green", [])
    assert run(report("TelGerdoo"))["warnings"] == []
    # Of several forms the worst decides, also when it names another village.
    other = report("E4818_999999_Other", counts={"RSCP": (0, 0, 1000, 0)})
    assert run(ssv_zip(other, report()), "zip")["status"] == "red"


def test_with_matching_on_a_report_of_another_village_is_refused(matching):
    with pytest.raises(ReportProblem, match="E4818_252416_TelGerdoo, not for village 252417"):
        run(report(), code="252417")
    assert "which village" in run(report("TelGerdoo"))["warnings"][0]


def test_a_table_with_looser_limits_is_refused():
    with pytest.raises(ReportProblem, match="RSRP"):
        run(report(headings={"RSRP": "RSRP  >= -112"}))
    # A city form is stricter, so it answers for a village too.
    assert run(report(headings={"RSRP": "RSRP  >= -105"}))["status"] == "green"


def test_the_report_is_found_inside_the_ssv_zip(matching):
    assert run(ssv_zip(report()), "zip")["status"] == "green"
    # A ZIP of the whole site: the village's own report counts.
    other = report("E4818_999999_Other", counts={"RSCP": (0, 0, 1000, 0)})
    assert run(ssv_zip(other, report()), "zip")["status"] == "green"
    # Two for the same village: the worse one decides.
    bad = report(counts={"RSCP": (0, 0, 1000, 0)})
    assert run(ssv_zip(report(), bad), "zip")["status"] == "red"


@pytest.mark.parametrize(("content", "extension"), [
    (ssv_zip(), "zip"), (b"PK\x03\x04 broken", "zip"), (b"PK\x03\x04 broken", "xlsx"),
    (report(without=("LTE-IDLE",)), "xlsx"),
])
def test_a_file_that_is_no_report_says_so(content, extension):
    with pytest.raises(ReportProblem):
        run(content, extension)
