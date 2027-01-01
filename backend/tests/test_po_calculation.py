"""PO calculation: reading IFS text, the price, what is due, and what was already bought.

Every price and site here is invented.
"""
from datetime import date

import pytest

from app.services.po import calc as po
from app.services.po.ifs_lines import SCOPES, collect, read_line
from app.services.po.price_book import PriceBook
from app.services.po.view import page

BOOK = PriceBook(
    2026, {"48": {"C": 1000, "B": 1200, "A": 1500}, "NB36": {"C": 800, "B": 900, "A": 1000}},
    {"SA": 0.05, "F": 0.45, "CWC": 0.25, "TI": 0.25}, {"GILAN": 1.0, "HORMOZGAN": 1.2}, 0.9,
    regions={"R9": 1.0}, bonus=0.1, always_a=("R10",),
)
START, END = date(2026, 3, 21), date(2027, 3, 20)
STEPS = (("20% Service", 0.2), ("80% Material", 0.8))
PAY = ((50, "CP"), (40, "PAC"), (10, "FAC"))


def order(site, head, supplier, price, number="1", day=date(2026, 8, 1), invoiced=0.0, steps=PAY):
    return [
        {"description": f"P1:[{site}]{head} - {kind} - {pct}% {at} (CO-1)", "supplier": supplier, "day": day,
         "amount": round(price * share * pct / 100), "invoiced": round(invoiced * share * pct / 100), "order": f"{number}{kind[3]}"}
        for kind, share in STEPS for pct, at in steps
    ]


def site(code="E1001", flow="Classic", **more):
    return po.Site(**{"code": code, "flow": flow, "region": "R1", "province": "GILAN", "tower": "48", "main": "ALFA",
                      "sa": "ALFA", "cp": date(2026, 12, 25), **more})


def calculation(sites, rows=()):
    return po.Calculation(sites, collect(rows), {2026: BOOK}, 2026)


def jobs(sites, rows=()):
    return calculation(sites, rows).jobs(START, END)


@pytest.mark.parametrize(("text", "type_", "scopes", "step"), [
    ("P100129:[H4743]- USO BSS Roll-Out - 2026- GF-SS3-60-A - +BND - 20% Service - 50% CP (X)", "classic", SCOPES, "cp"),
    ("P100234: [E5765] USO- Domain- 2026- TI Full- GF-SS3-54-C (DP Included)- 80% Material- 40% PAC- (X)", "domain", ("TI",), "pac"),
    ("P1: [E5765] USO- Domian- 2026- SA- GF-SS3-54-C- 80% Material- 70% SAC", "domain", ("SA",), "sac"),
    ("P1: E5765-USO-CW Domain 2024 - 80% Material - 50% DP", "domain", ("F", "CWC"), "dp"),
    ("P1: [E5765] USO- Domain- 2026- CW Completion/Tower Erection - GF-SS3-54- 80% Material- 50% SOA", "domain", ("CWC",), "soa"),
    ("P1:[H7630]-USO BSS Roll-Out - GF-NBD-36-Delta-C-A- 2026 - 80% Material - 50% CP", "delta", SCOPES, "cp"),
    ("P1: [E5765] USO- Access Road- Domain-2026- 80% Material- 80% JCC", "road", (), "jcc"),
])
def test_reads_an_ifs_line(text, type_, scopes, step):
    line = read_line(text)
    assert (line.type, line.scopes, line.step) == (type_, scopes, step)
    assert line.site and line.kind


def test_unknown_text_is_not_a_purchase():
    assert read_line(None).type == "other"
    assert collect([{"description": "Laptop", "supplier": "X", "amount": 1, "order": "1", "day": START}]) == {}


def test_price_follows_tower_region_share_and_bonus():
    assert BOOK.price("48", "A", BOOK.factor("R3", "HORMOZGAN"), ("TI",), False) == 450
    assert BOOK.price("48", "C", BOOK.factor("R9", "KHUZESTAN"), SCOPES, True) == 1100
    assert BOOK.factor("R4", "MARKAZI") == 0.9
    assert BOOK.factor("R1", "GILANSHAH") == 0.9
    assert BOOK.factor("R6", "Gilan&Other") == 1.0
    assert BOOK.category("R10", "KERMAN", "C") == "A"


def test_classic_star_and_domain_split_by_contractor_and_day():
    star, domain = site("E1001", "Classic*", sa="BETA"), site("E1002", "Domain", sa="BETA", cw="ALFA+GAMA", ti="DELTA", erection=date(2027, 1, 5), soa=None)
    found = jobs([star, domain])
    assert [(j.site.code, j.kind, j.left, j.vendor) for j in found] == [
        ("E1001", "classic_star", ("F", "CWC", "TI"), "ALFA"), ("E1001", "domain", ("SA",), "BETA"),
        ("E1002", "domain", ("SA",), "BETA"), ("E1002", "domain", ("F",), "ALFA"), ("E1002", "domain", ("CWC",), "GAMA"),
    ]
    assert found[0].prices["C"] == 950


def test_bought_scopes_are_never_priced_again():
    rows = [*order("E1001", " USO- Domain- 2026- SA- GF-SS3-48-C", "Alfa Co", 50, "1", steps=((20, "CP"), (70, "SAC"), (10, "FAC"))),
            *order("E1001", " USO- Domain- 2026- Foundation+CW Completion/Tower Erection- GF-SS3-48-C", "Alfa Co", 700, "2"),
            *order("E1003", "- USO BSS Roll-Out - 2026- GF-SS3-48-C", "Alfa Co", 1000, "3")]
    partly, issued = jobs([site("E1001"), site("E1003")], rows)
    assert (partly.status, partly.left, partly.kind, partly.prices["C"]) == ("partly", ("TI",), "domain", 250)
    assert (issued.status, issued.left) == ("issued", ())


def test_the_amount_shows_a_classic_order_without_sa():
    rows = order("E1001", "- USO BSS Roll-Out - 2026- GF-SS3-48-C", "Alfa Co", 950)
    main, sa = jobs([site("E1001", "Classic*", sa="BETA")], rows)
    assert (main.status, sa.status, sa.left) == ("issued", "new", ("SA",))
    [lone] = jobs([site("E1001")], rows)
    assert (lone.status, lone.notes) == ("check", ["sa open"])


def test_half_bought_from_a_contractor_who_left_needs_a_check():
    rows = order("E1001", " USO- Domain- 2026- TI Full- GF-SS3-48-C", "Old Co", 250, steps=((50, "SOA"),))
    [job] = [j for j in jobs([site("E1001", "Domain", sa="CPG_SUPERVISOR", cw="ALFA", ti="ALFA", cp=None, soa=date(2026, 12, 25))], rows)]
    assert (job.status, job.notes) == ("check", ["unfinished"])


def test_own_team_gets_no_po_and_missing_tower_gives_no_price():
    [job] = jobs([site("E1001", "Domain", tower=None, sa="CPG_SUPERVISOR", cw="ALFA")])
    assert job.scopes == ("F", "CWC") and job.prices == {} and job.notes == ["tower"]


def test_ti_price_update_is_the_rise_since_the_old_book():
    rows = order("E1001", "- USO BSS Roll-Out - 2025- GF-SS3-48-C", "Alfa Co", 600, day=date(2025, 9, 1))
    old = site("E1001", cp=date(2025, 8, 1), soa=date(2026, 12, 25))
    [job] = jobs([old], rows)
    assert (job.kind, job.prices, job.supplier) == ("ti_update", {"C": 100}, "Alfa Co")
    paid = order("E1001", "- USO BSS Roll-Out - 2026 TI Part Delta- GF-SS3-48-C", "Alfa Co", 100, "9")
    assert jobs([old], [*rows, *paid])[0].status == "issued"


def test_terms_come_from_the_newest_order_and_skip_forced_a():
    rows = [*order("E1001", "- USO BSS Roll-Out - 2026- GF-SS3-48-B - +BND", "Alfa Co", 1320, "1"),
            *order("E1002", "- USO BSS Roll-Out - 2026- GF-SS3-48-A", "Alfa Co", 1350, "2", date(2026, 9, 1))]
    terms = calculation([site("E1001"), site("E1002", region="R10", province="KERMAN")], rows).terms()["Alfa Co"]
    assert (terms["category"], terms["bonus"]) == ("B", False)


@pytest.mark.parametrize("key", po.TYPES)
def test_lines_of_every_type_add_up(key):
    lines = po.order_lines(po.TYPES[key], 2026)
    assert len(lines) == 6 and sum(line["share"] for line in lines) == pytest.approx(1)


def test_lines_use_the_words_of_ifs():
    assert po.order_lines(SCOPES, 2026)[0]["text"] == "P100129:[{site}]- USO BSS Roll-Out - 2026- {tower}-{category} - {paid} - 20% Service - 50% CP"
    assert po.order_lines(("SA",), 2026)[1]["text"] == "P100129:[{site}] USO- Domain- 2026- SA- {tower}-{province}-{category} {paid}- 20% Service - 70% SAC"


def test_the_page_has_what_a_request_needs():
    rows = order("E1001", "- USO BSS Roll-Out - 2026- GF-SS3-48-B - +BND", "Alfa Co", 1320)
    data = page(calculation([site(), site("E1002", flow="Domain", cw="ALFA+BETA", ti="CPG_SUPERVISOR", main="", tower=None)], rows), START, END)
    assert data["provinces"] == {"GILAN": {"region": "R1", "factor": 1.0, "forced": None}}
    assert data["contractors"] == {"Alfa Co": {"category": "B", "bonus": True}}
    assert data["sites"]["E1002"]["contractors"] == {"sa": "Alfa Co", "foundation": "Alfa Co", "completion": "BETA"}
    assert data["months"] == [{"month": 140510, "rows": [{"site": "E1001", "type": "classic"}, {"site": "E1002", "type": "sa"}, {"site": "E1002", "type": "foundation"}]}]
    assert data["types"]["star_ti"]["share"] == pytest.approx(0.75)
    [bought] = data["orders"]["E1001"]
    assert (bought["scopes"], bought["orders"], bought["amount"]) == (list(SCOPES), ["1 "], 1320)
