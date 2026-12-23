"""UEP-62/63: villages counted as already sent to ICT, per the Mojri tracker.

Each Mojri import re-computes the mark: a DT-done village the tracker lists on
the ICT side, with no submission item, gets the import run's id; every other
mark is cleared. Such a village is not Ready and Mojri follow-up never sees it,
yet it has no submission item and no sent date, so acceptance aging is
untouched. A village in the tracker that is not DT done is never counted; it
shows in the mismatch list. "Send to ICT after all" clears the mark until the
next tracker import; erasing CPM data deletes the villages and the mark.
"""
from __future__ import annotations

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.models.mojri import IN_TRACKER, MojriTrackerStatus
from app.models.reference import User
from app.models.workitem import Village, WorkItem
from app.services.submissions import ready, scope

MAX_ROWS = 2000


def _dt_done(db: Session, village_ids: set[int]) -> set[int]:
    if not village_ids:
        return set()
    return set(db.execute(
        select(Village.id).join(WorkItem, Village.work_item_id == WorkItem.id)
        .where(scope.universe(db), Village.id.in_(village_ids))
    ).scalars())


def split(db: Session, in_tracker_without_item: set[int]) -> tuple[set[int], set[int]]:
    """(DT done: to count, not DT done: mismatch) among tracker villages with no item."""
    done = _dt_done(db, in_tracker_without_item)
    return done, in_tracker_without_item - done


def recompute(db: Session, run_id: int, to_count: set[int]) -> dict:
    """Mark exactly ``to_count`` with the tracker run; clear every other mark."""
    db.flush()
    cleared = db.execute(
        update(Village).where(Village.counted_as_sent_import_id.isnot(None), Village.id.not_in(to_count))
        .values(counted_as_sent_import_id=None).execution_options(synchronize_session=False)
    ).rowcount
    if to_count:
        db.execute(
            update(Village).where(Village.id.in_(to_count)).values(counted_as_sent_import_id=run_id)
            .execution_options(synchronize_session=False)
        )
    return {"counted": len(to_count), "uncounted": cleared}


def clear(db: Session, village_ids: list[int]) -> int:
    return db.execute(
        update(Village)
        .where(Village.id.in_(village_ids), Village.counted_as_sent_import_id.isnot(None))
        .values(counted_as_sent_import_id=None)
        .execution_options(synchronize_session=False)
    ).rowcount


def cpm_rows(db: Session, user: User) -> dict:
    """DT done in CPM, not approved in UEP, not sent: the not-counted first."""
    stmt = scope.village_select(
        Village.counted_as_sent_import_id.label("counted"), WorkItem.dt_date_gregorian,
    ).where(scope.universe(db), ~ready.active_item_exists())
    rows = db.execute(scope.in_scope(stmt, db, user)).all()
    in_uep = ready.approved_in_app(db, {r.work_item_id for r in rows})
    rows = sorted((r for r in rows if r.work_item_id not in in_uep),
                  key=lambda r: (r.counted is not None, r.site_code or "", r.village_code or ""))
    counted = sum(1 for r in rows if r.counted is not None)
    return {
        "no_ssv": len(rows) - counted, "counted": counted,
        "rows": [{
            "work_item_id": r.work_item_id, "village_id": r.village_id,
            "village_code": r.village_code, "village_name": r.village_name,
            "site_code": r.site_code, "site_type": r.site_type, "province": r.province,
            "cra_region": r.cra_region, "dt_date": r.dt_date_gregorian, "counted": r.counted is not None,
        } for r in rows[:MAX_ROWS]],
        "mismatch": mismatch_rows(db, user),
    }


def mismatch_rows(db: Session, user: User) -> list[dict]:
    """In the Mojri tracker (ICT) but not DT done in UEP: for the PM, never sent."""
    stmt = scope.village_select().join(
        MojriTrackerStatus, MojriTrackerStatus.village_id == Village.id,
    ).where(MojriTrackerStatus.ict_status == IN_TRACKER, ~scope.universe(db), ~ready.active_item_exists())
    rows = db.execute(scope.in_scope(stmt, db, user).limit(MAX_ROWS)).all()
    return [{
        "work_item_id": r.work_item_id, "village_id": r.village_id,
        "village_code": r.village_code, "village_name": r.village_name,
        "site_code": r.site_code, "province": r.province,
    } for r in sorted(rows, key=lambda r: (r.site_code or "", r.village_code or ""))]
