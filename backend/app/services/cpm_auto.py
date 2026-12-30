"""The CPM changes UEP takes over by itself: those of a site before on air
(UEP-117). Each keeps its change request, decided by nobody, so the history of
a site names them like the others.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.acceptance import CpmChangeRequest, CpmImportBatch
from app.models.cpm_comparison import REMOVED, SITE
from app.models.workitem import Site, WorkItem
from app.services import cpm_columns as C
from app.services.cpm_apply import SITE_REMOVED, apply_change_request
from app.services.cpm_comparison import store
from app.services.cpm_comparison.compare import Difference
from app.services.cpm_stage import LiveSites

ACCEPTED, PENDING, ARCHIVED = "Accepted", "Pending", "Archived"


def take_over(db: Session, request: CpmChangeRequest) -> None:
    """UEP answers this request itself."""
    apply_change_request(db, request)
    request.status, request.decided_by, request.decided_at = ACCEPTED, None, datetime.now(timezone.utc)
    db.flush()


def _is_live(db: Session, request: CpmChangeRequest, live: LiveSites) -> bool:
    if request.work_item_id is not None:
        wi = db.get(WorkItem, request.work_item_id)
        return wi is not None and live.has(wi)
    fields = json.loads(request.payload_json or "{}").get("fields", {})
    return C.is_onair_stage(fields.get("last_stage"))


def settle_waiting(db: Session) -> int:
    """Take over what still waits for an answer on a site before on air: asked
    by a release that asked at every stage. Caller commits."""
    waiting = db.scalars(select(CpmChangeRequest).where(CpmChangeRequest.status == PENDING).order_by(CpmChangeRequest.id)).all()
    if not waiting:
        return 0
    live = LiveSites(db)
    early = [r for r in waiting if not _is_live(db, r, live)]
    for request in early:
        take_over(db, request)
        store.answered(db, request)
    return len(early)


def remove_missing_sites(db: Session, batch: CpmImportBatch, difference: Difference) -> None:
    """The sites the file before had and this one has not. Before on air they
    leave UEP, and come back when a PM or a later file says so; a PM answers
    for the others. Caller commits."""
    gone = {(c.place.site_code, c.place.site_type) for c in difference.changes
            if c.entity == SITE and c.kind == REMOVED and not C.is_unnumbered(c.place.site_code)}
    if not gone:
        return
    asked = set(db.scalars(select(CpmChangeRequest.work_item_id).where(
        CpmChangeRequest.change_type == SITE_REMOVED, CpmChangeRequest.status == PENDING)))
    live = LiveSites(db)
    held = db.execute(select(WorkItem, Site.site_code).join(Site, WorkItem.site_id == Site.id)
                      .where(WorkItem.deleted_at.is_(None))).all()
    for wi, code in held:
        if (code, wi.site_type) not in gone or wi.id in asked:
            continue
        request = CpmChangeRequest(
            import_batch_id=batch.id, work_item_id=wi.id, site_code=code, change_type=SITE_REMOVED, status=PENDING,
            field_name="site", old_value=wi.site_type, detail=f"Site {code} is not in the CPM file any more",
        )
        db.add(request)
        if not live.has(wi):
            take_over(db, request)
    db.flush()
