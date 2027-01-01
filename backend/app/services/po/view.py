"""What the PO calculation page reads: the price book, the contractors, every site, and the IFS orders."""
from __future__ import annotations

from collections import Counter, defaultdict
from datetime import date

from app.core.jalali import to_shamsi

from .calc import OWN_TEAMS, PAID, PRICE_UPDATE, TYPES, Calculation, Site, _crew, order_lines
from .ifs_lines import BUYS


def _provinces(calc: Calculation) -> dict[str, dict]:
    """Every province with its region, price factor and the category it forces."""
    regions: dict[str, Counter] = defaultdict(Counter)
    for site in calc.sites.values():
        regions[site.province.upper()][site.region] += 1
    found = {}
    for name, seen in regions.items():
        region = seen.most_common(1)[0][0]
        found[name] = {"region": region, "factor": calc.book.factor(region, name), "forced": calc.book.category(region, name, None)}
    return found


def _site(calc: Calculation, site: Site) -> dict:
    """What SMART knows of a site, so that a request needs only its ID."""
    foundation, completion = _crew(site.cw)
    vendors = {"main": site.main, "sa": site.sa, "foundation": foundation, "completion": completion, "ti": site.ti}
    return {
        "province": site.province.upper(), "tower": site.tower, "flow": site.flow,
        "contractors": {k: calc.suppliers.get(v, v) for k, v in vendors.items() if v and v not in OWN_TEAMS},
    }


def _months(calc: Calculation, since: date, until: date) -> list[dict]:
    """The sites whose work reached its PO milestone, month by month, newest first."""
    names, months = {scopes: key for key, scopes in TYPES.items()}, defaultdict(list)
    for job in calc.jobs(since, until):
        if job.kind != PRICE_UPDATE:
            year, month = to_shamsi(job.day)
            months[year * 100 + month].append({"site": job.site.code, "type": names[job.scopes]})
    return [{"month": month, "rows": rows} for month, rows in sorted(months.items(), reverse=True)]


def page(calc: Calculation, since: date, until: date) -> dict:
    book = calc.book
    return {
        "year": calc.year, "bonus": book.bonus, "towers": book.towers, "shares": book.shares, "exceptions": book.exceptions, "extras": book.extras,
        "paid": {"bonus": PAID[True], "advance": PAID[False]},
        "types": {k: {"scopes": list(scopes), "share": book.share(scopes), "lines": order_lines(scopes, calc.year)} for k, scopes in TYPES.items()},
        "provinces": _provinces(calc),
        # A first value from the last order of each contractor. A person sets it from then on.
        "contractors": {s: {"category": None, "bonus": False} for s in sorted(set(calc.suppliers.values()))}
        | {s: {"category": t["category"], "bonus": t["bonus"]} for s, t in calc.terms().items()},
        "codes": calc.suppliers,
        "sites": {code: _site(calc, site) for code, site in calc.sites.items()},
        "months": _months(calc, since, until),
        "orders": {
            code: [
                {"scopes": list(calc.covers(b)), "supplier": b.supplier, "orders": b.orders, "day": b.first.isoformat(), "amount": b.amount}
                for b in orders if b.type in BUYS
            ]
            for code, orders in calc.history.items()
        },
    }
