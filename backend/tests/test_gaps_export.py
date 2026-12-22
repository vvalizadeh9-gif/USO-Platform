"""Lifecycle Gaps export (``GET /gaps/villages.xlsx``): the villages behind a
figure, as a spreadsheet.

The property that matters: **the file for a figure has that figure's row
count.** It is asserted for every exportable gap under every lens, against
every owner row the overview returns, and against the country total -- so a
drawer row, the tile above it and the file behind either cannot disagree.

The data is the overview's hand-worked seed (``test_gaps_overview._seed``),
which already holds every awkward case: a province-less site, a work item
with no contractor, a repeated village code, and villages the universe must
exclude.

Run with:  cd backend && pytest tests/test_gaps_export.py -q
"""
# The `actors` fixture is imported from the overview tests and then named as a
# test parameter, which is how pytest injects it; pyflakes reads that as a
# redefinition.
# ruff: noqa: F811
import io
import os
import sys

import pytest

os.environ["DATABASE_URL"] = "sqlite:////tmp/uep_gaps_export_pytest.db"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402
from openpyxl import Workbook, load_workbook  # noqa: E402

from app.services import gap_export, gaps  # noqa: E402
from tests.conftest import create_schema  # noqa: E402
from tests.test_gaps_overview import (  # noqa: E402, F401  (actors is a fixture)
    ALPHA,
    GAPS,
    MAZANDARAN,
    TEHRAN,
    TOTALS,
    _overview,
    _seed,
    actors,
)

URL = "/api/v1/gaps/villages.xlsx"


@pytest.fixture(scope="module")
def client():
    create_schema()
    from app.main import app

    with TestClient(app) as c:
        _seed()
        yield c


def _export(client, headers, **params):
    response = client.get(URL, headers=headers, params=params)
    assert response.status_code == 200, response.text
    book = load_workbook(io.BytesIO(response.content))
    return response, book


def _villages(book) -> list[dict]:
    rows = list(book["Villages"].iter_rows(values_only=True))
    header, body = rows[0], rows[1:]
    return [dict(zip(header, row, strict=True)) for row in body]


def _count(client, headers, **params) -> int:
    response, book = _export(client, headers, **params)
    count = len(_villages(book))
    assert int(response.headers["x-village-count"]) == count
    return count


# ----- One figure, one file ----------------------------------------------


def _figure(payload: dict, gap: str) -> int:
    if gap in payload["gaps"]:
        return payload["gaps"][gap]["count"]
    return payload["totals"][gap]


@pytest.mark.parametrize("gap", list(gaps.EXPORTS))
def test_the_country_file_has_the_country_figure(client, actors, gap):
    payload = _overview(client, actors["pm"])
    assert _count(client, actors["pm"], gap=gap) == _figure(payload, gap)


@pytest.mark.parametrize("lens", gaps.LENSES)
def test_every_owner_row_exports_exactly_its_count(client, actors, lens):
    """Every gap × every row of this lens: the drawer's number and the file
    behind it agree, attribution rows included."""
    payload = _overview(client, actors["pm"], lens=lens)
    problems = []
    for gap in gaps.GAP_KEYS:
        for row in payload["rows"][gap]:
            got = _count(client, actors["pm"], gap=gap, lens=lens, key=row["name"])
            if got != row["count"]:
                problems.append(f"{lens}/{gap}/{row['name']}: file {got}, row {row['count']}")
    assert not problems, "\n".join(problems)


def test_the_hand_worked_figures_come_out_of_the_files(client, actors):
    for gap, figure in GAPS.items():
        assert _count(client, actors["pm"], gap=gap) == figure["count"], gap
    assert _count(client, actors["pm"], gap="ict_approved") == TOTALS["ict_approved"]
    assert _count(client, actors["pm"], gap="cra_approved") == TOTALS["cra_approved"]
    # The Mojri tiles' "approved in UEP": every approved village, drive test
    # done or not.
    assert _count(client, actors["pm"], gap="ict_approved_all") == TOTALS["ict_approved_all"]
    assert _count(client, actors["pm"], gap="cra_approved_all") == TOTALS["cra_approved_all"]


def test_attribution_rows_are_exported_not_dropped(client, actors):
    _, book = _export(client, actors["pm"], gap="pending_ict", lens="province", key="Unknown province")
    assert book["Villages"].max_row == 1  # WI3 is fully approved: no pending ICT
    _, book = _export(client, actors["pm"], gap="ict_approved", lens="province", key="Unknown province")
    rows = _villages(book)
    assert len(rows) == 2
    assert {row["Attribution"] for row in rows} == {gaps.UNKNOWN_PROVINCE}
    assert {row["Province"] for row in rows} == {"Unknown province"}

    _, book = _export(client, actors["pm"], gap="pending_ict", lens="contractor", key="Unassigned")
    rows = _villages(book)
    assert len(rows) == 1
    assert rows[0]["Contractor"] == "Unassigned"
    assert rows[0]["Attribution"] == gaps.UNASSIGNED


def test_a_repeated_village_code_is_two_rows(client, actors):
    _, book = _export(client, actors["pm"], gap="ict_approved")
    codes = [row["Village ID"] for row in _villages(book)]
    assert codes.count("V1-00") == 2


# ----- Map scopes ---------------------------------------------------------


def test_a_province_scope_is_that_provinces_villages(client, actors):
    # Pending ICT by province, hand-worked: Tehran 9, Mazandaran 1.
    assert _count(client, actors["pm"], gap="pending_ict", scope=f"province:{TEHRAN}") == 9
    assert _count(client, actors["pm"], gap="pending_ict", scope=f"province:{MAZANDARAN}") == 1


def test_a_region_scope_is_the_sum_of_its_provinces(client, actors):
    # Tehran and Mazandaran are both North.
    assert _count(client, actors["pm"], gap="pending_ict", scope="region:North") == 10


def test_a_scope_and_an_owner_narrow_together(client, actors):
    assert _count(
        client, actors["pm"], gap="pending_ict", scope=f"province:{TEHRAN}",
        lens="contractor", key=ALPHA,
    ) == 8


_STRETCH_GAPS = {
    "ict": {"approved": "ict_approved", "pending": "pending_ict"},
    "cra": {"approved": "cra_approved", "pending": "pending_cra"},
}


def test_every_map_panel_number_exports_exactly_its_count(client, actors):
    """The coverage map's panels: each shape's ICT and CRA village counts
    against the file behind them. (Site counts are plain numbers: the export
    lists villages.)"""
    payload = client.get("/api/v1/gaps/map", headers=actors["pm"]).json()
    shapes = [
        (f"province:{p['key']}", p["detail"]) for p in payload["provinces"]
        if p["key"] and p["detail"]["delivery"]["dt"]["villages"]
    ] + [
        (f"region:{r['name']}", r["detail"]) for r in payload["regions"]
        if r["attribution"] == gaps.OWNED and r["detail"]["delivery"]["dt"]["villages"]
    ]
    assert shapes, "the seed should put villages on the map"
    problems = []
    for scope, detail in shapes:
        for stretch, figures in _STRETCH_GAPS.items():
            for counter, gap in figures.items():
                got = _count(client, actors["pm"], gap=gap, scope=scope)
                want = detail[stretch][counter]["villages"]
                if got != want:
                    problems.append(f"{scope}/{gap}: file {got}, panel {want}")
    assert not problems, "\n".join(problems)


# ----- The workbook -------------------------------------------------------


def test_the_villages_sheet_has_the_columns_a_filter_and_a_frozen_header(client, actors):
    _, book = _export(client, actors["pm"], gap="pending_cra")
    assert book.sheetnames == ["Villages", "Summary"]
    sheet = book["Villages"]
    header = [cell.value for cell in sheet[1]]
    assert header == [title for title, _, _ in gap_export.COLUMNS]
    assert all(cell.font.bold for cell in sheet[1])
    assert all(cell.fill.fgColor.rgb == "00FFCC00" for cell in sheet[1])
    assert sheet.freeze_panes == "B2"
    assert sheet.auto_filter.ref == f"A1:O{GAPS['pending_cra']['count'] + 1}"


def test_the_row_says_who_owns_the_village_and_where_it_stands(client, actors):
    _, book = _export(client, actors["pm"], gap="cra_remained", lens="province", key="Mazandaran")
    [row] = _villages(book)
    assert row["Village ID"] == "V2-0"
    assert (row["Site ID"], row["Drive test"]) == ("S-MAZ", "Done")
    assert row["Province"] == "Mazandaran"
    assert row["CRA region"] == "North"
    assert row["Regional manager"] == "Nobakht"
    assert row["Coordinator"] == "Amir"
    assert row["Contractor"] == "DT-Beta"
    assert (row["ICT status"], row["CRA status"]) == ("Approved", "Pending")
    assert row["Mojri status"] == "ICT missing · CRA missing"
    assert row["Attribution"] == gaps.OWNED


def test_the_summary_says_what_the_file_is(client, actors):
    _, book = _export(client, actors["pm"], gap="pending_ict", lens="coordinator", key="Amir")
    summary = {row[0]: row[1] for row in book["Summary"].iter_rows(values_only=True)}
    assert summary["Figure"] == "Pending ICT approval"
    assert summary["Filter"] == "PSO Coordinator = Amir"
    assert summary["Villages"] == 10
    assert summary["Exported (Jalali)"].startswith("14")
    assert summary["Exported (Gregorian)"].endswith("UTC")
    assert "test_pm" in summary["Exported by"]

    _, book = _export(client, actors["pm"], gap="pending_ict")
    summary = {row[0]: row[1] for row in book["Summary"].iter_rows(values_only=True)}
    assert summary["Filter"] == "All villages"


def test_the_filename_is_ascii_and_names_the_filter(client, actors):
    response, _ = _export(client, actors["pm"], gap="pending_cra", lens="coordinator", key="Amir")
    disposition = response.headers["content-disposition"]
    assert disposition.startswith('attachment; filename="uep-pending-cra-coordinator-amir-14')
    assert disposition.isascii()

    response, _ = _export(client, actors["pm"], gap="pending_ict", scope=f"province:{TEHRAN}")
    assert 'filename="uep-pending-ict-province-tehran-' in response.headers["content-disposition"]

    response, _ = _export(client, actors["pm"], gap="pending_ict", lens="contractor", key="پیشرو فن")
    assert response.headers["content-disposition"].isascii()


def test_a_large_export_is_streamed_and_still_whole(client, actors, monkeypatch):
    monkeypatch.setattr(gap_export, "STREAM_THRESHOLD_ROWS", 1)
    response, book = _export(client, actors["pm"], gap="pending_ict")
    assert "content-length" not in response.headers
    assert len(_villages(book)) == GAPS["pending_ict"]["count"]


# ----- Who may export what ------------------------------------------------


def test_admin_is_refused(client, actors):
    assert client.get(URL, headers=actors["admin"], params={"gap": "pending_ict"}).status_code == 403


def test_a_non_pm_gets_only_their_own_villages(client, actors):
    # RM Allahyar owns Tehran: 9 pending ICT (see the overview test).
    assert _count(client, actors["rm"], gap="pending_ict") == 9
    assert _count(client, actors["rm"], gap="pending_ict", lens="rm", key="Allahyar") == 9
    # Contractor Alpha: WI1 + WI3.
    assert _count(client, actors["contractor"], gap="pending_ict") == 8


@pytest.mark.parametrize(
    "actor, params",
    [
        ("rm", {"lens": "rm", "key": "Pirayesh"}),
        ("rm", {"lens": "coordinator", "key": "Hossein"}),
        ("rm", {"lens": "province", "key": "Mazandaran"}),
        ("coordinator", {"lens": "coordinator", "key": "Hossein"}),
        ("contractor", {"lens": "contractor", "key": "DT-Beta"}),
    ],
)
def test_a_non_pm_asking_for_somebody_elses_villages_is_refused(client, actors, actor, params):
    response = client.get(URL, headers=actors[actor], params={"gap": "pending_ict", **params})
    assert response.status_code == 403, response.text


def test_a_non_pm_may_narrow_within_their_own_villages(client, actors):
    # Coordinator Amir holds Tehran and Mazandaran; Mazandaran is his.
    assert _count(
        client, actors["coordinator"], gap="pending_ict", lens="province", key="Mazandaran"
    ) == 1


@pytest.mark.parametrize(
    "params",
    [
        {"gap": "everything"},
        {"gap": "pending_ict", "lens": "country", "key": "x"},
        {"gap": "pending_ict", "lens": "rm"},
        {"gap": "pending_ict", "key": "Allahyar"},
        {"gap": "pending_ict", "scope": "city:Tehran"},
        {"gap": "pending_ict", "scope": "province:"},
    ],
)
def test_a_malformed_request_is_refused(client, actors, params):
    assert client.get(URL, headers=actors["pm"], params=params).status_code == 422


# ----- The list in the side panel (GET /gaps/villages) --------------------

LIST_URL = "/api/v1/gaps/villages"
PAGE_URL = "/api/v1/gaps/export.xlsx"


def _list(client, headers, **params) -> dict:
    response = client.get(LIST_URL, headers=headers, params=params)
    assert response.status_code == 200, response.text
    return response.json()


@pytest.mark.parametrize("lens", gaps.LENSES)
def test_every_owner_row_lists_exactly_its_count(client, actors, lens):
    """The number clicked, the list's total and the rows it gives are one
    figure, rows that belong to nobody included."""
    payload = _overview(client, actors["pm"], lens=lens)
    for gap in gaps.GAP_KEYS:
        assert _list(client, actors["pm"], gap=gap)["total"] == payload["gaps"][gap]["count"]
        for row in payload["rows"][gap]:
            listed = _list(client, actors["pm"], gap=gap, lens=lens, key=row["name"])
            assert (listed["total"], len(listed["rows"])) == (row["count"], row["count"]), (gap, row)


def test_the_pages_of_a_list_are_the_file_in_its_order(client, actors):
    _, book = _export(client, actors["pm"], gap="pending_cra")
    pages = [
        _list(client, actors["pm"], gap="pending_cra", limit=4, offset=offset)
        for offset in range(0, 16, 4)
    ]
    rows = [row for page in pages for row in page["rows"]]
    assert [len(page["rows"]) for page in pages] == [4, 4, 3, 0]
    assert {page["total"] for page in pages} == {GAPS["pending_cra"]["count"]}
    assert len({row["id"] for row in rows}) == len(rows)
    assert [row["village_code"] for row in rows] == [row["Village ID"] for row in _villages(book)]


def test_a_listed_village_has_its_site_and_where_it_stands(client, actors):
    [row] = _list(client, actors["pm"], gap="cra_remained", lens="province", key="Mazandaran")["rows"]
    assert (row["village_code"], row["site_code"], row["province"]) == ("V2-0", "S-MAZ", "Mazandaran")
    assert (row["contractor"], row["ict_status"], row["cra_status"]) == ("DT-Beta", "Approved", "Pending")
    assert row["work_item_id"]
    assert "mojri" not in row


@pytest.mark.parametrize("gap", ["ict_missing_in_mojri", "cra_missing_in_mojri"])
def test_a_mojri_list_says_missing_or_unclear(client, actors, gap):
    states = [row["mojri"] for row in _list(client, actors["pm"], gap=gap)["rows"]]
    assert states.count("needs_look") == GAPS[gap]["needs_look"]
    assert set(states) == {"needs_look", "not_in_tracker"}


@pytest.mark.parametrize(
    "actor, params, status",
    [
        ("admin", {}, 403),
        ("rm", {"lens": "rm", "key": "Pirayesh"}, 403),
        ("rm", {"lens": "province", "key": "Mazandaran"}, 403),
        ("contractor", {"lens": "contractor", "key": "DT-Beta"}, 403),
        ("rm", {"gap": "ict_missing_in_mojri"}, 403),
        ("contractor", {"gap": "cra_missing_in_mojri"}, 403),
        ("pm", {"gap": "everything"}, 422),
        ("pm", {"limit": 101}, 422),
        ("pm", {"offset": -1}, 422),
        ("pm", {"lens": "rm"}, 422),
    ],
)
def test_the_list_refuses_what_the_file_refuses(client, actors, actor, params, status):
    response = client.get(LIST_URL, headers=actors[actor], params={"gap": "pending_ict", **params})
    assert response.status_code == status, response.text


def test_a_non_pm_lists_only_their_own_villages(client, actors):
    assert _list(client, actors["rm"], gap="pending_ict")["total"] == 9
    assert _list(client, actors["coordinator"], gap="pending_ict", lens="province", key="Mazandaran")["total"] == 1


# ----- The page's own file (GET /gaps/export.xlsx) ------------------------


def _page(client, headers):
    response = client.get(PAGE_URL, headers=headers)
    assert response.status_code == 200, response.text
    return response, load_workbook(io.BytesIO(response.content))


_LENS_SHEETS = {"province": "Provinces", "coordinator": "Coordinators", "region": "CRA regions",
                "rm": "Regional managers"}


@pytest.mark.parametrize("actor", ["pm", "rm", "coordinator", "contractor"])
def test_the_page_file_totals_are_the_cards(client, actors, actor):
    _, book = _page(client, actors[actor])
    assert book.sheetnames == [*_LENS_SHEETS.values(), "Villages"]
    for lens, name in _LENS_SHEETS.items():
        payload = _overview(client, actors[actor], lens=lens)
        shown = list(payload["gaps"])
        header, *rows, total = book[name].iter_rows(values_only=True)
        assert list(header[1:]) == [gaps.EXPORT_TITLES[gap] for gap in shown]
        assert total == ("Total", *(payload["gaps"][gap]["count"] for gap in shown))
        for column, gap in enumerate(shown, start=1):
            held = {row["name"]: row["count"] for row in payload["rows"][gap] if row["count"]}
            assert {row[0]: row[column] for row in rows if row[column]} == held, (lens, gap)
        # The total stays under the rows when they are sorted.
        assert book[name].auto_filter.ref.endswith(str(len(rows) + 1))


def test_the_page_file_lists_each_open_village_once(client, actors):
    response, book = _page(client, actors["pm"])
    rows = _villages(book)
    ids = {
        row["id"] for gap in gaps.GAP_KEYS for row in _list(client, actors["pm"], gap=gap)["rows"]
    }
    assert len(rows) == len(ids) == int(response.headers["x-village-count"])
    # An approved village is compared with Mojri before its drive test, too.
    assert {row["Drive test"] for row in rows} == {"Done", "Not done"}
    assert any("unclear in file" in row["Mojri status"] for row in rows)


def test_the_page_file_leaves_mojri_out_for_a_role_without_it(client, actors):
    _, book = _page(client, actors["rm"])
    headers = [cell.value for sheet in book for cell in sheet[1]]
    assert not [text for text in headers if "Mojri" in text]


def test_the_page_file_leaves_mojri_out_before_an_import(client, actors, monkeypatch):
    monkeypatch.setattr(gaps, "last_mojri_import", lambda db: None)
    _, book = _page(client, actors["pm"])
    headers = [cell.value for sheet in book for cell in sheet[1]]
    assert not [text for text in headers if "Mojri" in text]


def test_the_page_file_is_refused_to_admin(client, actors):
    assert client.get(PAGE_URL, headers=actors["admin"]).status_code == 403


def test_no_cell_is_read_as_a_formula(client, actors):
    book = Workbook(write_only=True)
    gap_export.add_villages(book, [{"village_code": "=1+1", "village_name": "=2+2"}])
    sheet = load_workbook(gap_export.finish(book, 1).file)["Villages"]
    assert [cell.data_type for cell in sheet[2][:2]] == ["s", "s"]
