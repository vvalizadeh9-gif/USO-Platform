"""The rule of Insights > Ranking (UEP-79, limits and order of UEP-124): the
percentage gives the grade and the place; the quantity decides between equals.

    quantity   = done in the period
    percentage = done / base, rounded half up: the number people read
    grade      = A from 90, B from 80, C from 70, D below

So 90 of 100 (A) stands before 200 of 500 (D). Without a plan, or with a base
too small to compare, there is a quantity but no grade and no place by
percentage or grade. Pure functions only: what is counted, and the base, come
from :mod:`ranking_board`.
"""
from __future__ import annotations

from collections.abc import Callable, Iterable
from dataclasses import dataclass
from fractions import Fraction

SPAN_MONTH, SPAN_YEAR, SPAN_ALL = "month", "year", "all"
SPANS = (SPAN_MONTH, SPAN_YEAR, SPAN_ALL)


@dataclass(frozen=True, slots=True)
class Grade:
    letter: str
    start: int
    name: str


#: Best first, each from its lowest percentage.
GRADES = (Grade("A", 90, "Very good"), Grade("B", 80, "Good"), Grade("C", 70, "Fair"), Grade("D", 0, "Poor"))
#: Under this base, one site more or less would change the grade.
MIN_BASE = {SPAN_MONTH: 5, SPAN_YEAR: 10, SPAN_ALL: 10}

NO_PLAN, TOO_FEW, TOO_EARLY = "no_plan", "too_few", "too_early"
REASON_LABELS = {NO_PLAN: "No plan", TOO_FEW: "Too few to compare", TOO_EARLY: "Nothing planned by today"}

BY_QTY, BY_PCT, BY_GRADE = "qty", "pct", "grade"


def half_up(value: Fraction) -> int:
    """The nearest whole number; a half goes up (Python's ``round`` does not)."""
    return (value + Fraction(1, 2)).__floor__()


def percentage(qty: int, base: int) -> int:
    return half_up(Fraction(100 * qty, base))


def level_of(pct: int) -> int:
    """Index in :data:`GRADES`, 0 is the best."""
    return next(i for i, grade in enumerate(GRADES) if pct >= grade.start)


@dataclass(frozen=True, slots=True)
class Base:
    """What the quantity is measured against. ``size`` decides whether there
    is enough to compare: the whole plan, so an open month is not too small in
    its first days. ``count`` is None without an approved plan."""

    count: int | None
    size: int


def reason_for(base: Base, span: str) -> str | None:
    """Why there is no grade, or None when there is one."""
    if base.count is None:
        return NO_PLAN
    if base.size < MIN_BASE[span]:
        return TOO_FEW
    return None if base.count else TOO_EARLY


@dataclass(frozen=True, slots=True)
class Standing:
    """One person in one period."""

    name: str
    qty: int
    base: int | None
    reason: str | None

    @property
    def graded(self) -> bool:
        return self.reason is None

    @property
    def pct(self) -> int | None:
        return percentage(self.qty, self.base) if self.base else None

    @property
    def level(self) -> int:
        return level_of(self.pct)

    @property
    def grade(self) -> str | None:
        return GRADES[self.level].letter if self.graded else None


def stand(name: str, qty: int, base: Base, span: str) -> Standing:
    return Standing(name, qty, base.count, reason_for(base, span))


def _share(s: Standing) -> Fraction:
    return Fraction(s.qty, s.base)


_ORDER: dict[str, Callable[[Standing], tuple]] = {
    BY_QTY: lambda s: (-s.qty,),
    BY_PCT: lambda s: (-_share(s), -s.qty),
    BY_GRADE: lambda s: (s.level, -_share(s), -s.qty),
}


def places(people: Iterable[Standing], by: str) -> dict[str, int]:
    """name -> place, best first, equal ones by name. Who has no grade has a
    place by quantity only."""
    order = _ORDER[by]
    ranked = sorted((s for s in people if by == BY_QTY or s.graded),
                    key=lambda s: (*order(s), s.name.casefold()))
    return {s.name: i for i, s in enumerate(ranked, start=1)}


def to_next(s: Standing) -> dict | None:
    """How many more bring the next grade; None at the best, or without one."""
    if not s.graded or s.level == 0:
        return None
    better = GRADES[s.level - 1]
    # Rounded half up, a percentage reaches the limit from half a point below.
    needed = Fraction(2 * better.start - 1, 200) * s.base
    return {"count": needed.__ceil__() - s.qty, "grade": better.letter}


def limits() -> dict:
    return {"grades": [{"grade": g.letter, "from": g.start, "name": g.name} for g in GRADES],
            "min_base": MIN_BASE}
