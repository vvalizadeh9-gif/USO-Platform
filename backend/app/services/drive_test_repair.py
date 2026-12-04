"""UEP-34's one-time repair of drive tests approved in the app before it.

Only sites DT Done on an approved in-app drive test: give each to the
contractor who did it, and create its missing ICT and CRA cases. A case stores
no contractor (``acceptance_cases.scope.case_contractor`` reads it), so the
open Waiting cases and Contractor-category rejections move with the site; no
case row, approved case, team basket or history is edited. CPM-only DT Done
sites are not candidates.

Run by the Alembic revision of the same release, which can also undo it from
the old values kept in the audit log. Callers commit.
"""
from __future__ import annotations

from sqlalchemy import delete, or_, select
from sqlalchemy.orm import Session, selectinload

from app.core import audit_actions
from app.models.acceptance import AuditLog
from app.models.acceptance_case import (
    BASKET_CONTRACTOR,
    STATE_REJECTED,
    STATE_WAITING,
    AcceptanceCase,
    AcceptanceCaseEvent,
)
from app.models.workitem import DriveTest, Village, WorkItem
from app.services import cpm_columns as C
from app.services.acceptance_cases import scope, sync
from app.services.audit import record_audit
from app.services.drive_test_completion import AUDIT_MODULE, submitting_assignment

SITE_REASON = "UEP-34 repair: drive-test contractor"
RUN_REASON = "UEP-34 repair: run"
_CHUNK = 500


def _chunks(items: list):
    for start in range(0, len(items), _CHUNK):
        yield items[start:start + _CHUNK]


def _candidates(db: Session) -> list[tuple[WorkItem, DriveTest]]:
    rows = db.execute(
        select(WorkItem, DriveTest)
        .join(DriveTest, DriveTest.work_item_id == WorkItem.id)
        .where(
            WorkItem.deleted_at.is_(None),
            WorkItem.dt_status == C.DT_STATUS_DONE,
            DriveTest.status == "Approved",
            DriveTest.is_active.is_(True),
            DriveTest.source == "app",
        )
        .options(selectinload(WorkItem.assignments))
        .order_by(WorkItem.id, DriveTest.id)
    ).all()
    # One per site: the latest approved drive test.
    return list({wi.id: (wi, dt) for wi, dt in rows}.values())


def _basket_contractors(db: Session, work_item_ids: list[int]) -> dict[int, int | None]:
    """Each site's basket contractor under the rule now in force."""
    out: dict[int, int | None] = {}
    for ids in _chunks(work_item_ids):
        out.update(db.execute(
            select(WorkItem.id, scope.case_contractor()).where(WorkItem.id.in_(ids))
        ).tuples().all())
    return out


def _contractor_cases(db: Session, work_item_ids: list[int]) -> list[tuple[int, int]]:
    """(case id, site) of every open case a contractor's basket holds."""
    out: list[tuple[int, int]] = []
    for ids in _chunks(work_item_ids):
        out.extend(db.execute(
            select(AcceptanceCase.id, Village.work_item_id)
            .join(Village, AcceptanceCase.village_id == Village.id)
            .where(
                Village.work_item_id.in_(ids),
                or_(
                    AcceptanceCase.state == STATE_WAITING,
                    (AcceptanceCase.state == STATE_REJECTED)
                    & (AcceptanceCase.basket_role == BASKET_CONTRACTOR),
                ),
            )
        ).tuples().all())
    return out


def _case_ids(db: Session, work_item_ids: list[int]) -> set[int]:
    out: set[int] = set()
    for ids in _chunks(work_item_ids):
        out.update(db.execute(
            select(AcceptanceCase.id)
            .join(Village, AcceptanceCase.village_id == Village.id)
            .where(Village.work_item_id.in_(ids))
        ).scalars())
    return out


def _fix_contractor(db: Session, wi: WorkItem, dt: DriveTest) -> bool:
    assignment = submitting_assignment(wi, dt)
    if assignment is None or assignment.contractor_id == wi.dt_sc_contractor_id:
        return False
    record_audit(
        db, user_id=None, action=audit_actions.UPDATED, module=AUDIT_MODULE,
        entity_type="WorkItem", entity_id=wi.id, reason=SITE_REASON,
        old_value={"dt_sc_contractor_id": wi.dt_sc_contractor_id},
        new_value={"dt_sc_contractor_id": assignment.contractor_id, "drive_test_id": dt.id},
    )
    wi.dt_sc_contractor_id = assignment.contractor_id
    return True


def repair(db: Session) -> dict[str, int]:
    """Apply the repair and return its counts. Running it again changes
    nothing. ``moved`` is measured against the basket rule before this
    release, so it reports the same cases each time."""
    candidates = _candidates(db)
    ids = [wi.id for wi, _dt in candidates]
    # Before this release a basket was the site contractor, else CPM's DT one.
    before = {wi.id: wi.site_contractor_id or wi.dt_sc_contractor_id for wi, _dt in candidates}
    open_before = _contractor_cases(db, ids)
    had = _case_ids(db, ids)

    fixed = sum(_fix_contractor(db, wi, dt) for wi, dt in candidates)
    db.flush()
    sync.ensure_cases(db, work_item_ids=ids)
    created = sorted(_case_ids(db, ids) - had)

    after = _basket_contractors(db, ids)
    on_air = {v.work_item_id for v in sync.universe_villages(db, ids)} if ids else set()
    counts = {
        "sites": len(ids),
        "fixed": fixed,
        "created": len(created),
        "moved": sum(1 for _case, wid in open_before if after.get(wid) != before[wid]),
        "no_contractor": sum(1 for wid in ids if after.get(wid) is None),
        "no_eligible_village": sum(1 for wid in ids if wid not in on_air),
    }
    if fixed or created:
        record_audit(
            db, user_id=None, action=audit_actions.UPDATED, module=AUDIT_MODULE,
            entity_type="Repair", entity_id=None, reason=RUN_REASON,
            new_value={**counts, "created_case_ids": created},
        )
    db.flush()
    return counts


def _untouched(db: Session, case_ids: list[int]) -> list[int]:
    """The cases nothing has happened to since they were created."""
    touched: set[int] = set()
    for ids in _chunks(case_ids):
        for case_id, kind, meta in db.execute(
            select(AcceptanceCaseEvent.case_id, AcceptanceCaseEvent.kind, AcceptanceCaseEvent.meta)
            .where(AcceptanceCaseEvent.case_id.in_(ids))
        ):
            if kind != "created" and not (meta or {}).get("backfill"):
                touched.add(case_id)
    return [i for i in case_ids if i not in touched]


def undo(db: Session) -> dict[str, int]:
    """Put back the old contractors and remove the cases the repair created,
    keeping any case someone has worked on since."""
    entries = db.execute(
        select(AuditLog).where(AuditLog.module == AUDIT_MODULE,
                               AuditLog.reason.in_([SITE_REASON, RUN_REASON]))
        .order_by(AuditLog.id.desc())
    ).scalars().all()
    restored, created = 0, []
    for entry in entries:
        if entry.reason == RUN_REASON:
            created += entry.new_value.get("created_case_ids", [])
            continue
        wi = db.get(WorkItem, entry.entity_id)
        if wi is not None and wi.dt_sc_contractor_id == entry.new_value["dt_sc_contractor_id"]:
            wi.dt_sc_contractor_id = entry.old_value["dt_sc_contractor_id"]
            restored += 1
    doomed = _untouched(db, sorted(set(created)))
    for ids in _chunks(doomed):
        db.execute(delete(AcceptanceCaseEvent).where(AcceptanceCaseEvent.case_id.in_(ids)))
        db.execute(delete(AcceptanceCase).where(AcceptanceCase.id.in_(ids)))
    db.flush()
    return {"restored": restored, "removed": len(doomed)}
