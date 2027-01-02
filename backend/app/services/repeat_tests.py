"""A second drive test of a finished site, because CPM added villages (UEP-130).

The site stays drive tested: it counts once, with its first date, and its
tested villages go on in Acceptance. Only the new villages wait
(``Village.awaiting_test``) until the repeat test is approved. While one is open
the site is on the Assign list again, without another health check.

**The PO.** A village CPM listed before as not target (Aghmari) was part of the
first job: no new PO. One that CPM never had is new work and needs one. Another
contractor than the first always needs one.
"""
from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable
from datetime import datetime, time, timedelta, timezone

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.core import audit_actions, jalali
from app.models.reference import Contractor, User
from app.models.submission import SubmissionItem
from app.models.workitem import (
    Assignment,
    AssignmentVillage,
    DriveTest,
    RepeatDriveTest,
    RepeatDriveTestVillage,
    Site,
    Village,
    WorkItem,
)
from app.services import cpm_columns as C
from app.services.action_queues import sla
from app.services.audit import record_audit
from app.services.mojri_tracker import match_key
from app.services.submissions import sightings
from app.services.visibility import visible_work_item_ids

#: Villages of one import are stored moments apart; one that came later than
#: this after the site's first was added by another file.
SAME_IMPORT = timedelta(hours=1)

NEW_PO, NO_PO = "new", "none"


def _now() -> datetime:
    return datetime.now(timezone.utc)


# --------------------------------------------------------------------------
# Opening and closing
# --------------------------------------------------------------------------
def open_of(db: Session, work_item_ids: Iterable[int]) -> dict[int, RepeatDriveTest]:
    """Each site's open repeat test."""
    ids = set(work_item_ids)
    if not ids:
        return {}
    rows = db.scalars(select(RepeatDriveTest).where(
        RepeatDriveTest.work_item_id.in_(ids), RepeatDriveTest.closed_at.is_(None)))
    return {r.work_item_id: r for r in rows}


def _was_aghmari(db: Session, wi: WorkItem, village: Village) -> bool:
    return sightings.was_sighted(db, match_key(wi.site.site_code if wi.site else None, wi.site_type, village.village_code))


def _close_the_first(db: Session, wi: WorkItem) -> None:
    """The first assignment and its test are finished work: they stay in the
    history, and make room for the second ones."""
    for row in (*wi.assignments, *wi.drive_tests):
        row.is_active = False
    for test in wi.drive_tests:
        if test.status == "Submitted":
            test.status = "Superseded"


def open_for(db: Session, wi: WorkItem, villages: list[Village], *, villages_before: int,
             user_id: int | None, reason: str) -> RepeatDriveTest | None:
    """Ask for a drive test of these villages of a finished site, or add them to
    the one that is already open. Caller commits."""
    if not villages:
        return None
    repeat = open_of(db, [wi.id]).get(wi.id)
    if repeat is None:
        _close_the_first(db, wi)
        repeat = RepeatDriveTest(
            work_item_id=wi.id, opened_at=_now(), villages_before=villages_before,
            first_test_on=wi.dt_date_gregorian, first_contractor_id=wi.dt_sc_contractor_id)
        db.add(repeat)
        wi.repeat_test_open = True
    known = {v.village_id for v in repeat.villages}
    added = [v for v in villages if v.id not in known]
    for village in added:
        village.awaiting_test = True
        repeat.villages.append(RepeatDriveTestVillage(village_id=village.id, was_aghmari=_was_aghmari(db, wi, village)))
    db.flush()
    held = _active(wi)
    for village in added if held else ():
        db.add(AssignmentVillage(assignment_id=held.id, village_id=village.id))
    _refresh(wi)
    record_audit(
        db, user_id=user_id, action=audit_actions.UPDATED, module="DriveTest", entity_type="WorkItem",
        entity_id=wi.id, new_value={"repeat_drive_test": [v.village_code for v in added]}, reason=reason)
    db.flush()
    return repeat


def _active(wi: WorkItem) -> Assignment | None:
    return max((a for a in wi.assignments if a.is_active), key=lambda a: a.id, default=None)


def _refresh(wi: WorkItem) -> None:
    from app.services.workflow import refresh_stage

    refresh_stage(wi)


def _let_go(db: Session, village_ids: Iterable[int]) -> None:
    # A deleted one keeps its mark: it was not tested if CPM brings it back.
    for village in db.scalars(select(Village).where(Village.id.in_(list(village_ids)), Village.deleted_at.is_(None))):
        village.awaiting_test = False


def _reopen_the_first(wi: WorkItem, repeat: RepeatDriveTest) -> None:
    """The first assignment and test are the site's last ones again."""
    opened = sla.as_datetime(repeat.opened_at)
    given = [a for a in wi.assignments if sla.as_datetime(a.assigned_at) <= opened]
    tests = [t for t in wi.drive_tests if t.status == "Approved"]
    for rows in (given, tests):
        if rows:
            max(rows, key=lambda row: row.id).is_active = True


def call_off(db: Session, wi: WorkItem, *, whole_site: bool = False) -> None:
    """Nothing is left to test a second time: CPM took the villages back, or
    the whole site is tested again (``whole_site``)."""
    repeat = open_of(db, [wi.id]).get(wi.id)
    if repeat is None:
        return
    _let_go(db, [v.village_id for v in repeat.villages])
    repeat.closed_at, wi.repeat_test_open = _now(), False
    _close_the_first(db, wi)
    db.flush()  # One active assignment per site: close before opening.
    if not whole_site:
        _reopen_the_first(wi, repeat)
    _refresh(wi)
    db.flush()


def drop_gone(db: Session, wi: WorkItem) -> None:
    """Without the villages CPM took off the site."""
    repeat = open_of(db, [wi.id]).get(wi.id)
    if repeat is None:
        return
    live = {v.id for v in wi.villages}
    gone = [v for v in repeat.villages if v.village_id not in live]
    if len(gone) == len(repeat.villages):
        call_off(db, wi)
        return
    for village in gone:
        repeat.villages.remove(village)
    db.flush()


def complete(db: Session, wi: WorkItem, test: DriveTest, assignment: Assignment | None, actor: User) -> bool:
    """The approved ``test`` was this site's repeat test: close it and let its
    villages into Acceptance. False when the site has none open."""
    repeat = open_of(db, [wi.id]).get(wi.id)
    if repeat is None:
        return False
    reported = {e.village_id for e in test.evidence if e.village_id is not None}
    # CPM may have added one more after the test was sent: it waits for its own.
    late = [v.village_id for v in repeat.villages if reported and v.village_id not in reported]
    _let_go(db, [v.village_id for v in repeat.villages])
    repeat.closed_at, repeat.second_test_on, repeat.drive_test_id = _now(), test.execution_date, test.id
    repeat.contractor_id = assignment.contractor_id if assignment else None
    wi.repeat_test_open = False
    db.flush()
    record_audit(
        db, user_id=actor.id, action=audit_actions.UPDATED, module="DriveTest", entity_type="WorkItem", entity_id=wi.id,
        new_value={"repeat_drive_test": "done", "drive_test_id": test.id, "on": test.execution_date.isoformat()})
    if late:
        open_for(db, wi, list(db.scalars(select(Village).where(Village.id.in_(late)))),
                 villages_before=len(wi.villages) - len(late), user_id=actor.id,
                 reason="Villages CPM added after the repeat drive test was sent (UEP-130)")
    return True


# --------------------------------------------------------------------------
# What a site's repeat test is about
# --------------------------------------------------------------------------
def po_of(repeat: RepeatDriveTest, contractor_id: int | None) -> tuple[str, list[int]]:
    """Whether ``contractor_id`` gets a new PO, and for which villages."""
    if contractor_id is not None and contractor_id != repeat.first_contractor_id:
        return NEW_PO, [v.village_id for v in repeat.villages]
    new = [v.village_id for v in repeat.villages if not v.was_aghmari]
    return (NEW_PO if new else NO_PO), new


def facts(db: Session, holders: dict[int, int | None]) -> dict[int, dict]:
    """Per site with an open repeat test, for its holder (``holders``: site ->
    contractor): the added villages, the PO, and the villages that passed."""
    found = open_of(db, holders)
    villages: dict[int, list[Village]] = defaultdict(list)
    for v in db.scalars(select(Village).where(Village.work_item_id.in_(list(found)), Village.deleted_at.is_(None))
                        .order_by(Village.village_name, Village.id)) if found else ():
        villages[v.work_item_id].append(v)
    out = {}
    for work_item_id, repeat in found.items():
        contractor = holders.get(work_item_id)
        po, new = po_of(repeat, contractor)
        mine = {v.village_id for v in repeat.villages}
        out[work_item_id] = {
            "added": len(mine), "po": po, "po_villages": new,
            "first_test_on": repeat.first_test_on,
            "passed": [{"id": v.id, "code": v.village_code, "name": v.village_name}
                       for v in villages[work_item_id] if v.id not in mine],
        }
    return out


# --------------------------------------------------------------------------
# The list for the PM
# --------------------------------------------------------------------------
def _reason(added: int, aghmari: int) -> str:
    if aghmari == added:
        return "Aghmari in CPM before"
    return "New in CPM" if not aghmari else f"{added - aghmari} new in CPM, {aghmari} Aghmari before"


def report(db: Session, user: User) -> dict:
    """Every site that CPM sent back for a second test, with the totals."""
    scoped = visible_work_item_ids(user, db)
    repeats = list(db.scalars(
        select(RepeatDriveTest).where(
            RepeatDriveTest.work_item_id.in_(scoped),
            or_(RepeatDriveTest.closed_at.is_(None), RepeatDriveTest.drive_test_id.isnot(None)))
        .order_by(RepeatDriveTest.opened_at.desc(), RepeatDriveTest.id.desc())))
    sites = {wi.id: wi for wi in db.scalars(
        select(WorkItem).where(WorkItem.id.in_({r.work_item_id for r in repeats}))
        .options(selectinload(WorkItem.site).selectinload(Site.province), selectinload(WorkItem.assignments)))}
    names = dict(db.execute(select(Contractor.id, Contractor.name)).all())
    villages = {v.id: v for v in db.scalars(
        select(Village).where(Village.id.in_({v.village_id for r in repeats for v in r.villages})))}
    rows = []
    for r in repeats:
        wi = sites[r.work_item_id]
        held = _active(wi) if r.closed_at is None else None
        contractor = r.contractor_id or (held.contractor_id if held else None)
        po, new = po_of(r, contractor)
        added = [villages[v.village_id] for v in r.villages if v.village_id in villages]
        rows.append({
            "id": r.id, "work_item_id": wi.id, "site_code": wi.site.site_code if wi.site else None,
            "province": wi.site.province.name if wi.site and wi.site.province else None,
            "villages_before": r.villages_before, "villages_after": r.villages_before + len(r.villages),
            "added": [{"id": v.id, "code": v.village_code, "name": v.village_name, "new_po": v.id in new} for v in added],
            "first_contractor": names.get(r.first_contractor_id), "contractor": names.get(contractor),
            "first_test_on": r.first_test_on, "second_test_on": r.second_test_on,
            "is_open": r.closed_at is None, "is_assigned": held is not None and held.returned_at is None,
            "po": po, "reason": _reason(len(r.villages), sum(v.was_aghmari for v in r.villages)),
        })
    tested = db.scalar(select(func.count(WorkItem.id)).where(
        WorkItem.id.in_(scoped), WorkItem.dt_status == C.DT_STATUS_DONE)) or 0
    return {
        "rows": rows,
        "totals": {
            "tested": tested, "twice": len({r["work_item_id"] for r in rows if not r["is_open"]}),
            "open": sum(r["is_open"] for r in rows), "new_po": sum(r["po"] == NEW_PO for r in rows),
        },
        "missed": len(missed(db, user)),
    }


# --------------------------------------------------------------------------
# Sites that were skipped before this rule
# --------------------------------------------------------------------------
def missed(db: Session, user: User) -> dict[int, list[Village]]:
    """Finished sites with villages CPM added after the drive test that no test
    covered: until UEP-130 an Aghmari village that became a target was left out."""
    first_seen = (
        select(Village.work_item_id, func.min(Village.first_seen_at).label("at"))
        .group_by(Village.work_item_id).subquery())
    rows = db.execute(
        select(Village, WorkItem.dt_date_gregorian, first_seen.c.at)
        .join(WorkItem, Village.work_item_id == WorkItem.id)
        .join(first_seen, first_seen.c.work_item_id == Village.work_item_id)
        .where(
            WorkItem.id.in_(visible_work_item_ids(user, db)), WorkItem.dt_status == C.DT_STATUS_DONE,
            WorkItem.repeat_test_open.is_(False), WorkItem.dt_date_gregorian.isnot(None),
            Village.deleted_at.is_(None), Village.first_seen_at > first_seen.c.at,
            Village.ict_status != "Approved", Village.cra_status != "Approved",
            Village.id.not_in(select(AssignmentVillage.village_id)),
            Village.id.not_in(select(SubmissionItem.village_id).where(SubmissionItem.superseded_at.is_(None))),
            Village.id.not_in(select(RepeatDriveTestVillage.village_id)))
    ).all()
    out: dict[int, list[Village]] = defaultdict(list)
    for village, tested_on, first in rows:
        seen, first = sla.as_datetime(village.first_seen_at), sla.as_datetime(first)
        end_of_test = datetime.combine(tested_on, time.max, tzinfo=jalali.TEHRAN)
        if seen - first > SAME_IMPORT and seen > end_of_test and C.is_pure_target(village.target_classification):
            out[village.work_item_id].append(village)
    return dict(out)


def send_missed(db: Session, user: User) -> int:
    """Open a repeat test for each of them. Returns how many sites."""
    found = missed(db, user)
    for wi in db.scalars(select(WorkItem).where(WorkItem.id.in_(list(found))).order_by(WorkItem.id).with_for_update()):
        new = found[wi.id]
        open_for(db, wi, new, villages_before=len(wi.villages) - len(new), user_id=user.id,
                 reason="Villages CPM added after the drive test, skipped until UEP-130")
    return len(found)
