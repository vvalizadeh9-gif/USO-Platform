"""The changed sites of one file, a line each: what the CPM changed, how far
the site has come, what waits for an answer and what taking it means (UEP-117).

A site is put together from its change rows and from the change requests about
it. The requests speak of UEP and win over the file: "2G to 4G" is what the PM
answers, also where the file before already said 3G.
"""
from __future__ import annotations

import json
from collections import defaultdict
from collections.abc import Iterable, Sequence
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone

from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session, selectinload

from app.models.acceptance import CpmChangeRequest, CpmImportBatch
from app.models.cpm_comparison import (
    ADDED, MOVED, REMOVED, SITE, TYPE, VALUE, VILLAGE, CpmChange, CpmComparison, CpmComparisonSite,
)
from app.models.workitem import Assignment, Site, Village, WorkItem
from app.services import cpm_columns as C
from app.services import drive_test_analytics as dta
from app.services.cpm_apply import untested_villages
from app.services.cpm_comparison import states, words
from app.services.cpm_comparison.compare import Change, Difference
from app.services.cpm_comparison.meaning import Facts, Meaning, counted, listed, meaning_of
from app.services.cpm_stage import ON_AIR, LiveSites
from app.services.explorer import on_air_date
from app.services.explorer_village_history import removed_code
from app.services.record_corrections.fields import day_text
from app.services.tech_parser import parse_technologies

Key = tuple[str, str]
NEW, GONE, SAME = "new", "gone", "same"
_NOT_FILED = "NotFiled"
#: A PM answers these together, in the order they are applied.
_ORDER = (states.SITE_TYPE, states.TECHNOLOGY, states.VILLAGES, states.SITE_REMOVED)
_CHUNK = 5000


@dataclass(slots=True)
class _Group:
    """What is known of one site before it is put in words."""

    key: Key
    rows: list[CpmChange] = field(default_factory=list)
    requests: list[CpmChangeRequest] = field(default_factory=list)
    work_item: WorkItem | None = None
    kept: CpmComparisonSite | None = None

    def row(self, *kinds: str, name: str | None = None) -> CpmChange | None:
        return next((r for r in self.rows if r.entity == SITE and r.kind in kinds and r.field == name), None)

    def request(self, change_type: str) -> CpmChangeRequest | None:
        """The last one about this very site; a "No Site ID" place it was
        before asks only to be let go."""
        return next((r for r in reversed(self.requests)
                     if r.change_type == change_type and r.site_code == self.key[0]), None)


# --------------------------------------------------------------------------
# Putting the groups together
# --------------------------------------------------------------------------
def _requests(db: Session, batch_id: int | None, rows: Iterable[CpmChange], since: datetime | None) -> list[CpmChangeRequest]:
    """The requests of a file. ``since``: the day the newest file came in; it
    also shows what waits from an earlier one, or was answered after that day."""
    r = CpmChangeRequest
    ids = sorted({row.change_request_id for row in rows if row.change_request_id})
    found = {q.id: q for at in range(0, len(ids), _CHUNK)
             for q in db.scalars(select(r).where(r.id.in_(ids[at:at + _CHUNK])))}
    more = [r.import_batch_id == batch_id] if batch_id is not None else []
    if since is not None:
        more += [r.status == "Pending", and_(r.decided_by.is_not(None), r.decided_at >= since)]
    if more:
        found |= {q.id: q for q in db.scalars(select(r).where(or_(*more)))}
    return [found[i] for i in sorted(found)]


def _work_items(db: Session, codes: Iterable[str]) -> dict[Key, WorkItem]:
    wanted, found = sorted(set(codes)), {}
    for at in range(0, len(wanted), _CHUNK):
        for wi in db.scalars(
            select(WorkItem).join(Site, WorkItem.site_id == Site.id)
            .where(Site.site_code.in_(wanted[at:at + _CHUNK]))
            .options(selectinload(WorkItem.site).selectinload(Site.province), selectinload(WorkItem.dt_sc_contractor),
                     selectinload(WorkItem.assignments).selectinload(Assignment.contractor))
        ):
            found[(wi.site.site_code, wi.site_type)] = wi
    return found


def _grouped(rows: Iterable[CpmChange], requests: Sequence[CpmChangeRequest], held: dict[Key, WorkItem]) -> list[_Group]:
    groups: dict[Key, _Group] = {}

    def group(key: Key) -> _Group:
        if key not in groups:
            groups[key] = _Group(key, work_item=held.get(key))
        return groups[key]

    asked_in: dict[int, list[Key]] = defaultdict(list)
    for row in rows:
        key = (row.site_code, row.site_type)
        group(key).rows.append(row)
        if row.change_request_id and key not in asked_in[row.change_request_id]:
            asked_in[row.change_request_id].append(key)

    types = {wi.id: wi for wi in held.values()}
    turned = {r.work_item_id: r.new_value for r in requests if r.change_type == states.SITE_TYPE and r.work_item_id}
    for request in requests:
        wi = types.get(request.work_item_id)
        key = next((k for k in asked_in.get(request.id, ())
                    if k[0] == request.site_code or C.is_unnumbered(request.site_code)), None)
        if key is None:
            own_type = turned.get(request.work_item_id) or (wi.site_type if wi else request.new_value)
            key = (request.site_code, own_type or "")
        found = group(key)
        found.requests.append(request)
        if wi is not None and request.site_code == key[0]:
            found.work_item = wi
    return list(groups.values())


# --------------------------------------------------------------------------
# One group in words
# --------------------------------------------------------------------------
@dataclass(slots=True)
class _Villages:
    came: list[dict] = field(default_factory=list)
    gone: list[dict] = field(default_factory=list)
    before: int | None = None

    @property
    def now(self) -> int | None:
        return None if self.before is None else self.before + len(self.came) - len(self.gone)


def _is_target(*types: str | None) -> bool:
    return any(C.is_pure_target(t) for t in types)


def _villages_of(group: _Group) -> _Villages:
    request = group.request(states.VILLAGES)
    if request is not None:
        payload = json.loads(request.payload_json or "{}")
        gone = [{"village_code": removed_code(v), "village_name": v.get("village_name") if isinstance(v, dict) else None}
                for v in payload.get("removed", [])]
        return _Villages(payload.get("added", []), gone, int(request.old_value) if request.old_value else None)
    out = _Villages()
    for row in group.rows:
        if row.entity != VILLAGE or row.kind == VALUE:
            continue
        place = {"village_code": row.village_code, "village_name": row.village_name}
        if row.kind in (ADDED, MOVED) and _is_target(row.type) or row.kind == TYPE and _is_target(row.new):
            out.came.append(place)
        elif row.kind == REMOVED and _is_target(row.type) or row.kind == TYPE and _is_target(row.old):
            out.gone.append(place)
    second = group.request(states.SITE_TYPE)
    if second is not None and second.work_item_id is None and not out.came:
        out.came = json.loads(second.payload_json or "{}").get("villages", [])
    return out


@dataclass(slots=True)
class _Said:
    """What the CPM says of the site."""

    group: _Group
    villages: _Villages
    added: CpmChange | None = None
    removed: bool = False
    second_type: CpmChangeRequest | None = None
    #: (before, now)
    new_type: tuple[str | None, str | None] | None = None
    technology: tuple[str | None, str | None] | None = None

    @property
    def got_id(self) -> bool:
        return bool(self.new_type) and self.new_type[0] == C.NO_SITE_ID

    @property
    def is_whole(self) -> bool:
        """The site itself came or went: its villages are not counted apart."""
        return bool(self.added or self.removed or self.second_type)


def _said(group: _Group) -> _Said:
    typed, tech = group.request(states.SITE_TYPE), group.request(states.TECHNOLOGY)
    type_row, tech_row = group.row(TYPE), group.row(VALUE, name="technology")
    out = _Said(group, _villages_of(group), added=group.row(ADDED))
    out.removed = bool(group.row(REMOVED) or group.request(states.SITE_REMOVED))
    if typed is not None and typed.work_item_id is None:
        out.second_type = typed
    elif typed is not None:
        out.new_type = (typed.old_value, typed.new_value)
    elif type_row is not None:
        out.new_type = (type_row.old, type_row.new)
    if tech is not None:
        out.technology = (tech.old_value, tech.new_value)
    elif tech_row is not None:
        out.technology = (tech_row.old, tech_row.new)
    return out


def _lines(said: _Said) -> list[dict]:
    lines, villages = [], said.villages

    def line(what: str, before: str | None, now: str | None) -> None:
        lines.append({"what": what, "from": before, "to": now})

    site_type, code = said.group.key[1], said.group.key[0]
    if said.second_type or said.added:
        what = "Second type" if said.second_type else "New site"
        line(what, None, f"{site_type}, {counted(len(villages.came), 'village')}")
    if said.removed:
        line("Removed", f"{site_type}, {counted(len(villages.gone), 'village')}" if villages.gone else site_type, "Not in the CPM")
    if said.got_id:
        line("Site ID", "No site ID", code)
    elif said.new_type:
        line("Type", *said.new_type)
    if said.technology:
        line("Technology", *said.technology)
    if not said.is_whole and not said.got_id and (villages.came or villages.gone):
        if villages.before is not None and villages.now != villages.before:
            line("Villages", str(villages.before), str(villages.now))
        else:
            line("Villages", *(listed([v.get("village_name") or v.get("village_code") or "?" for v in some]) or None
                               for some in (villages.gone, villages.came)))
    return lines


def _facts(said: _Said, stage: str, statuses: Sequence[str], untested: int) -> Facts:
    wi, was, now = said.group.work_item, [], []
    if said.technology:
        was, now = (parse_technologies(t) for t in said.technology)
    is_whole = said.is_whole or said.got_id
    return Facts(
        is_live=stage == ON_AIR, is_added=said.added is not None, is_removed=said.removed,
        is_second_type=said.second_type is not None, is_new_type=said.new_type is not None and not said.got_id,
        got_id=said.got_id, plus=[t for t in now if t not in was], minus=[t for t in was if t not in now],
        came=0 if is_whole else len(said.villages.came), gone=0 if is_whole else len(said.villages.gone),
        is_tested=wi is not None and dta.is_dt_done(wi), is_filed=any(s != _NOT_FILED for s in statuses),
        untested=0 if is_whole else untested,
    )


def _company(wi: WorkItem | None) -> str | None:
    if wi is None:
        return None
    active = next((a for a in wi.assignments if a.is_active), None)
    company = active.contractor if active is not None else wi.dt_sc_contractor
    return company.name if company is not None else None


def _village_lines(said: _Said, held: Sequence[Village]) -> list[dict]:
    """New ones first, then the ones that went, then the rest."""
    came = {v.get("village_code"): v for v in said.villages.came}
    gone = {v.get("village_code"): v for v in said.villages.gone}
    by_code = {v.village_code: v for v in sorted(held, key=lambda v: v.deleted_at is None)}

    def line(code: str | None, name: str | None, status: str) -> dict:
        village = by_code.get(code)
        ict, cra = ((None if s == _NOT_FILED else s) for s in (village.ict_status, village.cra_status)) if village else (None, None)
        return {"code": code, "name": name or (village.village_name if village else None), "status": status, "ict": ict, "cra": cra}

    out = [line(code, v.get("village_name"), NEW) for code, v in came.items()]
    out += [line(code, v.get("village_name"), GONE) for code, v in gone.items() if code not in came]
    return out + [line(code, v.village_name, SAME) for code, v in by_code.items()
                  if code not in came and code not in gone and v.deleted_at is None and _is_target(v.target_classification)]


class _Answers:
    """How the requests of one site stand."""

    def __init__(self, group: _Group, stage: str) -> None:
        self.open = [r for r in sorted(group.requests, key=lambda r: (_ORDER.index(r.change_type), r.id))
                     if r.status == "Pending"] if stage == ON_AIR else []
        decided = [r for r in group.requests if r.status != "Pending" and r.decided_by is not None]
        self.asks = stage == ON_AIR and bool(self.open or decided)
        self.answer = None if self.open or not decided else (
            "taken" if any(r.status == "Accepted" for r in decided) else "refused")
        self.is_asked_again = any(states.is_asked_again(r) for r in group.requests) and not self.asks
        gone = group.request(states.SITE_REMOVED)
        is_out = group.work_item is not None and group.work_item.deleted_at is not None
        self.restore_id = gone.id if gone is not None and gone.status == "Accepted" and is_out else None
        self.is_back = gone is not None and gone.status not in ("Accepted", "Pending") and not is_out


def _outcome(group: _Group, facts: Facts, answers: _Answers) -> Meaning:
    if group.kept is not None and group.kept.meaning and not answers.open:
        return Meaning(**json.loads(group.kept.meaning))
    if answers.is_asked_again:
        out = Meaning(short="Asked again with a newer file")
        out.add("history", "", "Nobody answered before the next CPM file came. It asks again.")
        return out
    if answers.is_back:
        out = Meaning(short="Kept in UEP")
        out.add("undo", "good", "The site stays in UEP with all it holds")
        return out
    if answers.answer == "refused":
        out = Meaning(short="Kept ours")
        out.add("tick", "", "UEP kept its own values")
        return out
    out = meaning_of(facts)
    if not answers.open:
        out.can_retest = False
    return out


def _one(group: _Group, stage: str, held: Sequence[Village], sighted: Sequence[dict]) -> dict | None:
    said = _said(group)
    lines = _lines(said)
    if not lines:
        return None
    wi, answers = group.work_item, _Answers(group, stage)
    live = [v for v in held if v.deleted_at is None and _is_target(v.target_classification)]
    facts = _facts(said, stage, [s for v in live for s in (v.ict_status, v.cra_status)], len(sighted))
    villages = _village_lines(said, held)
    province = next((r.province for r in group.rows if r.province), None) or (
        wi.site.province.name if wi is not None and wi.site.province else None)
    n = {status: sum(v["status"] == status for v in villages) for status in (NEW, GONE, SAME)}
    return {
        "id": "|".join(group.key), "site_code": group.key[0], "site_type": group.key[1], "province": province,
        "contractor": _company(wi), "stage": stage,
        "since": (day_text(on_air_date(wi), wi.launch_date_shamsi) or None) if wi is not None and stage == ON_AIR else None,
        "asks": answers.asks, "answer": answers.answer, "requests": [r.id for r in answers.open],
        "restore_id": answers.restore_id, "lines": lines, "villages": villages,
        "villages_from": n[GONE] + n[SAME], "villages_to": n[NEW] + n[SAME],
        "also": [{"what": words.FIELDS[r.field], "from": r.old, "to": r.new} for r in group.rows
                 if r.entity == SITE and r.kind == VALUE and r.field != "technology" and r.state == states.TAKEN],
        **asdict(_outcome(group, facts, answers)),
    }


def _held_villages(db: Session, groups: Iterable[_Group]) -> dict[int, list[Village]]:
    ids = sorted({g.work_item.id for g in groups if g.work_item is not None})
    out: dict[int, list[Village]] = defaultdict(list)
    for at in range(0, len(ids), _CHUNK):
        for v in db.scalars(select(Village).where(Village.work_item_id.in_(ids[at:at + _CHUNK])).order_by(Village.id)):
            out[v.work_item_id].append(v)
    return out


def _stage(group: _Group, live: LiveSites) -> str:
    """How far the site had come; one that waits for an answer is on air."""
    if any(r.status == "Pending" for r in group.requests):
        return ON_AIR
    if group.kept is not None:
        return group.kept.stage
    # Nothing in UEP to ask: only an erase leaves that, and it is history.
    return live.stage_of(group.work_item) if group.work_item is not None else ON_AIR


def _sites(db: Session, rows: Sequence[CpmChange], requests: Sequence[CpmChangeRequest],
           kept: dict[Key, CpmComparisonSite], provinces: Sequence[str] | None) -> list[dict]:
    held = _work_items(db, [*(r.site_code for r in rows), *(r.site_code for r in requests)])
    groups = _grouped(rows, requests, held)
    villages, live = _held_villages(db, groups), LiveSites(db)
    out = []
    for group in groups:
        group.kept = kept.get(group.key)
        wi, request = group.work_item, group.request(states.VILLAGES)
        untested = untested_villages(db, wi, request) if wi is not None and request is not None and request.status == "Pending" else []
        site = _one(group, _stage(group, live), villages.get(wi.id, []) if wi is not None else [], untested)
        if site is not None and (provinces is None or site["province"] in provinces):
            out.append(site)
    return sorted(out, key=lambda s: s["id"])


# --------------------------------------------------------------------------
# For the page, the preview and the import
# --------------------------------------------------------------------------
def of_comparison(db: Session, comparison: CpmComparison, provinces: Sequence[str] | None, is_newest: bool) -> list[dict]:
    """The sites a file changed; for the newest one also those that wait since
    an earlier file."""
    c, s = CpmChange, CpmComparisonSite
    rows = list(db.scalars(select(c).where(c.comparison_id == comparison.id).order_by(c.id)))
    kept = {(k.site_code, k.site_type): k for k in db.scalars(select(s).where(s.comparison_id == comparison.id))}
    return _sites(db, rows, _requests(db, comparison.import_batch_id, rows, comparison.imported_at if is_newest else None), kept, provinces)


def of_preview(db: Session, batch: CpmImportBatch, difference: Difference) -> list[dict]:
    """The same for a file that is only looked at."""
    state = states.States(db, batch)
    rows = [CpmChange(**state.row(0, change)) for change in difference.changes]
    return _sites(db, rows, _requests(db, batch.id, rows, datetime.now(timezone.utc)), {}, None)


def stage_rows(db: Session, batch: CpmImportBatch, comparison_id: int, changes: Iterable[Change]) -> list[dict]:
    """The stage of every site a file changed, as it stands at the import."""
    state = states.States(db, batch)
    rows = [CpmChange(**state.row(comparison_id, change)) for change in changes]
    requests = _requests(db, batch.id, rows, None)
    held = _work_items(db, [*(r.site_code for r in rows), *(r.site_code for r in requests)])
    live = LiveSites(db)
    return [{"comparison_id": comparison_id, "site_code": g.key[0], "site_type": g.key[1], "stage": _stage(g, live)}
            for g in _grouped(rows, requests, held)]
