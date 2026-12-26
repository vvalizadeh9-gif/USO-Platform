"""Rollout today (UEP-55): the Viewer landing page's numbers, and its Monday email.

Nothing is counted here that Status does not count. The funnel is
:func:`status.stage_counts` (so the page cannot disagree with Insights >
Status), "this month" is the Month tab's same-days comparison, and the
provinces are the same villages grouped by province. The country, always:
only PM and Viewer read it.

Villages are the page's number; sites are the second one beside it. The plan
of the month is the Internal PIP of Monthly plan, for a reader who may see it.
"""
from __future__ import annotations

import logging
from datetime import date, datetime, timezone
from html import escape

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core import jalali, user_status
from app.core.access import Area, allows
from app.models.monthly_plan import STREAM_CRA, STREAM_DT, STREAM_ICT
from app.models.reference import User
from app.models.rollout import RolloutSubscription
from app.services import acceptance_plan, kpi, kpi_mapping
from app.services.acceptance_progress import expected_today
from app.services.mailer import MailNotConfigured, Mailer, Message, SmtpMailer
from app.services.performance import definitions as D
from app.services.performance import facts as F
from app.services.performance import status
from app.services.performance.common import comparison
from app.services.performance.periods import ShamsiMonth, Window, compare, last_months, window_of

log = logging.getLogger("uep.rollout")

LABELS = {
    "assigned": "Assigned", "on_air": "On air", "dt_done": "Drive-tested",
    "ict_approved": "ICT approved", "cra_approved": "CRA approved", "both_approved": "Accepted",
}
#: The chain step each dated measure counts, for "this month".
MEASURES = {
    "on_air": D.ON_AIR, "dt_done": D.DT_DONE, "ict_approved": D.ICT_APPROVED,
    "cra_approved": D.CRA_APPROVED, "both_approved": D.FULLY_APPROVED,
}
STRIP = ("on_air", "dt_done", "ict_approved", "cra_approved")
#: What each planned tile is planned in: drive tests in sites, approvals in
#: villages, as in Monthly plan. On air has no plan.
PLANNED = {
    "dt_done": (STREAM_DT, D.SITES),
    "ict_approved": (STREAM_ICT, D.VILLAGES),
    "cra_approved": (STREAM_CRA, D.VILLAGES),
}
#: The day each approval was given, on a village. An approval is dated by
#: village only, so its sites are counted from the villages.
APPROVAL_DAY = {"ict_approved": lambda v: v.ict_day, "cra_approved": lambda v: v.cra_day}
SERIES_MONTHS = 6
RANKED = 3
SEND_HOUR = 8  # Tehran, on a Monday


def _flow(facts: F.Facts, key: str, window: Window) -> int:
    return sum(1 for _ in facts.dated(MEASURES[key].key, D.VILLAGES, window))


def _flow_sites(facts: F.Facts, key: str, window: Window) -> int:
    """The sites behind :func:`_flow`: dated by site for on air and drive test,
    every site with a village approved in the window for ICT and CRA."""
    day_of = APPROVAL_DAY.get(key)
    if day_of is None:
        return sum(1 for _ in facts.dated(MEASURES[key].key, D.SITES, window))
    return len({v.site.id for v in facts.villages if (day := day_of(v)) and day in window})


def _change(now: int | None, ref: int | None) -> int | None:
    """Percent change, or None where there is nothing to compare with (never 0%)."""
    return None if now is None or not ref else round((now - ref) / ref * 100)


def _tile(facts: F.Facts, key: str, pair, today: date) -> dict:
    measure = MEASURES[key]
    recorded = lambda month: measure.is_recorded(month.year, month.month)  # noqa: E731
    cmp = comparison(
        _flow(facts, key, pair.now), _flow(facts, key, pair.ref),
        recorded=recorded(pair.month), ref_recorded=recorded(pair.ref_month),
    )
    return {
        "key": key, "label": LABELS[key], "now": cmp["now"], "ref": cmp["ref"],
        "delta": _change(cmp["now"], cmp["ref"]),
        "sites": None if cmp["now"] is None else _flow_sites(facts, key, pair.now),
        "series": [
            _flow(facts, key, window_of(m, today)) if recorded(m) else None
            for m in last_months(today, SERIES_MONTHS)
        ],
    }


def _funnel(facts: F.Facts, pair) -> dict:
    counts = status.stage_counts(facts.villages)
    steps = []
    for key, base, _ in status.CHAIN:
        c = counts[key]
        steps.append({
            "key": key, "label": LABELS[key], "villages": c["villages"], "sites": c["sites"],
            "base": base, "pct": D.pct(c["villages"], counts[base]["villages"]) if base else None,
            "this_month": _flow(facts, key, pair.now) if key in MEASURES else None,
        })
    # The lowest pass rate; on a tie the later step, so the chip never lands on the
    # middle of the two parallel branches.
    worst = None
    for s in steps:
        if s["pct"] is not None and (worst is None or s["pct"] <= worst["pct"]):
            worst = s
    return {"steps": steps, "bottleneck": worst["key"] if worst else None}


def _provinces(villages: list[F.VillageNow]) -> dict:
    """Fully accepted by province, as a number and as a share of the province's
    own villages: the best and the worst three of each. Provinces with no
    villages are not listed; ties go by name."""
    tally: dict[str, list[int]] = {}
    for v in villages:
        if v.site.province_fa is not None:
            t = tally.setdefault(v.site.province_fa, [0, 0])
            t[0] += v.fully
            t[1] += 1
    rows = [
        {"key": fa, "name": kpi.province_label(fa), "number": fully, "rate": D.pct(fully, total)}
        for fa, (fully, total) in tally.items()
    ]

    def ranked(field: str) -> dict:
        order = sorted(rows, key=lambda r: (-r[field], r["name"]))
        listed = [{"rank": i + 1, "key": r["key"], "name": r["name"], "value": r[field]} for i, r in enumerate(order)]
        return {"max": listed[0]["value"] if listed else 0, "top": listed[:RANKED], "bottom": listed[-RANKED:] if listed else []}

    return {"number": ranked("number"), "rate": ranked("rate")}


def _approvals(villages: list[F.VillageNow], region_of: dict[str, str]) -> dict:
    """ICT and CRA approval of the drive-tested villages, by province and by
    CRA region, as the Map counts them. ICT works by province, CRA by region.
    A province with no region in KPI mapping is in no region."""
    provinces: dict[str, dict] = {}
    regions: dict[str, dict] = {}

    def add(places: dict[str, dict], key: str, name: str, village: F.VillageNow) -> None:
        row = places.setdefault(key, {"key": key, "name": name, "dt_done": 0, "ict": 0, "cra": 0})
        row["dt_done"] += 1
        row["ict"] += village.ict
        row["cra"] += village.cra

    for v in villages:
        fa = v.site.province_fa
        if fa is None or not v.site.dt_done:
            continue
        add(provinces, fa, kpi.province_label(fa), v)
        if region := region_of.get(fa):
            add(regions, region, region, v)
    by_name = lambda row: row["name"]  # noqa: E731
    return {"all": sorted(provinces.values(), key=by_name), "regions": sorted(regions.values(), key=by_name)}


def _region_of(db: Session) -> dict[str, str]:
    return {row.province_fa: row.cra_region for row in kpi_mapping.current_rows(db)}


def _plan(db: Session, key: str, today: date) -> dict | None:
    """This month's Internal PIP of one tile and the part of it due by today;
    None (never 0) where no plan is set."""
    if key not in PLANNED:
        return None
    stream, unit = PLANNED[key]
    month = ShamsiMonth.of(today)
    target = acceptance_plan.get_current_target(db, month.year, month.month, stream)
    if target is None:
        return None
    day = (today - month.start).days + 1
    due = expected_today(target.target_count, current=True, future=False, day=day, days=month.days)
    return {"month": target.target_count, "due": due, "unit": unit}


def _with_plans(db: Session, user: User, strip: list[dict]) -> list[dict]:
    may_read = allows(user, Area.INTERNAL_PIP)
    today = jalali.tehran_today()
    return [{**tile, "plan": _plan(db, tile["key"], today) if may_read else None} for tile in strip]


def build(db: Session) -> dict:
    """The page's numbers (and the email's), for the whole country."""
    today = jalali.tehran_today()
    pair = compare(ShamsiMonth.of(today), today)
    facts = F.load(db)
    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "month": {
            "label": f"{jalali.month_name_en(pair.month.month)} {pair.month.year}",
            "day": pair.day, "days": pair.month.days,
        },
        "strip": [_tile(facts, key, pair, today) for key in STRIP],
        "funnel": _funnel(facts, pair),
        "provinces": {**_provinces(facts.villages), **_approvals(facts.villages, _region_of(db))},
    }


def payload(db: Session, user: User) -> dict:
    kpi.require_compare(user)
    data = build(db)
    return {**data, "strip": _with_plans(db, user, data["strip"]), "subscribed": is_subscribed(db, user)}


def is_subscribed(db: Session, user: User) -> bool:
    kpi.require_compare(user)
    return db.get(RolloutSubscription, user.id) is not None


def subscribe(db: Session, user: User, on: bool) -> bool:
    kpi.require_compare(user)
    row = db.get(RolloutSubscription, user.id)
    if on and row is None:
        db.add(RolloutSubscription(user_id=user.id))
    elif not on and row is not None:
        db.delete(row)
    db.commit()
    return on


# ----- The Monday email -------------------------------------------------------


def render(data: dict) -> tuple[str, str, str]:
    """(subject, text, html) with the page's numbers."""
    n = lambda value: "—" if value is None else f"{value:,.0f}"  # noqa: E731
    pct = lambda value: "—" if value is None else f"{value:.0f}%"  # noqa: E731
    month = data["month"]
    lines = [f"This month: {month['label']}, day {month['day']} of {month['days']} (villages, against the same days last month)"]
    for t in data["strip"]:
        delta = "" if t["delta"] is None else f" ({t['delta']:+d}%)"
        lines.append(f"  {t['label']}: {n(t['now'])}{delta}")
    lines += ["", "Funnel (villages)"]
    for s in data["funnel"]["steps"]:
        rate = "" if s["pct"] is None else f", {pct(s['pct'])} of {LABELS[s['base']]}"
        lines.append(f"  {s['label']}: {n(s['villages'])}{rate}")
    lines += ["", "Accepted by province"]
    for title, key, fmt in (("By number", "number", n), ("By share of its own villages", "rate", pct)):
        group = data["provinces"][key]
        lines.append(f"  {title}")
        lines += [f"    {p['rank']}. {p['name']}: {fmt(p['value'])}" for p in group["top"]]
        lines.append("    ...")
        lines += [f"    {p['rank']}. {p['name']}: {fmt(p['value'])}" for p in group["bottom"]]
    text = "\n".join(lines)
    html = "<p style=\"font-family:sans-serif\">" + "<br>".join(escape(line).replace("  ", "&nbsp;&nbsp;") for line in lines) + "</p>"
    return f"Rollout today, {month['label']}", text, html


def send_due(db: Session, now: datetime, mailer: Mailer | None = None) -> int:
    """From Monday 08:00 Tehran, email every subscriber who has not had this
    week's. Returns how many were sent. A failed send is retried next round."""
    local = now.astimezone(jalali.TEHRAN)
    if local.weekday() != 0 or local.hour < SEND_HOUR:
        return 0
    monday = local.date()
    due = db.execute(
        select(RolloutSubscription, User.email)
        .join(User, User.id == RolloutSubscription.user_id)
        .where(User.status == user_status.ACTIVE, User.email.is_not(None),
               or_(RolloutSubscription.last_sent_on.is_(None), RolloutSubscription.last_sent_on < monday))
    ).all()
    if not due:
        return 0
    subject, text, html = render(build(db))
    mailer = mailer or SmtpMailer()
    sent = 0
    for sub, email in due:
        try:
            mailer.send(Message(email, subject, text, html))
        except MailNotConfigured:
            log.warning("rollout email not sent: SMTP_HOST is not set")
            break
        except Exception:  # noqa: BLE001 - one refused address must not stop the rest
            log.exception("rollout email failed", extra={"user_id": sub.user_id})
            continue
        sub.last_sent_on = monday
        sent += 1
    db.flush()
    return sent
