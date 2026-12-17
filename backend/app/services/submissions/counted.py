"""UEP-62: villages counted as already sent to ICT at the cut-over.

The first CPM import marks every village it finds DT done with its import id.
Such a village is not Ready and Mojri follow-up never sees it, yet it has no
submission item and no sent date, so acceptance aging is untouched. Later
imports never count anything: a village that turns DT done through CPM later
lands in "DT done in CPM, no SSV in UEP". "Send to ICT after all" clears the
mark; erasing CPM data deletes the villages and with them the mark.
"""
from __future__ import annotations

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.models.reference import User
from app.models.workitem import Village, WorkItem
from app.services.submissions import ready, scope

MAX_ROWS = 2000


def cut_over(db: Session, import_id: int) -> int:
    db.flush()
    done = select(Village.id).join(WorkItem, Village.work_item_id == WorkItem.id).where(scope.universe(db))
    return db.execute(
        update(Village).where(Village.id.in_(done)).values(counted_as_sent_import_id=import_id)
        .execution_options(synchronize_session=False)
    ).rowcount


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
            "village_id": r.village_id, "village_code": r.village_code, "village_name": r.village_name,
            "site_code": r.site_code, "site_type": r.site_type, "province": r.province,
            "cra_region": r.cra_region, "dt_date": r.dt_date_gregorian, "counted": r.counted is not None,
        } for r in rows[:MAX_ROWS]],
    }
