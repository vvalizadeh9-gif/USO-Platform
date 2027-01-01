"""The price book of one year: tower and category, region, scope share, bonus.

Every number comes from the uploaded book. None is written here, because the
repository is not the place for MTN's prices.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

from .ifs_lines import SCOPES, Bought

CATEGORIES = ("A", "B", "C")
#: Some orders differ up to 1% from the book. The next other reading is 2% away.
_SAME = 0.012


def _words(province: str) -> list[str]:
    return re.findall(r"[A-Z]+", province.upper())


@dataclass(frozen=True)
class PriceBook:
    year: int
    #: Tower, as 48 or NB36, to the price of each contractor category in rial.
    towers: dict[str, dict[str, int]]
    #: Scope to its share of the site price.
    shares: dict[str, float]
    #: Province, in capitals, to its factor; ``other`` is everywhere else.
    provinces: dict[str, float]
    other: float
    #: MTN region to its factor, which wins over the province.
    regions: dict[str, float] = field(default_factory=dict)
    #: Added when the contractor works without an advance payment.
    bonus: float = 0.0
    #: Places where every contractor is paid category A.
    always_a: tuple[str, ...] = ()
    #: Rules and prices beside the main table, as the page shows them.
    exceptions: list[dict] = field(default_factory=list)
    extras: list[dict] = field(default_factory=list)

    def factor(self, region: str, province: str) -> float:
        # Whole words: KERMAN is not KERMANSHAH.
        name = _words(province)
        if region in self.regions:
            return self.regions[region]
        return next((f for key, f in self.provinces.items() if key in name), self.other)

    def category(self, region: str, province: str, chosen: str | None) -> str | None:
        name = _words(province)
        return "A" if any(key == region or key in name for key in self.always_a) else chosen

    def share(self, scopes) -> float:
        return sum(self.shares[s] for s in scopes)

    def price(self, tower: str, category: str, factor: float, scopes, bonus: bool) -> int:
        """Rial, for these scopes of one site."""
        whole = self.towers[tower][category] * factor * self.share(scopes)
        return round(whole * (1 + self.bonus if bonus else 1))

    def explain(self, bought: Bought, factor: float) -> dict | None:
        """The category, bonus and scopes that make what IFS paid, or None when nothing does.

        The scope in the text is sometimes wrong, so a classic order is also tried
        without SA and a CW order as foundation, completion or both.
        """
        towers = [t for t in self.towers if bought.tower and t.lstrip("NBD") == bought.tower.lstrip("NBD")]
        towers.sort(key=lambda t: t != bought.tower)
        options = [bought.scopes, *(o for o in _READINGS.get(bought.scopes, ()) if o != bought.scopes)]
        tries = [
            (scopes != bought.scopes, tower != bought.tower, category != bought.category, bonus != bought.bonus,
             scopes, tower, category, bonus)
            for scopes in options for tower in towers for category in CATEGORIES for bonus in (False, True)
            if category in self.towers[tower]
        ]
        for *_, scopes, tower, category, bonus in sorted(tries, key=lambda t: t[:4]):
            expected = self.price(tower, category, factor, scopes, bonus)
            if abs(bought.full - expected) <= _SAME * expected:
                return {"scopes": scopes, "tower": tower, "category": category, "bonus": bonus, "price": expected}
        return None


_ALL = tuple(SCOPES)
_CW = ("F", "CWC")
_READINGS = {
    _ALL: (("F", "CWC", "TI"),),
    _CW: (("F",), ("CWC",)),
    ("F",): (_CW,),
    ("CWC",): (_CW,),
}
