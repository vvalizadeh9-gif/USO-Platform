"""What the PO calculation page reads: jobs, contractor terms, repeats, and every site."""
from __future__ import annotations

from datetime import date

from app.core.jalali import to_shamsi

from .calc import ERECTION, PAID, Calculation, Job, due, order_lines, repeats
from .ifs_lines import Bought


def _purchase(calc: Calculation, bought: Bought) -> dict:
    return {
        "type": bought.type, "scopes": list(calc.covers(bought)), "supplier": bought.supplier, "orders": bought.orders,
        "day": bought.first.isoformat(), "amount": bought.amount, "percent": round(bought.parts * 100),
        "invoiced": sum(o.invoiced for o in bought.by_order.values()),
    }


def _job(calc: Calculation, job: Job) -> dict:
    site = job.site
    year, month = to_shamsi(job.day)
    return {
        "key": f"{site.code}-{job.kind}-{'+'.join(job.scopes)}", "site": site.code, "flow": site.flow, "region": site.region,
        "province": site.province.title(), "city": site.city.title(), "tower": job.tower or site.tower, "vendor": job.vendor,
        "supplier": job.supplier or job.vendor, "kind": job.kind, "status": job.status, "event": job.event,
        "day": job.day.isoformat(), "month": year * 100 + month, "scopes": list(job.scopes), "left": list(job.left),
        "prices": job.prices, "forced": job.forced, "notes": job.notes, "factor": calc.book.factor(site.region, site.province),
        "share": calc.book.share(job.left or job.scopes), "bought": [_purchase(calc, b) for b in job.bought],
        "lines": order_lines(job, calc.year) if job.left else [],
    }


def _site(calc: Calculation, code: str) -> dict:
    """One site in short, for the check of any site ID."""
    site = calc.sites[code]
    waiting = [[list(scopes), event] for scopes, _, event, day in due(site) if not day]
    return {
        "flow": site.flow, "province": site.province.title(), "tower": site.tower, "cp": site.cp and site.cp.isoformat(),
        "soa": site.soa and site.soa.isoformat(), "waiting": waiting,
        "erection": site.erection and site.erection.isoformat() if any(e == ERECTION for *_, e, _ in due(site)) else None,
        "bought": [_purchase(calc, b) for b in calc.history.get(code, ())],
    }


def page(calc: Calculation, since: date, until: date) -> dict:
    return {
        "year": calc.year, "bonus": calc.book.bonus, "towers": calc.book.towers, "shares": calc.book.shares,
        "paid": {"bonus": PAID[True], "advance": PAID[False]},
        "jobs": [_job(calc, j) for j in calc.jobs(since, until)],
        "terms": {s: {**t, "day": t["day"].isoformat()} for s, t in calc.terms().items()},
        "repeats": [
            {"site": r.site, "scope": r.scope, "suppliers": r.suppliers, "amount": r.amount, "invoiced": r.invoiced,
             **{k: {"orders": [o.number for o in v], "day": v[0].day.isoformat(), "amount": sum(o.amount for o in v),
                    "invoiced": sum(o.invoiced for o in v)} for k, v in (("first", r.kept), ("again", r.again))}}
            for r in repeats(calc, since)
        ],
        "sites": {code: _site(calc, code) for code in calc.sites},
    }
