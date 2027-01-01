"""The POs that are due, site by site, against what IFS already bought.

When a scope is due, learned from the orders of 1405 and checked on them:
SA and CW on the day the foundation is done (CP), TI on SOA for a domain site, a
separate CW completion on tower erection. A classic site is due as a whole on CP.
"""
from __future__ import annotations

from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import date

from app.core.jalali import to_shamsi

from .ifs_lines import BUYS, COMPLETION, DELTA, FOUNDATION, SA, SCOPES, TI, Bought, Order
from .price_book import CATEGORIES, PriceBook

CLASSIC, CLASSIC_STAR, DOMAIN, PRICE_UPDATE = "classic", "classic_star", "domain", "ti_update"
NEW, PARTLY, CHECK, ISSUED = "new", "partly", "check", "issued"
CP, SOA, ERECTION = "CP", "SOA", "Tower erection"
#: MTN does this work itself, so nobody gets a PO for it.
OWN_TEAMS = ("CPG_SUPERVISOR",)
#: Milestones of a scope that add up to this are the whole scope.
_ENOUGH = 0.95
#: Ordered this many times over, a scope was bought twice. Below it, a contractor was
#: replaced halfway and the next one was paid for the whole scope, which is allowed.
_TWICE = 1.95


@dataclass(frozen=True)
class Site:
    code: str
    flow: str  # Classic, Classic* or Domain
    region: str = ""
    province: str = ""
    city: str = ""
    tower: str | None = None
    main: str = ""
    sa: str = ""
    cw: str = ""
    ti: str = ""
    cp: date | None = None
    erection: date | None = None
    soa: date | None = None
    project: str = ""


@dataclass
class Job:
    """One supplier's work on one site that became due on one day."""

    site: Site
    scopes: tuple[str, ...]
    vendor: str
    event: str
    day: date
    supplier: str | None = None
    #: What is left to buy, and what IFS has.
    left: tuple[str, ...] = ()
    bought: list[Bought] = field(default_factory=list)
    kind: str = CLASSIC
    status: str = NEW
    #: Price of what is left, by category, without the bonus. Empty without a tower type.
    prices: dict[str, int] = field(default_factory=dict)
    forced: str | None = None
    #: From SMART, or for a price update from the old order when SMART has none.
    tower: str | None = None
    notes: list[str] = field(default_factory=list)


def _crew(vendor: str) -> tuple[str, str]:
    """"A+B" in CW means A builds the foundation and B completes the tower."""
    first, _, second = vendor.partition("+")
    return first.strip(), (second or first).strip()


def due(site: Site):
    """Every piece of work of this site that is due, as (scopes, vendor, event, day)."""
    if site.flow == "Classic":
        yield SCOPES, site.main, CP, site.cp
    elif site.flow == "Classic*":
        yield (FOUNDATION, COMPLETION, TI), site.main, CP, site.cp
        yield (SA,), site.sa, CP, site.cp
    elif site.flow == "Domain":
        foundation, completion = _crew(site.cw)
        yield (SA,), site.sa, CP, site.cp
        if foundation == completion:
            yield (FOUNDATION, COMPLETION), foundation, CP, site.cp
        else:
            yield (FOUNDATION,), foundation, CP, site.cp
            yield (COMPLETION,), completion, ERECTION, site.erection
        yield (TI,), site.ti, SOA, site.soa


def kind_of(left: tuple[str, ...]) -> str:
    """Classic is a whole new site, classic star a new site without some scope, domain one trade."""
    if set(left) == set(SCOPES):
        return CLASSIC
    return CLASSIC_STAR if TI in left and FOUNDATION in left else DOMAIN


class Calculation:
    def __init__(self, sites: list[Site], history: dict[str, list[Bought]], books: dict[int, PriceBook], year: int):
        self.sites = {s.code: s for s in sites}
        self.history = history
        self.books = books
        self.book = books[year]
        self.year = year
        self._explained: dict[int, dict | None] = {}
        self.suppliers = self._learn_suppliers()

    # -- what IFS says -------------------------------------------------------

    def explain(self, bought: Bought) -> dict | None:
        """What an order of a known book really paid for, or None."""
        key = id(bought)
        if key not in self._explained:
            site, book = self.sites.get(bought.site), self.books.get(bought.book or 0)
            self._explained[key] = book.explain(bought, book.factor(site.region, site.province)) if site and book else None
        return self._explained[key]

    def covers(self, bought: Bought) -> tuple[str, ...]:
        """The scopes an order really bought. The amount is trusted over the text."""
        told = self.explain(bought)
        if told:
            return told["scopes"]
        site = self.sites.get(bought.site)
        if bought.type == "classic" and site and site.flow == "Classic*":
            return tuple(s for s in bought.scopes if s != SA)
        return bought.scopes

    def _learn_suppliers(self) -> dict[str, str]:
        """SMART's short vendor codes to the supplier names of IFS, by who got the PO of whose site."""
        seen: dict[str, Counter] = defaultdict(Counter)
        for code, orders in self.history.items():
            site = self.sites.get(code)
            for bought in orders if site else ():
                if bought.type not in BUYS:
                    continue
                if len(bought.scopes) == len(SCOPES):
                    vendor = site.main
                else:
                    vendor = {SA: site.sa, TI: site.ti}.get(bought.scopes[0]) or site.cw
                if vendor and "," not in vendor and "+" not in vendor:
                    # A newer order says more about who the code means today.
                    seen[vendor][bought.supplier] += 1 + 2 * (bought.last.year >= self.year - 1)
        return {code: names.most_common(1)[0][0] for code, names in seen.items()}

    def terms(self) -> dict[str, dict]:
        """Each supplier's category and bonus on its newest order of this book."""
        newest: dict[str, tuple] = {}
        for orders in self.history.values():
            for bought in orders:
                told = self.explain(bought) if bought.book == self.year and bought.type in BUYS else None
                if not told:
                    continue
                site = self.sites[bought.site]
                fixed = self.book.category(site.region, site.province, None)
                old = newest.setdefault(bought.supplier, [None, None, None, None, None])
                if old[1] is None or bought.last >= old[1]:
                    old[1], old[2], old[4] = bought.last, told["bonus"], bought.orders[-1]
                if not fixed and (old[3] is None or bought.last >= old[3]):
                    old[0], old[3] = told["category"], bought.last
        return {s: {"category": v[0], "bonus": v[2], "day": v[1], "order": v[4]} for s, v in newest.items()}

    # -- what is due ---------------------------------------------------------

    def jobs(self, since: date, until: date) -> list[Job]:
        """Work that became due from ``since`` up to and with ``until``."""
        found = []
        for site in self.sites.values():
            for scopes, vendor, event, day in due(site):
                if day and since <= day <= until and vendor not in OWN_TEAMS:
                    found.append(self._job(Job(site, scopes, vendor, event, day)))
            update = self._ti_update(site)
            if update and since <= update.day <= until:
                found.append(update)
        found.sort(key=lambda j: (j.day, j.site.code))
        return found

    def _job(self, job: Job) -> Job:
        job.supplier = self.suppliers.get(job.vendor)
        have: Counter = Counter()
        for bought in self.history.get(job.site.code, ()):
            if bought.type not in BUYS:
                continue
            common = [s for s in self.covers(bought) if s in job.scopes]
            if common:
                job.bought.append(bought)
                for scope in common:
                    have[scope] += bought.parts
        job.left = tuple(s for s in job.scopes if have[s] == 0)
        job.status = ISSUED if not job.left else PARTLY if job.bought else NEW
        job.kind = kind_of(job.left or job.scopes)
        if not job.left and any(have[s] < _ENOUGH for s in job.scopes):
            # Part of the milestones was ordered, mostly from a contractor who left the site.
            job.status = CHECK
            job.notes.append("unfinished")
        elif job.status == PARTLY and job.left == (SA,) and job.site.flow == "Classic":
            # The main contractor got 95%, and nobody the 5% of SA.
            job.status = CHECK
            job.notes.append("sa open")
        if any(have[s] >= _TWICE for s in job.scopes):
            job.notes.append("twice")
        return self._price(job)

    def _price(self, job: Job) -> Job:
        site, book = job.site, self.book
        job.forced = book.category(site.region, site.province, None)
        if site.tower in book.towers:
            factor, scopes = book.factor(site.region, site.province), job.left or job.scopes
            job.prices = {c: book.price(site.tower, c, factor, scopes, False) for c in CATEGORIES if c in book.towers[site.tower]}
        else:
            job.notes.append("tower")
        return job

    def _ti_update(self, site: Site) -> Job | None:
        """TI of a site bought with an older book but on air in this one: the price rise is due.

        Shown by the "TI Part Delta" orders of October 2026.
        """
        if not site.soa or to_shamsi(site.soa)[0] + 621 != self.year:
            return None
        orders = self.history.get(site.code, [])
        old = next((b for b in orders if b.type == "classic" and b.book == self.year - 1 and b.parts >= _ENOUGH), None)
        if not old or any(b.type == "domain" and TI in b.scopes for b in orders):
            return None
        job = Job(site, (TI,), site.main, SOA, site.soa, kind=PRICE_UPDATE, bought=[old], supplier=old.supplier)
        paid = [b for b in orders if b.type == DELTA and TI in b.scopes and b.book == self.year]
        if paid:
            job.status, job.bought = ISSUED, [old, *paid]
            return job
        job.left = (TI,)
        towers = self.book.towers
        tower = next((t for t in (site.tower, old.tower) if t in towers), None)
        category = self.book.category(site.region, site.province, old.category)
        if not tower or not category:
            job.notes.append("tower" if not tower else "category")
            return job
        job.forced, job.tower = category, tower
        before = old.full * self.book.share((TI,)) / self.book.share(self.covers(old))
        now = self.book.price(tower, category, self.book.factor(site.region, site.province), (TI,), old.bonus)
        job.prices = {category: round(now - before)}
        return job


# -- what was ordered twice ---------------------------------------------------

@dataclass
class Repeat:
    """A scope of a site that IFS ordered again after it was fully ordered."""

    site: str
    scope: str
    suppliers: list[str]
    kept: list[Order]
    again: list[Order]

    @property
    def amount(self) -> int:
        return sum(o.amount for o in self.again)

    @property
    def invoiced(self) -> int:
        return sum(o.invoiced for o in self.again)


def repeats(calc: Calculation, since: date) -> list[Repeat]:
    """Domain scopes that were ordered in full, and then in full again since ``since``."""
    found = []
    for code, purchases in calc.history.items():
        for scopes in {b.scopes for b in purchases if b.type == "domain"}:
            same = [b for b in purchases if b.type == "domain" and b.scopes == scopes]
            orders = sorted(((o, b.supplier) for b in same for o in b.by_order.values()), key=lambda x: (x[0].day, x[0].number))
            if sum(o.parts for o, _ in orders) < _TWICE:
                continue
            kept, again, names = [], [], []
            filled: Counter = Counter()  # service and material are ordered apart
            for order, supplier in orders:
                whole = _ENOUGH * (0.2 if order.kind == "service" else 0.8)
                target = kept if filled[order.kind] < whole else again
                filled[order.kind] += order.parts
                target.append(order)
                names += [supplier] if supplier not in names else []
            if again and again[-1].day >= since:
                found.append(Repeat(code, "+".join(scopes), names, kept, again))
    return sorted(found, key=lambda r: -r.amount)


# -- the order lines ---------------------------------------------------------

#: Scope to its milestones, in the words of IFS.
STEPS = {
    CLASSIC: ((0.5, "CP"), (0.4, "PAC"), (0.1, "FAC")),
    SA: ((0.2, "CP"), (0.7, "SAC"), (0.1, "FAC")),
    TI: ((0.5, "SOA"), (0.4, "PAC"), (0.1, "FAC")),
}
PARTS = (("P100129", 0.2, "Service"), ("P100234", 0.8, "Material"))
_NAMES = {
    (SA,): "SA", (TI,): "TI Full", (FOUNDATION,): "Foundation", (COMPLETION,): "CW Completion/Tower Erection",
    (FOUNDATION, COMPLETION): "Foundation+CW Completion/Tower Erection",
}


def _tower_text(tower: str) -> str:
    return f"GF-SS3-{tower}" if tower.isdigit() else f"GF-{tower[:-2]}-{tower[-2:]}"


def order_lines(job: Job, year: int) -> list[dict]:
    """The six lines of one job in the wording of IFS, each with its share of the amount.

    {category} and {paid} are open: they follow the contractor's terms.
    """
    tower = _tower_text(job.tower or job.site.tower) if job.tower or job.site.tower else "{tower}"
    left = job.left or job.scopes
    if job.kind in (CLASSIC, CLASSIC_STAR):
        steps, head = STEPS[CLASSIC], f"[{job.site.code}]- USO BSS Roll-Out - {year}- {tower}-{{category}} - {{paid}} - "
    else:
        steps = STEPS.get(left[0], STEPS[CLASSIC]) if len(left) == 1 else STEPS[CLASSIC]
        delta = " Delta-" if job.kind == PRICE_UPDATE else ""
        name = _NAMES.get(left, "+".join(left))
        head = f"[{job.site.code}] USO- Domain- {year}- {name}- {tower}-{job.site.province}-{{category}} {{paid}}-{delta} "
    return [
        {"text": f"{part}:{head}{round(share * 100)}% {name} - {round(step * 100)}% {at}", "share": round(share * step, 4)}
        for part, share, name in PARTS for step, at in steps
    ]


#: What stands for {paid}: with and without an advance payment (DP).
PAID = {True: "+BND", False: "(DP included)"}
