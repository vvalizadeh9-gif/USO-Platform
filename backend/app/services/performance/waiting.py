"""How long work has waited (UEP-48): the four age bands and the oldest wait.

One definition, read by Status (the "How long they have waited" bar under each
box), Who holds it and the side panel. A village that has no start date has
no age: it is never counted as 0 days. It sits in "No start date", which is
listed only when it is not empty, so the bands always add up to the total.
"""
from __future__ import annotations

from collections.abc import Iterable

#: (upper bound in days, inclusive, or None; key; label).
AGE_BANDS: tuple[tuple[int | None, str, str], ...] = (
    (29, "lt_1m", "Under 1 month"),
    (89, "m1_3", "1 to 3 months"),
    (179, "m3_6", "3 to 6 months"),
    (None, "gt_6m", "Over 6 months"),
)
NO_DATE, NO_DATE_LABEL = "no_date", "No start date"
#: An oldest wait above this is shown in red.
LATE_DAYS = 180


def band_of(days: int | None) -> str:
    if days is None:
        return NO_DATE
    return next(key for bound, key, _ in AGE_BANDS if bound is None or days <= bound)


def counts(ages: Iterable[int | None]) -> dict[str, int]:
    """How many waits fall in each band. Every band is listed, "No start
    date" included, and the counts add up to the number of ages."""
    out = {key: 0 for _, key, _ in AGE_BANDS}
    out[NO_DATE] = 0
    for days in ages:
        out[band_of(days)] += 1
    return out


def bands(ages: Iterable[int | None]) -> list[dict]:
    """``[{key, label, count}]`` for the four bands, plus "No start date"
    when any age is missing. The counts add up to the number of ages."""
    counted = counts(ages)
    out = [{"key": key, "label": label, "count": counted[key]} for _, key, label in AGE_BANDS]
    if counted[NO_DATE]:
        out.append({"key": NO_DATE, "label": NO_DATE_LABEL, "count": counted[NO_DATE]})
    return out


def oldest(ages: Iterable[int | None]) -> int | None:
    known = [a for a in ages if a is not None]
    return max(known) if known else None
