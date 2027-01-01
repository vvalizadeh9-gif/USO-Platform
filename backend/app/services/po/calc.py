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

from .ifs_lines import BUYS, COMPLETION, DELTA, FOUNDATION, SA, SCOPES, TI, Bought
from .price_book import CATEGORIES, PriceBook

CLASSIC, CLASSIC_STAR, DOMAIN, PRICE_UPDATE = "classic", "classic_star", "domain", "ti_update"
NEW, PARTLY, CHECK, ISSUED = "new", "partly", "check", "issued"
CP, SOA, ERECTION = "CP", "SOA", "Tower erection"
#: MTN does this work itself, so nobody gets a PO for it.
OWN_TEAMS = ("CPG_SUPERVISOR",)
#: Milestones of a scope that add up to this are the whole scope.
_ENOUGH = 0.95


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
    """Classic is a whole new site, classic star a new site without SA or TI, domain one trade."""
    if set(left) == set(SCOPES):
        return CLASSIC
    return CLASSIC_STAR if FOUNDATION in left and (TI in left or SA in left) else DOMAIN


#: The POs a person can ask for, and the scopes each one pays.
TYPES = {
    "classic": SCOPES, "star_sa": (FOUNDATION, COMPLETION, TI), "star_ti": (SA, FOUNDATION, COMPLETION),
    "sa": (SA,), "cw": (FOUNDATION, COMPLETION), "ti": (TI,), "foundation": (FOUNDATION,), "completion": (COMPLETION,),
}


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


def order_lines(scopes: tuple[str, ...], year: int) -> list[dict]:
    """The six lines of one PO in the wording of IFS, each with its share of the amount.

    {site}, {tower}, {province}, {category} and {paid} are open: the request fills them.
    """
    if kind_of(scopes) in (CLASSIC, CLASSIC_STAR):
        steps, head = STEPS[CLASSIC], f"[{{site}}]- USO BSS Roll-Out - {year}- {{tower}}-{{category}} - {{paid}} - "
    else:
        steps = STEPS.get(scopes[0], STEPS[CLASSIC]) if len(scopes) == 1 else STEPS[CLASSIC]
        head = f"[{{site}}] USO- Domain- {year}- {_NAMES[scopes]}- {{tower}}-{{province}}-{{category}} {{paid}}- "
    return [
        {"text": f"{part}:{head}{round(share * 100)}% {name} - {round(step * 100)}% {at}", "share": round(share * step, 4)}
        for part, share, name in PARTS for step, at in steps
    ]


#: What stands for {paid}: with and without an advance payment (DP).
PAID = {True: "+BND", False: "(DP included)"}
