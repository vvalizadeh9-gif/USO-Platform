"""Apply an accepted CPM change request.

Because validation is strict (changes are blocked at import time), the actual
mutation happens here, when a PM accepts, or at once for a site before on air
(``cpm_auto``). Four change types are handled:

* requested_tech — set the work item's requested_technology to new_value.
* site_type      — give the work item its new type, with all it holds; without
                   a work item, create one (a second type) from payload.
* village_qty    — add/remove villages on the work item from payload.
* site_removed   — the site leaves UEP.

What leaves UEP is only marked (``deleted_at``): its letters, results and drive
tests stay, and are there again when it comes back.
"""
from __future__ import annotations

import json
from datetime import date, datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import audit_actions
from app.models.acceptance import CpmChangeRequest
from app.models.workitem import Village, WorkItem
from app.services import acceptance_workflow, cpm_kept
from app.services.audit import record_audit
from app.services.cpm_columns import is_pure_target, is_unnumbered
from app.services.drive_test_analytics import is_dt_done
from app.services.explorer_village_history import removed_code
from app.services.dt_workflow import reopen_for_new_villages
from app.services.mojri_tracker import match_key
from app.services.submissions import sightings
from app.services.tech_parser import parse_technologies

SITE_REMOVED = "site_removed"


def apply_change_request(
    db: Session, cr: CpmChangeRequest, user_id: int | None = None, retest: bool | None = None,
) -> None:
    """Apply the change described by ``cr``. Caller sets status/commits.

    ``retest``: whether a drive-tested site goes back to drive test; None lets
    UEP say so, for a technology or a village that was not tested."""
    if cr.change_type == "requested_tech":
        _apply_requested_tech(db, cr, user_id, retest)
    elif cr.change_type == "site_type":
        _apply_site_type(db, cr)
    elif cr.change_type == "village_qty":
        _apply_village_qty(db, cr, user_id, retest)
    elif cr.change_type == SITE_REMOVED:
        _apply_site_removed(db, cr)
    else:
        # Legacy simple field change.
        if cr.work_item_id is not None:
            wi = db.get(WorkItem, cr.work_item_id)
            if wi is not None and hasattr(wi, cr.field_name):
                setattr(wi, cr.field_name, cr.new_value)


def _apply_requested_tech(db: Session, cr: CpmChangeRequest, user_id: int | None, retest: bool | None) -> None:
    if cr.work_item_id is None:
        return
    wi = db.get(WorkItem, cr.work_item_id)
    if wi is None:
        return
    is_wider = bool(set(parse_technologies(cr.new_value)) - set(parse_technologies(wi.requested_technology)))
    wi.requested_technology = cr.new_value
    cpm_kept.forget_technology(db, wi.id)
    db.flush()
    acceptance_workflow.recompute_authority_statuses(db, wi.villages)
    if is_wider and retest is not False and is_dt_done(wi):
        _reopen_drive_test(db, wi, cr, user_id, "New technology on a drive-tested site: back to drive test (UEP-117)")


def _apply_site_removed(db: Session, cr: CpmChangeRequest) -> None:
    wi = db.get(WorkItem, cr.work_item_id) if cr.work_item_id is not None else None
    if wi is not None:
        wi.deleted_at = datetime.now(timezone.utc)


def restore_site(db: Session, cr: CpmChangeRequest) -> bool:
    """Bring back the site ``cr`` removed; False when it is in UEP already."""
    wi = db.get(WorkItem, cr.work_item_id) if cr.work_item_id is not None else None
    if wi is None or wi.deleted_at is None:
        return False
    wi.deleted_at = None
    return True


def change_type_of(db: Session, wi: WorkItem, site_type: str) -> None:
    """The site is of another type now, with all it holds. A removed work item
    may still hold that type; the site has one of each."""
    held = db.scalar(select(WorkItem).where(WorkItem.site_id == wi.site_id, WorkItem.site_type == site_type))
    if held is not None:
        if held.deleted_at is None:
            return
        held.site_type = f"{site_type[:36]} #{held.id}"
        db.flush()
    wi.site_type = site_type


def _apply_site_type(db: Session, cr: CpmChangeRequest) -> None:
    if not cr.payload_json:
        return
    data = json.loads(cr.payload_json)
    site_id = data["site_id"]
    site_type = data["site_type"]
    if cr.work_item_id is not None:
        change_type_of(db, db.get(WorkItem, cr.work_item_id), site_type)
        return
    fields = data.get("fields", {})
    launched = fields.get("launch_date_gregorian")
    if isinstance(launched, str):
        fields["launch_date_gregorian"] = date.fromisoformat(launched)
    # Guard against double-apply.
    existing = (
        db.query(WorkItem)
        .filter(WorkItem.site_id == site_id, WorkItem.site_type == site_type)
        .one_or_none()
    )
    if existing is not None:
        existing.deleted_at = None
        return
    wi = WorkItem(site_id=site_id, site_type=site_type, **fields)
    db.add(wi)
    db.flush()
    for v in data.get("villages", []):
        db.add(_new_village(wi.id, v))


def _new_village(work_item_id: int, v: dict) -> Village:
    """``target_classification`` is carried from the import payload; without
    it the village stays invisible to the Acceptance KPIs, which count only
    هدف."""
    fields = ("village_code", "village_name", "target_classification", "county", "district", "rural_district",
              "households", "population", "latitude", "longitude")
    return Village(work_item_id=work_item_id, **{name: v.get(name) for name in fields})


def bring_back_village(db: Session, work_item_id: int, v: dict) -> Village | None:
    """The village this site had before, with its letters and results."""
    code = v["village_code"]
    if code is None:
        return None
    village = db.scalar(select(Village).where(
        Village.work_item_id == work_item_id, Village.village_code == code, Village.deleted_at.is_not(None),
    ).order_by(Village.id.desc()).limit(1))
    if village is not None:
        village.deleted_at, village.target_classification = None, v.get("target_classification")
    return village


def remove_villages(db: Session, wi: WorkItem, codes: set[str | None]) -> None:
    now = datetime.now(timezone.utc)
    for village in wi.villages:
        if village.village_code in codes:
            village.deleted_at = now
    db.flush()
    db.expire(wi, ["villages"])
    _retire_if_unnumbered(db, wi)


def _apply_village_qty(db: Session, cr: CpmChangeRequest, user_id: int | None, retest: bool | None) -> None:
    if cr.work_item_id is None or not cr.payload_json:
        return
    wi = db.get(WorkItem, cr.work_item_id)
    if wi is None:
        return
    payload = json.loads(cr.payload_json)

    brand_new = bool(untested_villages(db, wi, cr))
    for v in payload.get("added", []):
        exists = any(x.village_code == v["village_code"] for x in wi.villages)
        if exists:
            continue
        if bring_back_village(db, wi.id, v) is None:
            db.add(_new_village(wi.id, v))
    db.flush()
    db.expire(wi, ["villages"])

    remove_villages(db, wi, {removed_code(entry) for entry in payload.get("removed", [])})
    wanted = brand_new if retest is None else retest and bool(payload.get("added"))
    if wanted and is_dt_done(wi):
        _reopen_drive_test(db, wi, cr, user_id, "New هدف village on a drive-tested site: back to drive test (UEP-21)")


def _retire_if_unnumbered(db: Session, wi: WorkItem) -> None:
    """A "No Site ID" site is only its village: once CPM lists that village
    under a real site ID, nothing is left of it."""
    if not is_unnumbered(wi.site.site_code if wi.site else None):
        return
    db.expire(wi, ["villages"])
    if not wi.villages:
        wi.deleted_at = datetime.now(timezone.utc)


def untested_villages(db: Session, wi: WorkItem, cr: CpmChangeRequest) -> list[dict]:
    """The villages ``cr`` adds that no drive test of this site covered."""
    added = json.loads(cr.payload_json or "{}").get("added", [])
    if not added:
        return []
    known = set(db.scalars(select(Village.village_code).where(Village.work_item_id == wi.id)))
    return [v for v in added if v["village_code"] not in known and _is_brand_new_target(db, wi, v)]


def _is_brand_new_target(db: Session, wi: WorkItem, v: dict) -> bool:
    """A pure هدف village whose key no CPM file ever listed as non-هدف
    (UEP-21 §5.6). A village that was اقماری before is not new: the drive
    test covered it, and Submissions lists it as "Became هدف"."""
    if not is_pure_target(v.get("target_classification")):
        return False
    key = match_key(wi.site.site_code if wi.site else None, wi.site_type, v.get("village_code"))
    return not sightings.was_sighted(db, key)


def _reopen_drive_test(db: Session, wi: WorkItem, cr: CpmChangeRequest, user_id: int | None, reason: str) -> None:
    before = reopen_for_new_villages(db, wi)
    record_audit(
        db, user_id=user_id, action=audit_actions.UPDATED, module="DriveTest",
        entity_type="WorkItem", entity_id=wi.id, old_value=before,
        new_value={"dt_status": None, "cpm_change_request_id": cr.id},
        reason=reason,
    )
