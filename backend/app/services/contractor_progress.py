"""Insights, Contractors: how far each drive test contractor is, what is late
and what each month brought (UEP-100).

Holds no counting rules of its own. A site, its contractor, DT done and the
approvals of a village come from ``services/performance/facts``; a plan is the
PIP in force of ``services/monthly_plan``. The four steps:

* ``dt``   -- on-air sites. Days run from the in-app assignment to the drive test.
* ``ict``, ``cra``, ``both`` -- target villages of DT-done sites. Days run from
  the drive test to the approval (``both``: to the later of the two).

A wait with no date behind it (a CPM contractor never assigned in the app, a
drive test with no date) is counted as waiting and never as late.
"""
from __future__ import annotations

from collections import defaultdict
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import jalali
from app.models.monthly_plan import STREAM_ACCEPTANCE, STREAM_CRA, STREAM_DT, STREAM_ICT
from app.models.reference import Contractor, User
from app.models.workitem import Village
from app.services import drive_test_analytics as dta
from app.services import dt_universe, kpi
from app.services.monthly_plan import approved_pip_in_force, is_dt_contractor
from app.services.performance import definitions as D
from app.services.performance import facts as F
from app.services.performance.periods import last_months

STEPS = ("dt", "ict", "cra", "both")
#: A wait longer than this many days is late.
LATE_AFTER = 30
MONTHS_SHOWN = 12
#: The sites or villages the side panel lists, oldest first.
LISTED = 50
_STREAM = {"dt": STREAM_DT, "ict": STREAM_ICT, "cra": STREAM_CRA, "both": STREAM_ACCEPTANCE}
_MEASURE = {"ict": D.ICT_APPROVED, "cra": D.CRA_APPROVED, "both": D.FULLY_APPROVED}


class _Tally:
    """One contractor's figures at one step."""

    def __init__(self) -> None:
        self.total = 0
        self.done = 0
        self.rejected = 0
        self.spans: list[int] = []
        self.done_days: list[date] = []
        self.waiting: list[tuple[int | None, int, str, str | None]] = []

    def finished(self, day: date | None, since: date | None) -> None:
        self.done += 1
        if day is None:
            return
        self.done_days.append(day)
        if since is not None and day >= since:
            self.spans.append((day - since).days)


def _mean(spans: list[int]) -> int | None:
    return round(sum(spans) / len(spans)) if spans else None


def _bands(ages: list[int]) -> list[int]:
    """0-7, 8-30, 31-90 and over 90 days."""
    out = [0, 0, 0, 0]
    for age in ages:
        out[0 if age <= 7 else 1 if age <= LATE_AFTER else 2 if age <= 90 else 3] += 1
    return out


def _waiting(tally: _Tally) -> dict:
    ages = [age for age, *_ in tally.waiting if age is not None]
    oldest = sorted(tally.waiting, key=lambda w: (w[0] is None, -(w[0] or 0), w[2], w[3] or ""))
    return {
        "waiting": len(tally.waiting),
        "late": sum(age > LATE_AFTER for age in ages),
        "undated": len(tally.waiting) - len(ages),
        "bands": _bands(ages),
        "oldest": [
            {"days": age, "work_item_id": item, "site_code": code, "village": village}
            for age, item, code, village in oldest[:LISTED]
        ],
    }


def build(db: Session, user: User) -> dict:
    today = jalali.tehran_today()
    rows = {row.id: row for row in dt_universe.load(db, user)}
    facts = F.load(db, rows=list(rows.values()))
    names = dict(db.execute(select(Contractor.id, Contractor.name).where(is_dt_contractor())).all())
    tallies: dict[int, dict[str, _Tally]] = defaultdict(lambda: {step: _Tally() for step in STEPS})

    for site in facts.sites:
        row = rows[site.id]
        cid = dta.effective_contractor_id(row)
        if cid not in names or not site.on_air:
            continue
        tally = tallies[cid]["dt"]
        tally.total += 1
        assigned = dta.assignment_date(row)
        if site.dt_done:
            tally.finished(site.dt_day, assigned)
        else:
            age = max((today - assigned).days, 0) if assigned else None
            tally.waiting.append((age, row.id, _code(row), None))

    villages = {
        vid: (name, ict, cra)
        for vid, name, ict, cra in db.execute(
            select(Village.id, Village.village_name, Village.ict_status, Village.cra_status)
        ).all()
    }
    for village in facts.villages:
        site = village.site
        row = rows[site.id]
        cid = dta.effective_contractor_id(row)
        if cid not in names or not village.dt_done:
            continue
        name, ict_status, cra_status = villages[village.id]
        age = max((today - village.dt_day).days, 0) if village.dt_day else None
        for step, approved, day, rejected in (
            ("ict", village.ict, village.ict_day, ict_status == kpi.REJECTED),
            ("cra", village.cra, village.cra_day, cra_status == kpi.REJECTED),
            ("both", village.fully, village.fully_day, False),
        ):
            tally = tallies[cid][step]
            tally.total += 1
            if approved:
                tally.finished(day, village.dt_day)
            else:
                tally.rejected += rejected
                tally.waiting.append((age, row.id, _code(row), name))

    ids = sorted(tallies, key=lambda cid: names[cid].casefold())
    months = last_months(today, MONTHS_SHOWN)
    return {
        "late_after": LATE_AFTER,
        "contractors": [{"id": cid, "name": names[cid]} for cid in ids],
        "steps": {
            step: {
                "days": _mean([span for cid in ids for span in tallies[cid][step].spans]),
                "rows": [
                    {
                        "id": cid,
                        "total": tallies[cid][step].total,
                        "done": tallies[cid][step].done,
                        "rejected": tallies[cid][step].rejected,
                        "days": _mean(tallies[cid][step].spans),
                        **_waiting(tallies[cid][step]),
                    }
                    for cid in ids
                ],
            }
            for step in STEPS
        },
        "months": [
            {"year": m.year, "month": m.month,
             # Approvals have no trustworthy date before Mehr 1405.
             "recorded": {step: step == "dt" or _MEASURE[step].is_recorded(m.year, m.month) for step in STEPS}}
            for m in months
        ],
        "monthly": _monthly(db, months, ids, tallies),
    }


def _code(row) -> str:
    return (row.site.site_code if row.site is not None else None) or f"#{row.id}"


def _monthly(db: Session, months: list, ids: list[int], tallies: dict) -> dict:
    """``{step: {contractor id: {done: [...], plan: [...]}}}``, one figure a
    month. A month with no approved plan has ``None``, never 0."""
    index = {(m.year, m.month): i for i, m in enumerate(months)}
    out: dict = {}
    for step in STEPS:
        plans = [approved_pip_in_force(db, m.year, m.month, _STREAM[step]) for m in months]
        out[step] = {}
        for cid in ids:
            done = [0] * len(months)
            for day in tallies[cid][step].done_days:
                i = index.get(jalali.to_shamsi(day))
                if i is not None:
                    done[i] += 1
            out[step][str(cid)] = {"done": done, "plan": [plan.get(cid) for plan in plans]}
    return out
