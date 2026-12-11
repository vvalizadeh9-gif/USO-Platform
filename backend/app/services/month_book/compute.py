"""A month's report, as the Month book shows it and freezes it.

Nothing here defines a measure. The flows are :mod:`performance.facts` events
counted in the month (as Month counts them), the owner splits are Month's own
(:func:`performance.month.build` with ``by=owners``), the PIP is the approved
contractor PIP (:func:`monthly_plan.approved_pip_totals`), the points are the
Ranking items and rules (:mod:`performance.ranking`), and every credit goes to
the owner at the time (:mod:`performance.ownership`).
"""
from __future__ import annotations

from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import jalali
from app.models.acceptance_workflow import REVIEW_VALIDATED, REVIEW_WITHDRAWN, AcceptanceSubmission
from app.models.monthly_plan import STREAM_ACCEPTANCE, STREAM_CRA, STREAM_DT, STREAM_ICT
from app.services import dt_universe, kpi
from app.services.monthly_plan import approved_pip_totals
from app.services.performance import definitions as D
from app.services.performance import facts as F
from app.services.performance import month as perf_month
from app.services.performance import ranking as perf_ranking
from app.services.performance import ranking_rules as R
from app.services.performance.ownership import UNATTRIBUTED, Ownership
from app.services.performance.periods import ShamsiMonth, Window, tehran_day

SCHEMA_VERSION = 1
ONE_DAY = timedelta(days=1)
#: The first month the book covers.
FIRST_MONTH = ShamsiMonth(1404, 1)


@dataclass(frozen=True)
class BookMeasure:
    """One tile: a Month measure, and the PIP stream it is planned in."""

    measure: D.Measure
    label: str
    stream: str | None


MEASURES: tuple[BookMeasure, ...] = (
    BookMeasure(D.ON_AIR, "On air", None),
    BookMeasure(D.DT_DONE, "DT done", STREAM_DT),
    BookMeasure(D.ICT_APPROVED, "ICT approved", STREAM_ICT),
    BookMeasure(D.CRA_APPROVED, "CRA approved", STREAM_CRA),
    BookMeasure(D.FULLY_APPROVED, "Fully accepted", STREAM_ACCEPTANCE),
)
MEASURE_KEYS = tuple(m.measure.key for m in MEASURES)


@dataclass
class Sources:
    """Everything a month is computed from, loaded once (the backfill and
    the strip compute many months from one load)."""

    rows: dict
    facts: F.Facts
    ownership: Ownership
    pip: dict[str, dict[tuple[int, int], int]]
    filings: list[tuple]
    rules: list[dict]

    @classmethod
    def load(cls, db: Session, today: date | None = None) -> Sources:
        rows = {r.id: r for r in dt_universe.load_all(db)}
        facts = F.load(db, list(rows.values()))
        today = today or jalali.tehran_today()
        years = list(range(1390, ShamsiMonth.of(today).year + 1))
        pip = {m.stream: approved_pip_totals(db, years, m.stream) for m in MEASURES if m.stream}
        filings = list(db.execute(
            select(AcceptanceSubmission.village_id, AcceptanceSubmission.review_status,
                   AcceptanceSubmission.submitted_at, AcceptanceSubmission.reviewed_at)
        ))
        return cls(rows, facts, Ownership.load(db), pip, filings, R.get(db))


def window_of(month: ShamsiMonth, today: date) -> Window:
    """The whole month, or up to today for the running month."""
    if month == ShamsiMonth.of(today):
        return Window(month.start, today + ONE_DAY)
    return Window.whole(month)


def flows(src: Sources, month: ShamsiMonth, today: date) -> dict[str, int | None]:
    """Each measure's count in the month, in its own unit; None where the
    month is before UEP recorded it."""
    window = window_of(month, today)
    out: dict[str, int | None] = {}
    for m in MEASURES:
        if not m.measure.is_recorded(month.year, month.month):
            out[m.measure.key] = None
        else:
            out[m.measure.key] = sum(1 for _ in src.facts.dated(m.measure.key, m.measure.unit, window))
    return out


def _pip_month(src: Sources, m: BookMeasure, month: ShamsiMonth) -> int | None:
    if m.stream is None:
        return None
    plan = src.pip.get(m.stream) or {}
    return plan.get((month.year, month.month))


def _pip_to(src: Sources, m: BookMeasure, month: ShamsiMonth) -> int | None:
    if m.stream is None:
        return None
    plan = src.pip.get(m.stream) or {}
    upto = [v for (y, mo), v in plan.items() if (y, mo) <= (month.year, month.month)]
    return sum(upto) if upto else None


def _gap(actual: int | None, plan: int | None) -> int | None:
    return None if actual is None or plan is None else actual - plan


def _tiles(src: Sources, month: ShamsiMonth, today: date) -> list[dict]:
    window = window_of(month, today)
    counts = flows(src, month, today)
    tiles = []
    for m in MEASURES:
        value = counts[m.measure.key]
        villages = None
        if m.measure.villages_too and value is not None:
            villages = sum(1 for _ in src.facts.dated(m.measure.key, D.VILLAGES, window))
        pip = _pip_month(src, m, month)
        tiles.append({
            "key": m.measure.key, "label": m.label, "unit": m.measure.unit,
            "value": value, "villages": villages, "recorded": value is not None,
            "pip": pip, "gap": _gap(value, pip),
        })
    return tiles


def _running(src: Sources, month: ShamsiMonth, today: date) -> list[dict]:
    end = window_of(month, today).end
    out = []
    for m in MEASURES:
        recorded = m.measure.is_recorded(month.year, month.month)
        actual = (sum(1 for f in src.facts.dated(m.measure.key, m.measure.unit) if f.day < end)
                  if recorded else None)
        plan = _pip_to(src, m, month)
        out.append({"key": m.measure.key, "label": m.label, "unit": m.measure.unit,
                    "actual": actual, "pip": plan, "gap": _gap(actual, plan)})
    return out


def _delivered(src: Sources, month: ShamsiMonth, today: date, db: Session) -> list[dict]:
    """Contractors: DT done (sites), approvals (ICT + CRA villages) and
    points by the Ranking rules, for events dated in the month."""
    window = window_of(month, today)
    points = {r["item_key"]: r["points"] for r in src.rules if r["enabled"]}
    raws = perf_ranking._raws(db, src.facts, src.rows)
    tally: dict[str, Counter] = defaultdict(Counter)
    for raw in raws:
        if raw.key.startswith(perf_ranking.REMAINING) or raw.day not in window:
            continue
        site = raw.entity.site if isinstance(raw.entity, F.VillageNow) else raw.entity
        who = site.contractor or UNATTRIBUTED
        tally[who][raw.key] += 1
        tally[who]["points"] += points.get(raw.key, 0)
    rows = [
        {"name": name, "dt": c["dt"], "approvals": c["ict"] + c["cra"], "points": c["points"]}
        for name, c in tally.items()
    ]
    rows.sort(key=lambda r: (r["name"] == UNATTRIBUTED, -r["points"], r["name"].casefold()))
    return rows


def _coordinators(src: Sources, month: ShamsiMonth, today: date) -> list[dict]:
    """Filed: ICT and CRA filings submitted in the month. Validated: filings
    validated in the month. Each credited to whoever coordinated the
    village's province on that day."""
    window = window_of(month, today)
    village = {v.id: v for v in src.facts.villages}
    filed: Counter = Counter()
    validated: Counter = Counter()

    def owner(vid: int, day: date) -> str | None:
        v = village.get(vid)
        if v is None:
            return None
        return src.ownership.owner(kpi.LENS_COORDINATOR, v.site.province_fa, v.site.contractor, day)

    for vid, state, submitted, reviewed in src.filings:
        day = tehran_day(submitted)
        if state != REVIEW_WITHDRAWN and day in window and (who := owner(vid, day)):
            filed[who] += 1
        day = tehran_day(reviewed)
        if state == REVIEW_VALIDATED and day in window and (who := owner(vid, day)):
            validated[who] += 1
    names = sorted(set(filed) | set(validated), key=lambda n: (n == UNATTRIBUTED, n.casefold()))
    return [{"name": n, "filed": filed[n], "validated": validated[n]} for n in names]


def _owner_splits(db: Session, src: Sources, month: ShamsiMonth) -> dict:
    """Month's own owner lists for the five measures (contractor, RM,
    coordinator), credited by the owner on the event date."""
    built = perf_month.build(db, month.key, perf_month.BY_OWNERS, facts=src.facts)
    rows = {r["key"]: r for section in built["sections"] for r in section["rows"]}
    return {key: rows[key]["owners_by"] for key in MEASURE_KEYS if key in rows}


def month_dict(month: ShamsiMonth) -> dict:
    return {
        "year": month.year, "month": month.month, "key": month.key,
        "label": f"{jalali.month_name_en(month.month)} {month.year}",
        "label_fa": month.label_fa,
        "last_day": (month.end - ONE_DAY).isoformat(),
    }


def compute(db: Session, month: ShamsiMonth, src: Sources | None = None,
            today: date | None = None) -> dict:
    """The whole report for one month: what the page shows, and what a
    freeze stores."""
    today = today or jalali.tehran_today()
    src = src or Sources.load(db, today)
    return {
        "schema_version": SCHEMA_VERSION,
        "month": month_dict(month),
        "computed_on": today.isoformat(),
        "tiles": _tiles(src, month, today),
        "running": _running(src, month, today),
        "delivered": _delivered(src, month, today, db),
        "coordinators": _coordinators(src, month, today),
        "owners_by": _owner_splits(db, src, month),
        "points_rules": [{k: r[k] for k in ("item_key", "label", "points", "enabled")} for r in src.rules],
    }


def months_until(today: date) -> list[ShamsiMonth]:
    """Farvardin 1404 to the running month."""
    out, month, last = [], FIRST_MONTH, ShamsiMonth.of(today)
    while month <= last:
        out.append(month)
        month = month.next()
    return out
