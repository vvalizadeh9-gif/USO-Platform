"""Ranking score (UEP-70): every person gets a quantity and a score from 0 to 100.

    score = 40 * plan delivery + 40 * completion + 20 * quality

* plan delivery = approved in the period / PIP plan for the period, at most 1
  (PMI earned value: schedule performance index).
* completion = (approved to date + K * national rate) / (villages + K), K = 100.
  A Bayesian average: a small portfolio cannot top the table on a few lucky
  villages and a big one is not punished for its size.
* quality = 1 - returned / filed in the period (first time right).

No plan, or no filings, drops that part and the rest is rescaled to 100.
Qty is the villages approved in the period. Approvals only, no drive test.
"""
from __future__ import annotations

from collections import defaultdict
from datetime import date

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import jalali
from app.models.acceptance_workflow import REVIEW_RETURNED, REVIEW_WITHDRAWN, AcceptanceSubmission
from app.models.monthly_plan import STREAM_ACCEPTANCE, STREAM_CRA, STREAM_ICT
from app.models.reference import Contractor
from app.services import dt_universe
from app.services.monthly_plan import approved_pip_in_force
from app.services.performance import facts as F
from app.services.performance.ownership import Ownership
from app.services.performance.periods import tehran_day
from app.services.performance.ranking import GROUPS, TECHS, _members, village_names, _owners

PRIOR = 100
W_PLAN, W_DONE, W_QUALITY = 40, 40, 20
_STREAM = {"ict": STREAM_ICT, "cra": STREAM_CRA, "both": STREAM_ACCEPTANCE}
_AUTHORITIES = {"ict": ("ICT",), "cra": ("CRA",), "both": ("ICT", "CRA")}


def score(approved: int, plan: int | None, villages: int, done: int, national: float,
          returned: int, filed: int) -> dict:
    """One person's parts and total, each part on its own weight."""
    parts, weight = {}, 0
    if plan:
        parts["plan"] = W_PLAN * min(approved / plan, 1)
        weight += W_PLAN
    parts["completion"] = W_DONE * (done + PRIOR * national) / (villages + PRIOR)
    weight += W_DONE
    if filed:
        parts["quality"] = W_QUALITY * (1 - returned / filed)
        weight += W_QUALITY
    total = 100 * sum(parts.values()) / weight
    return {"score": round(total, 1), "parts": {k: round(v, 1) for k, v in parts.items()}}


def _range(year: int, month: int | None, today: date) -> tuple[date, date, list[tuple[int, int]]]:
    if month is None:
        last = jalali.to_shamsi(today)[1] if jalali.to_shamsi(today)[0] == year else 12
        months = [(year, m) for m in range(1, last + 1)]
    else:
        months = [(year, month)]
    start = jalali.from_shamsi_date(*months[0], 1)
    end = jalali.from_shamsi_date(*months[-1], jalali.days_in_month(*months[-1]))
    return start, min(end, today), months


def _plans(db: Session, tech: str, months: list[tuple[int, int]]) -> dict[str, int]:
    names = dict(db.execute(select(Contractor.id, Contractor.name)).all())
    out: dict[str, int] = defaultdict(int)
    for year, month in months:
        for cid, count in approved_pip_in_force(db, year, month, _STREAM[tech]).items():
            if cid in names:
                out[names[cid]] += count or 0
    return out


def _filings(db: Session, tech: str, start: date, end: date) -> dict[int, list[int]]:
    """village id -> [returned, filed] in the period."""
    out: dict[int, list[int]] = defaultdict(lambda: [0, 0])
    for village_id, status, at in db.execute(
        select(AcceptanceSubmission.village_id, AcceptanceSubmission.review_status,
               AcceptanceSubmission.submitted_at)
        .where(AcceptanceSubmission.authority.in_(_AUTHORITIES[tech]),
               AcceptanceSubmission.review_status != REVIEW_WITHDRAWN)
    ):
        if at is not None and start <= tehran_day(at) <= end:
            out[village_id][1] += 1
            out[village_id][0] += int(status == REVIEW_RETURNED)
    return out


def _approval(village: F.VillageNow, tech: str) -> tuple[bool, date | None]:
    if tech == "ict":
        return village.ict, village.ict_day
    if tech == "cra":
        return village.cra, village.cra_day
    return village.fully, village.fully_day


def board(db: Session, tech: str, year: int, month: int | None) -> dict:
    if tech not in TECHS:
        raise HTTPException(422, "tech must be ict, cra or both")
    if month is not None and not 1 <= month <= 12:
        raise HTTPException(422, "month must be 1 to 12")
    start, end, months = _range(year, month, jalali.tehran_today())
    rows = {r.id: r for r in dt_universe.load_all(db)}
    villages = [v for v in F.load(db, list(rows.values())).villages if v.site.dt_done]
    who = _owners(Ownership.load(db))
    filings, plans = _filings(db, tech, start, end), _plans(db, tech, months)
    per_contractor = defaultdict(int)
    for v in villages:
        per_contractor[v.site.contractor] += 1
    total_done = sum(1 for v in villages if _approval(v, tech)[0])
    national = total_done / len(villages) if villages else 0.0
    stats: dict[str, dict[str, dict]] = {g: defaultdict(lambda: defaultdict(float)) for g in GROUPS}
    for v in villages:
        approved, day = _approval(v, tech)
        returned, filed = filings.get(v.id, (0, 0))
        owners = who(v)
        for g in GROUPS:
            if (name := owners[g]) is None:
                continue
            s = stats[g][name]
            s["villages"] += 1
            s["done"] += int(approved and (day is None or day <= end))
            s["qty"] += int(approved and day is not None and start <= day <= end)
            s["returned"] += returned
            s["filed"] += filed
            # A person's plan: each contractor's plan, by their share of its villages.
            s["plan"] += plans.get(v.site.contractor, 0) / per_contractor[v.site.contractor]
    members = _members(db)
    groups = {}
    for g in GROUPS:
        people = []
        for name in sorted({*members[g], *stats[g]}, key=str.casefold):
            s = stats[g].get(name, {})
            n, plan = int(s.get("villages", 0)), round(s.get("plan", 0))
            people.append({
                "name": name, "qty": int(s.get("qty", 0)), "villages": n, "done": int(s.get("done", 0)),
                "plan": plan, "returned": int(s.get("returned", 0)), "filed": int(s.get("filed", 0)),
                **score(int(s.get("qty", 0)), plan, n, int(s.get("done", 0)), national,
                        int(s.get("returned", 0)), int(s.get("filed", 0))),
            })
        groups[g] = people
    return {"tech": tech, "year": year, "month": month, "national_rate": round(national, 4),
            "from": start.isoformat(), "to": end.isoformat(), "groups": groups}


def drill(db: Session, group: str, person: str, tech: str, year: int, month: int | None,
          limit: int | None = None) -> dict:
    """The villages behind one person's Qty approved: approved in the period."""
    if group not in GROUPS or tech not in TECHS:
        raise HTTPException(422, "group or tech is not one of the known values")
    start, end, _ = _range(year, month, jalali.tehran_today())
    rows = {r.id: r for r in dt_universe.load_all(db)}
    who = _owners(Ownership.load(db))
    wanted = person.casefold()
    picked = []
    for v in F.load(db, list(rows.values())).villages:
        approved, day = _approval(v, tech)
        if (v.site.dt_done and approved and day is not None and start <= day <= end
                and (who(v)[group] or "").casefold() == wanted):
            picked.append(v)
    picked.sort(key=lambda v: (rows[v.site.id].site.site_code or "", v.id))
    names = village_names(db, [v.id for v in picked])
    items = [{
        "site_id": rows[v.site.id].site.site_code, "village_id": names.get(v.id, (None, None))[0],
        "village_name": names.get(v.id, (None, None))[1], "province": v.site.province_fa,
        "contractor": v.site.contractor, "state": "Approved", "days": None,
    } for v in picked]
    return {"unit": "villages", "total": len(items), "villages": len(items),
            "sites": len({v.site.id for v in picked}), "items": items if limit is None else items[:limit]}
