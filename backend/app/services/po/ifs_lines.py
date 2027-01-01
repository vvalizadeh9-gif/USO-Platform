"""Reading the text of an IFS PO line: the site, the scope, the milestone.

IFS has no column for the site or for what was bought; both live in the part
description, typed by hand since 2019 in many spellings. :func:`read_line` turns
one description into facts, and :class:`Bought` is one scope of one site on one
supplier's orders, with all of its milestone lines added up.
"""
from __future__ import annotations

import re
from collections import Counter, defaultdict
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import date

SA, FOUNDATION, COMPLETION, TI = "SA", "F", "CWC", "TI"
SCOPES = (SA, FOUNDATION, COMPLETION, TI)

CLASSIC, DOMAIN, COST_PLUS, DELTA, OTHER = "classic", "domain", "cost plus", "delta", "other"
#: The kinds of line that buy a scope of a new site. A delta or a cost plus line only adds to
#: the price of something that is already bought.
BUYS = (CLASSIC, DOMAIN)

_SITE = re.compile(r"\b([A-Z]{1,2}\d{4})\b")
_PART = re.compile(r"^\s*P\s?\d+\s*:?\s*")
_KIND = re.compile(r"(\d+(?:\.\d+)?)\s*%\s*(service|material)")
_STEP = re.compile(r"(\d+(?:\.\d+)?)\s*%\s*([^(%]*)")
_BOOK = re.compile(r"\b(20(?:19|2\d))\b")
_TOWER = re.compile(r"(nbd?)\D{0,3}(\d\d)|\b(30|36|42|48|54|60)\s*m?\b(?!\s*%)")
_CATEGORY = re.compile(r"-\s*(?:p\d-)?([abc])\b(?!-[abc]\b)")
_ROLLOUT = ("roll-out", "roll- out", "rollout", "roll out", "new assignment")
_DELTA = ("delta", "cat change", "adjustment", "difference")

#: Lines about a site that do not buy one of its four scopes, first match wins.
_SIDE_WORK = (
    ("road", ("road", "gravel")),
    ("power", ("power u", "power-u", "temp power", "ac meter", "power application", "power design",
               "permanent power", "pne", "power expansion", "transformer", "mdb", "pdb")),
    ("bonus", ("incentive", "bonus -", "bonus-", "bonus 2", "bonus#")),
    ("extra work", ("pad f", "pad ", "rip rap", "riprap", "rip-rap", "rocky soil", "i-beam", "extra",
                    "rack swap", "fence")),
    ("delivery", ("second del", "transport")),
    ("reimbursement", ("reimb", "damage", "permission", "custom")),
)


@dataclass(frozen=True)
class Line:
    site: str | None = None
    kind: str | None = None  # service or material
    share: float | None = None  # of the price: 0.2 or 0.8
    step: str | None = None  # cp, soa, sac, pac, fac
    step_share: float | None = None
    type: str = OTHER
    scopes: tuple[str, ...] = ()
    book: int | None = None
    tower: str | None = None
    category: str | None = None
    bonus: bool = False


def _has(text: str, words: Iterable[str]) -> bool:
    return any(word in text for word in words)


def _domain_scopes(text: str) -> tuple[str, ...]:
    foundation, completion = "foundation" in text, "tower" in text or "cw completion" in text
    if re.match(r"sa\b", text):
        return (SA,)
    if re.match(r"(full )?ti\b|modern", text):
        return (TI,)
    if foundation != completion:
        return (FOUNDATION,) if foundation else (COMPLETION,)
    if foundation or re.search(r"\bcw\b", text):
        return (FOUNDATION, COMPLETION)
    if re.search(r"\bti\b", text):
        return (TI,)
    return (SA,) if re.search(r"\bsa\b", text) else ()


def read_line(description: object) -> Line:
    """The facts in one IFS part description. Never raises: unknown text is OTHER."""
    text = _PART.sub("", str(description or "")).strip()
    low = text.lower()
    found = _SITE.search(text)
    site = found[1] if found else None
    kind = _KIND.search(low)
    step = _STEP.search(low[kind.end():]) if kind else None
    book = _BOOK.search(text)
    facts = {
        "site": site,
        "kind": kind[2] if kind else None,
        "share": float(kind[1]) / 100 if kind else None,
        "step": re.sub(r"^(of|after|by)\s+", "", step[2].strip(" -")) if step else None,
        "step_share": float(step[1]) / 100 if step else None,
        "book": int(book[1]) if book else None,
    }
    head = re.sub(r"dom(?:ai|ia)n", "domain", low[:kind.start()] if kind else low)
    for name, words in _SIDE_WORK:
        if _has(low, words):
            return Line(**facts, type=name)
    domain = "domain" in head
    if "modernization" in low and not domain:
        return Line(**facts, type="modernization")
    if not domain and not _has(low, _ROLLOUT) and not re.search(r"uso-?\s*gf", low):
        return Line(**facts)

    tower = _TOWER.search(re.sub(r"20(19|2\d)", "", head))
    category = _CATEGORY.search(head)
    facts |= {
        "tower": ((tower[1] or "").upper() + (tower[2] or tower[3])) if tower else None,
        "category": category[1].upper() if category else None,
        "bonus": _has(low, ("bnd", "bns")),
    }
    if _has(low, ("cost-plus", "cost plus")):
        return Line(**facts, type=COST_PLUS, scopes=SCOPES)
    if domain:
        # The scope stands after the word "Domain" today and stood before it in 2021.
        before, after = head.split("domain", 1)
        before = re.sub(r"uso|bss|roll-? ?out|20\d\d", "", _SITE.sub("", before.upper()).lower()).strip(" -:[]")
        after = re.sub(r"^[\s\-:]*(20\d\d)?[\s\-:]*", "", after)
        kind_of, scopes = DOMAIN, _domain_scopes(before) or _domain_scopes(after)
    else:
        kind_of, scopes = CLASSIC, (TI,) if "ti part" in low else SCOPES
    if _has(low, _DELTA) or re.search(r"cat\s*[abc]\s*to", low):
        kind_of = DELTA
    return Line(**facts, type=kind_of, scopes=scopes)


@dataclass
class Order:
    """What one IFS order adds to a purchase. Service and material are two orders."""

    number: str
    day: date
    kind: str | None = None
    amount: int = 0
    parts: float = 0.0
    invoiced: int = 0


@dataclass
class Bought:
    """One scope (or set of scopes) of a site, on one supplier, with all its lines."""

    site: str
    scopes: tuple[str, ...]
    supplier: str
    type: str
    book: int | None
    amount: int = 0
    #: 1.0 when every milestone was ordered, 2.0 when the same thing was ordered twice.
    parts: float = 0.0
    by_order: dict[str, Order] = field(default_factory=dict)
    first: date | None = None
    last: date | None = None
    tower: str | None = None
    category: str | None = None
    bonus: bool = False
    text: str = ""

    @property
    def orders(self) -> list[str]:
        return list(self.by_order)

    @property
    def full(self) -> float:
        """The price of the whole scope, whatever part of it was ordered so far."""
        return self.amount / self.parts if self.parts else 0.0


def collect(rows: Iterable[dict]) -> dict[str, list[Bought]]:
    """Every site's purchases, from rows with description, supplier, amount, invoiced, order and day."""
    made: dict[tuple, Bought] = {}
    categories: dict[tuple, Counter] = defaultdict(Counter)
    for row in rows:
        line = read_line(row["description"])
        if not line.site or line.type not in (*BUYS, DELTA) or not line.scopes:
            continue
        key = (line.site, line.scopes, row["supplier"], line.type, line.book)
        got = made.get(key)
        if got is None:
            got = made[key] = Bought(line.site, line.scopes, row["supplier"], line.type, line.book, text=row["description"].strip())
        got.amount += row["amount"]
        got.parts += (line.share or 0) * (line.step_share or 0)
        order = got.by_order.setdefault(row["order"], Order(row["order"], row["day"], line.kind))
        order.amount += row["amount"]
        order.invoiced += row.get("invoiced", 0)
        order.parts += (line.share or 0) * (line.step_share or 0)
        got.first = min(got.first or row["day"], row["day"])
        got.last = max(got.last or row["day"], row["day"])
        got.tower = got.tower or line.tower
        got.bonus = got.bonus or line.bonus
        if line.category:
            categories[key][line.category] += 1
    sites: dict[str, list[Bought]] = defaultdict(list)
    for key, got in made.items():
        if categories[key]:
            got.category = categories[key].most_common(1)[0][0]
        sites[got.site].append(got)
    for bought in sites.values():
        bought.sort(key=lambda b: (b.first, b.scopes))
    return dict(sites)
