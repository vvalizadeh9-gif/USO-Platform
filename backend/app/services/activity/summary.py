"""Daybook's payloads: tiles, "who is moving", quiet rows, the activity list
and the lists behind every number (UEP-43b A3-A6).

Every figure is a fold of the same counted events (:mod:`feed`), so a tile, a
row, the list and its Excel file cannot disagree.

* DT done counts **sites**; filed, approved and rejected count **villages**,
  once per authority per period even if recorded twice.
* "Waiting" for the quiet rows is Status's own entry list (UEP-43a); it is
  not defined again here.
"""
from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.acceptance_workflow import AUTHORITY_CRA, AUTHORITY_ICT
from app.models.acceptance import CpmImportBatch
from app.models.data_import import STATUS_APPLIED, ImportBatch, ImportChange
from app.models.workitem import Village
from app.services import kpi
from app.services.activity import feed as F
from app.services.activity import periods as P
from app.services.activity import query as Q
from app.services.performance import status as S
from app.services.performance.periods import tehran_day

FEED_PAGE = 30
CHIPS = 15
METRICS = ("dt", "filed", "approved", "rejected")
VERB = {F.T_FILED: "filed", F.T_APPROVED: "approved", F.T_REJECTED: "rejected"}


# ----- Counting ------------------------------------------------------------------


def pairs(events: list[F.Event], type_: str, authority: str | None = None) -> set[tuple]:
    """What is counted once: a site for DT done, an (authority, village) else."""
    out: set[tuple] = set()
    for e in events:
        if e.type != type_ or (authority and e.authority != authority):
            continue
        if type_ == F.T_DT:
            out.add((e.work_item_id,))
        else:
            out.update((e.authority, v) for v in e.village_ids)
    return out


def figures(events: list[F.Event]) -> dict[str, int]:
    return {m: len(pairs(events, {"dt": F.T_DT, "filed": F.T_FILED, "approved": F.T_APPROVED,
                                  "rejected": F.T_REJECTED}[m])) for m in METRICS}


def total(events: list[F.Event]) -> int:
    return sum(figures(events).values())


def _usual(events: list[F.Event], windows, measure) -> float | None:
    return P.usual_value([measure(Q.in_window(events, a, b)) for a, b in windows])


# ----- Tiles ------------------------------------------------------------------------


def _tile_counts(events: list[F.Event]) -> dict:
    dt = [e for e in events if e.type == F.T_DT]
    count = lambda t, a: len(pairs(events, t, a))  # noqa: E731
    return {
        "dt": len(pairs(events, F.T_DT)), "provinces": len({e.province for e in dt if e.province}),
        "filed": len(pairs(events, F.T_FILED)),
        "filed_ict": count(F.T_FILED, AUTHORITY_ICT), "filed_cra": count(F.T_FILED, AUTHORITY_CRA),
        "ict": count(F.T_APPROVED, AUTHORITY_ICT), "ict_rejected": count(F.T_REJECTED, AUTHORITY_ICT),
        "cra": count(F.T_APPROVED, AUTHORITY_CRA), "cra_rejected": count(F.T_REJECTED, AUTHORITY_CRA),
    }


def tiles(period_events: list[F.Event], scoped: list[F.Event], period: P.Period, today: date) -> list[dict]:
    now = _tile_counts(period_events)
    windows = P.usual_windows(period, today)
    out = []
    for key, name, unit in (("dt", "DT done", "sites"), ("filed", "Filed", "villages"),
                            ("ict", "ICT approved", "villages"), ("cra", "CRA approved", "villages")):
        usual = _usual(scoped, windows, lambda es, k=key: _tile_counts(es)[k])
        tile = {"key": key, "name": name, "unit": unit, "value": now[key],
                "usual": None if usual is None else round(usual, 1), "delta": P.delta(now[key], usual)}
        if key == "dt":
            tile["provinces"] = now["provinces"]
        elif key == "filed":
            tile.update(ict=now["filed_ict"], cra=now["filed_cra"])
        else:
            tile["rejected"] = now[f"{key}_rejected"]
        out.append(tile)
    return out


# ----- Who is moving -------------------------------------------------------------------


def _grouped(events: list[F.Event], lens: str, people: F.Directory) -> dict[str, list[F.Event]]:
    groups: dict[str, list[F.Event]] = defaultdict(list)
    for e in events:
        name = Q.label_of(e, lens, people)
        if name:
            groups[name].append(e)
    return groups


def _plural(n: int, one: str, many: str) -> str:
    return f"{n} {one if n == 1 else many}"


def _entry_matches(entry, filters: dict[str, str], people: F.Directory) -> bool:
    site = entry.village.site
    owners = people.ownership.at(site.province_fa, None)
    seen = {"contractor": site.contractor or F.UNATTRIBUTED, "province": site.province_fa,
            "region": owners.region if owners else None,
            "coordinator": owners.coordinator if owners else None}
    return all(seen[k] == v for k, v in filters.items())


def waiting(db: Session, user, lens: str, filters: dict[str, str], people: F.Directory) -> dict[str, str]:
    """``name -> what is waiting`` from Status's entries (A5): a contractor's
    sites waiting for DT and villages to file; filings waiting for validation
    in a coordinator's provinces; anything open in a province or region."""
    status = S.build(db, user, None)
    found: dict[str, dict[str, set]] = defaultdict(lambda: defaultdict(set))
    for column, col in status.columns.items():
        for entry in col.entries:
            if not _entry_matches(entry, filters, people):
                continue
            site, place = entry.village.site, entry.place
            owners = people.ownership.at(site.province_fa, None)
            if lens == Q.LENS_CONTRACTOR and place.owner == S.OWNER_CONTRACTOR:
                key = site.contractor or F.UNATTRIBUTED
                found[key]["sites" if column == S.COLUMN_DT else "files"].add(
                    site.id if column == S.COLUMN_DT else (column, entry.village.id))
            elif lens == Q.LENS_COORDINATOR and place.reason == S.R_VALIDATION and owners:
                found[owners.coordinator]["validation"].add((column, entry.village.id))
            elif lens == Q.LENS_PROVINCE and site.province_fa:
                found[site.province_fa]["open"].add((column, entry.village.id))
            elif lens == Q.LENS_REGION and owners:
                found[owners.region]["open"].add((column, entry.village.id))
    return {name: _waiting_text(kinds) for name, kinds in found.items()}


def _waiting_text(kinds: dict[str, set]) -> str:
    parts = []
    if kinds.get("sites"):
        parts.append(_plural(len(kinds["sites"]), "site waiting DT", "sites waiting DT"))
    if kinds.get("files"):
        parts.append(_plural(len(kinds["files"]), "village to file", "villages to file"))
    if kinds.get("validation"):
        parts.append(_plural(len(kinds["validation"]), "filing waiting validation",
                             "filings waiting validation"))
    if kinds.get("open"):
        parts.append(_plural(len(kinds["open"]), "village waiting", "villages waiting"))
    return " · ".join(parts)


def _universe(db: Session, lens: str, access: Q.Access, seen: set[str]) -> set[str]:
    """Everyone who could be listed: for PM and Viewer the lens's whole
    list, for anyone else only whom their scope has met."""
    if not access.compare:
        return set(seen)
    return set(seen) | set(kpi.lens_options(db, lens))


def _last_days(scoped: list[F.Event], lens: str, people: F.Directory, today: date) -> dict[str, int]:
    last: dict[str, date] = {}
    for e in scoped:
        name = Q.label_of(e, lens, people)
        if name and (name not in last or Q.event_day(e) > last[name]):
            last[name] = Q.event_day(e)
    return {name: max((today - day).days, 0) for name, day in last.items()}


def who_is_moving(db: Session, user, query: Q.Query, access: Q.Access, people: F.Directory,
                  events: list[F.Event], today: date) -> dict:
    lens, period = query.lens, query.period
    base = Q.selected(events, query, access, people, skip=lens)
    scoped = [e for e in events if Q.in_access(e, access)]
    now_groups = _grouped(Q.in_window(base, period.start, period.end), lens, people)
    windows = P.usual_windows(period, today)
    usual_groups = [_grouped(Q.in_window(base, a, b), lens, people) for a, b in windows]
    rows = []
    for name, evs in now_groups.items():
        fig = figures(evs)
        cur = sum(fig.values())
        usual = P.usual_value([total(g.get(name, [])) for g in usual_groups])
        rows.append({"name": name, **fig, "total": cur, "delta": P.delta(cur, usual)})
    rows.sort(key=lambda r: (-r["total"], r["name"]))
    active = {r["name"] for r in rows}
    waits = waiting(db, user, lens, query.without(lens), people)
    last = _last_days(scoped, lens, people, today)
    names = _universe(db, lens, access, set(now_groups) | set(waits) | set(last))
    quiet = [{"name": n, "waiting": waits[n], "last_days": last.get(n)}
             for n in sorted(names - active) if waits.get(n)]
    quiet.sort(key=lambda r: (-(r["last_days"] if r["last_days"] is not None else 10**6), r["name"]))
    idle = sorted(names - active - {q["name"] for q in quiet})
    return {"rows": rows, "quiet": quiet, "idle": idle}


# ----- Import lines -----------------------------------------------------------------------


def import_lines(db: Session, period: P.Period) -> list[dict]:
    """"CPM import · 2 Dec · 312 changes": imports that changed statuses on a
    day of the period. A note only; imports are never activity."""
    start, end = Q.tehran_start(period.start), Q.tehran_start(period.end)
    out = []
    for at, changed in db.execute(select(CpmImportBatch.created_at, CpmImportBatch.changed_count).where(
            CpmImportBatch.created_at >= start, CpmImportBatch.created_at < end)):
        out.append(_import_line("CPM import", at, changed))
    for at, changes in db.execute(
        select(ImportBatch.applied_at, func.count(ImportChange.id))
        .join(ImportChange, ImportChange.batch_id == ImportBatch.id)
        .where(ImportBatch.status == STATUS_APPLIED, ImportChange.applied.is_(True),
               ImportBatch.applied_at >= start, ImportBatch.applied_at < end)
        .group_by(ImportBatch.id, ImportBatch.applied_at)
    ):
        out.append(_import_line("Data import", at, changes))
    return sorted((o for o in out if o["changes"]), key=lambda o: o["day"])


def _import_line(source: str, at: datetime, changes: int) -> dict:
    day = tehran_day(at)
    return {"source": source, "day": day.isoformat(), "changes": changes,
            "text": f"{source} · {day.day} {day:%b} · {_plural(changes, 'change', 'changes')}"}


# ----- The payload --------------------------------------------------------------------------


def summary(db: Session, user, query: Q.Query) -> dict:
    now = P.tehran_now()
    today = now.date()
    access = Q.access_for(db, user, query)
    query = Q.with_default_lens(query, access)
    people = F.Directory(db)
    period = query.period
    events = Q.history(db, people, today)
    scoped = Q.selected(events, query, access, people)
    in_period = Q.in_window(scoped, period.start, period.end)
    out = {
        "as_of": today.isoformat(), "period": period.as_dict(today), "gauge": P.gauge(period, now),
        "lens": query.lens, "filters": query.filters, "contractor_view": access.contractor_id is None,
        "tiles": tiles(in_period, scoped, period, today), "imports": import_lines(db, period),
        **who_is_moving(db, user, query, access, people, events, today),
    }
    if not out["period"]["recorded"]:
        out.update(rows=[], quiet=[], idle=[], imports=[])
        out["tiles"] = [{**t, "value": 0, "delta": P.delta(0, None)} for t in out["tiles"]]
    return out


# ----- The activity list -----------------------------------------------------------------------


def _folded(db: Session, user, query: Q.Query, people: F.Directory, window: tuple[date, date] | None = None):
    access = Q.access_for(db, user, query)
    start, end = window or (query.period.start, query.period.end)
    events = F.load(db, people, Q.tehran_start(start), Q.tehran_start(end))
    chosen = [e for e in Q.selected(events, query, access, people) if Q.type_match(e, query.type)]
    return F.letters(chosen)


def _codes(db: Session, ids: list[int]) -> dict[int, str | None]:
    if not ids:
        return {}
    return dict(db.execute(select(Village.id, Village.village_code).where(Village.id.in_(ids))).all())


def _item(e: F.Event, people: F.Directory, codes: dict[int, str | None]) -> dict:
    ids = list(e.village_ids)
    shown = ids[:CHIPS]
    letter = F.is_real_letter(e.letter_no) and len(ids) > 1 and e.type != F.T_DT
    return {
        "key": e.key, "type": e.type, "authority": e.authority, "at": e.at.isoformat(),
        "kind": "dt" if e.type == F.T_DT else ("letter" if letter else "village"),
        "site_code": e.site_code, "letter": e.letter_no.strip() if F.is_real_letter(e.letter_no) else None,
        "contractor": people.contractor_name(e.contractor_id), "province": e.province,
        "by": people.name(e.coordinator_user_id), "village_count": len(ids),
        "villages": [{"id": v, "code": codes.get(v)} for v in shown], "more": max(len(ids) - CHIPS, 0),
    }


def activity(db: Session, user, query: Q.Query, before: str | None = None) -> dict:
    """The newest 30 events (older than ``before``), and the newest key."""
    people = F.Directory(db)
    items = _folded(db, user, query, people)
    page = [e for e in items if before is None or e.key < before]
    chosen = page[:FEED_PAGE]
    codes = _codes(db, [v for e in chosen for v in e.village_ids[:CHIPS]])
    return {"items": [_item(e, people, codes) for e in chosen],
            "latest_key": items[0].key if items else None, "has_more": len(page) > FEED_PAGE}


def newer(db: Session, user, query: Q.Query, since: str) -> dict:
    """How many activities are newer than ``since`` (today's, for Day's live
    button). Reads only the days since."""
    people = F.Directory(db)
    day = tehran_day(F.key_time(since))
    items = _folded(db, user, query, people, (day, P.tehran_now().date() + timedelta(days=1)))
    return {"count": sum(1 for e in items if e.key > since)}


# ----- The list behind a number -------------------------------------------------------------------


def _village_state(ict: str | None, cra: str | None) -> str:
    if ict == "Approved" and cra == "Approved":
        return "Approved by both"
    if ict == "Approved" or cra == "Approved":
        return "ICT approved" if ict == "Approved" else "CRA approved"
    if "Rejected" in (ict, cra):
        return f"{'ICT' if ict == 'Rejected' else 'CRA'} rejected"
    return "Waiting"


def _detail(e: F.Event, people: F.Directory) -> str:
    day = tehran_day(e.at)
    head = "Drive test confirmed" if e.type == F.T_DT else f"{e.authority} {VERB[e.type]}"
    parts = [head, f"letter {e.letter_no.strip()}" if F.is_real_letter(e.letter_no) else None,
             f"{day.day} {day:%b}", f"by {people.name(e.coordinator_user_id)}" if e.coordinator_user_id else None]
    return " · ".join(p for p in parts if p)


def drill(db: Session, user, query: Q.Query, metric: str, authority: str | None = None,
          limit: int | None = None) -> dict:
    """The sites (DT done) or villages behind one number; ``total`` is the
    number clicked and the Excel file is this list without ``limit``."""
    if metric not in METRICS:
        raise Q.HTTPException(422, f"metric must be one of {', '.join(METRICS)}")
    people = F.Directory(db)
    access = Q.access_for(db, user, query)
    events = Q.history(db, people, P.tehran_now().date())
    chosen = Q.in_window(Q.selected(events, query, access, people), query.period.start, query.period.end)
    wanted = {"dt": F.T_DT, "filed": F.T_FILED, "approved": F.T_APPROVED, "rejected": F.T_REJECTED}[metric]
    chosen = [e for e in chosen if e.type == wanted and (not authority or e.authority == authority)]
    items = _site_items(chosen, people) if metric == "dt" else _village_items(db, chosen, people)
    items.sort(key=lambda i: (str(i["site_id"]), str(i.get("village_id") or ""), i["state"]))
    return {"unit": "sites" if metric == "dt" else "villages", "total": len(items),
            "items": items if limit is None else items[:limit],
            "villages": len({v for e in chosen for v in e.village_ids}),
            "sites": len({e.site_code for e in chosen})}


def _site_items(events: list[F.Event], people: F.Directory) -> list[dict]:
    latest: dict[int, F.Event] = {}
    for e in sorted(events, key=lambda e: e.key):
        latest[e.work_item_id] = e
    return [{"site_id": e.site_code, "villages": len(e.village_ids), "province": e.province,
             "contractor": people.contractor_name(e.contractor_id), "state": "DT done",
             "detail": _detail(e, people), "days": None} for e in latest.values()]


def _village_items(db: Session, events: list[F.Event], people: F.Directory) -> list[dict]:
    latest: dict[tuple, F.Event] = {}
    for e in sorted(events, key=lambda e: e.key):
        for v in e.village_ids:
            latest[(e.authority, v)] = e
    info = {vid: (code, name, ict, cra) for vid, code, name, ict, cra in db.execute(
        select(Village.id, Village.village_code, Village.village_name, Village.ict_status, Village.cra_status)
        .where(Village.id.in_({v for _a, v in latest})))}
    return [{"site_id": e.site_code, "village_id": info[v][0], "village_name": info[v][1],
             "province": e.province, "contractor": people.contractor_name(e.contractor_id),
             "state": _village_state(info[v][2], info[v][3]), "detail": _detail(e, people), "days": None}
            for (_a, v), e in latest.items() if v in info]


def activity_all(db: Session, user, query: Q.Query) -> list[dict]:
    """The period's whole activity list (for the Export file)."""
    people = F.Directory(db)
    folded = _folded(db, user, query, people)
    return [_item(e, people, {}) for e in folded]
