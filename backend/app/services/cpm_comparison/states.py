"""What became of each difference in UEP.

The import takes most of a file over at once. Some differences wait for the PM's
answer (``cpm_change_requests``), some meet a value UEP keeps, and a satellite
village is not used in UEP at all.
"""
from __future__ import annotations

import json
from collections.abc import Iterable, Iterator

from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.models.acceptance import Acceptance, CpmChangeRequest, CpmImportBatch
from app.models.cpm_comparison import REMOVED, SITE, TYPE, VALUE, VILLAGE
from app.models.record_correction import ENTITY_WORK_ITEM
from app.models.workitem import Site, Village, WorkItem
from app.services.acceptance_workflow import SOURCE_APP
from app.services.cpm_columns import is_pure_target
from app.services.cpm_comparison.compare import Change
from app.services.cpm_kept import KeptValues
from app.services.explorer_village_history import removed_code

TAKEN = "taken"
WAITING = "waiting"
REFUSED = "refused"
KEPT = "kept"
#: Gone from the CPM, and still in UEP: UEP had no reason to remove it, or a PM
#: brought it back.
STAYS = "stays"
OUTSIDE = "outside"
#: The site was accepted without its villages (before UEP-117); the import
#: brings them with the next file.
LATER = "later"
#: The CPM data was erased before anyone answered.
UNANSWERED = "unanswered"
#: A newer file asked again before anyone answered.
ASKED_AGAIN = "asked_again"

SITE_TYPE, TECHNOLOGY, VILLAGES, SITE_REMOVED = "site_type", "requested_tech", "village_qty", "site_removed"

#: A site's value -> what a correction in UEP calls it.
_KEPT_AS = {
    "stage": ("stage",), "on_air": ("on_air",), "technology": ("technology",), "power": ("power",),
    "site_contractor": ("site_contractor",), "project": ("project",), "equipment": ("equipment",),
    "referral": ("letter_no", "letter_date"),
}
#: Read for a new site or village only; one UEP already has keeps its own.
_FIRST_FILE_ONLY = ("province", "households", "population")
#: A blank cell of these leaves what UEP has.
_BLANK_KEEPS = ("site_contractor", "ict", "cra", "ict_letter", "cra_letter")


def is_asked_again(request: CpmChangeRequest) -> bool:
    """Withdrawn by the import, not closed by a person."""
    return request.status == "Archived" and request.decided_by is None


def state_after(request: CpmChangeRequest, entity: str) -> str:
    """The state of a difference whose change request stands like this."""
    if request.status == "Pending":
        return WAITING
    if request.status != "Accepted":
        return ASKED_AGAIN if is_asked_again(request) else REFUSED
    has_villages = request.work_item_id is not None or "villages" in json.loads(request.payload_json or "{}")
    return LATER if entity == VILLAGE and request.change_type == SITE_TYPE and not has_villages else TAKEN


class _Requests:
    """The change requests this file raised, or found still open."""

    def __init__(self, db: Session, batch: CpmImportBatch) -> None:
        types = dict(db.execute(select(WorkItem.id, WorkItem.site_type)).all())
        r = CpmChangeRequest
        rows = db.scalars(select(r).where(or_(
            r.import_batch_id == batch.id, and_(r.status == "Pending", r.import_batch_id < batch.id),
        )).order_by(r.id))
        self._by_place = {key: row for row in rows for key in self._places(row, types)}

    @staticmethod
    def _places(row: CpmChangeRequest, types: dict[int, str]) -> Iterator[tuple]:
        if row.change_type == SITE_TYPE:
            yield SITE_TYPE, row.site_code, row.new_value
            return
        site = (row.site_code, types.get(row.work_item_id))
        if row.change_type in (TECHNOLOGY, SITE_REMOVED):
            yield row.change_type, *site
        elif row.change_type == VILLAGES:
            payload = json.loads(row.payload_json or "{}")
            for entry in (*payload.get("added", []), *payload.get("removed", [])):
                yield VILLAGES, *site, removed_code(entry)

    def about(self, change: Change) -> CpmChangeRequest | None:
        places = [p for p in (change.place, change.was) if p is not None]
        if change.kind == REMOVED and (gone := self._first((SITE_REMOVED, p.site_code, p.site_type) for p in places)):
            return gone
        if change.entity == SITE:
            if change.kind == VALUE and change.field != "technology":
                return None
            kind = TECHNOLOGY if change.kind == VALUE else SITE_TYPE
            return self._first((kind, p.site_code, p.site_type) for p in places)
        if change.kind == VALUE:
            return None
        return self._first((VILLAGES, p.site_code, p.site_type, p.village_code) for p in places) or (
            self._first((SITE_TYPE, p.site_code, p.site_type) for p in places if p.is_target))

    def _first(self, keys: Iterable[tuple]) -> CpmChangeRequest | None:
        return next((self._by_place[key] for key in keys if key in self._by_place), None)


class _InUep:
    """The sites and villages UEP holds, and the values it keeps on them."""

    def __init__(self, db: Session) -> None:
        self._work_items: dict[tuple, int] = {}
        for wi, code, site_type in db.execute(
            select(WorkItem.id, Site.site_code, WorkItem.site_type)
            .join(Site, WorkItem.site_id == Site.id).where(WorkItem.deleted_at.is_(None))
        ):
            self._work_items[(code, site_type)] = wi
        by_id = {wi: key for key, wi in self._work_items.items()}
        self._villages = {
            (*by_id[wi], code): village for village, wi, code
            in db.execute(select(Village.id, Village.work_item_id, Village.village_code)
                          .where(Village.deleted_at.is_(None))) if wi in by_id
        }
        a = Acceptance
        self._decided = {
            (village, authority)
            for village, *sources in db.execute(
                select(a.village_id, a.ict_source, a.cra_source)
                .where(or_(a.ict_source == SOURCE_APP, a.cra_source == SOURCE_APP)))
            for authority, source in zip(("ict", "cra"), sources, strict=True) if source == SOURCE_APP
        }
        self._kept = KeptValues.every(db)

    def has(self, change: Change) -> bool:
        key = (change.place.site_code, change.place.site_type)
        return key in self._work_items if change.entity == SITE else (*key, change.place.village_code) in self._villages

    def keeps(self, change: Change) -> bool:
        """Whether UEP still shows its own value after this file."""
        if not self.has(change):
            return False
        if change.field in _FIRST_FILE_ONLY or (change.new is None and change.field in _BLANK_KEEPS):
            return True
        key = (change.place.site_code, change.place.site_type)
        if change.entity == VILLAGE:
            village = self._villages[(*key, change.place.village_code)]
            return (village, change.field) in self._decided
        return any(self._kept.get(ENTITY_WORK_ITEM, self._work_items[key], name) for name in _KEPT_AS.get(change.field, ()))


def _is_outside(change: Change) -> bool:
    if change.entity == SITE:
        return False
    return not any(is_pure_target(t) for t in ((change.old, change.new) if change.kind == TYPE else (change.place.type,)))


class States:
    """Answers for the changes of one file, with a handful of queries in all."""

    def __init__(self, db: Session, batch: CpmImportBatch) -> None:
        self._requests, self._uep = _Requests(db, batch), _InUep(db)

    def of(self, change: Change) -> tuple[str, int | None]:
        """The state, and the change request that decides it."""
        request = self._requests.about(change)
        if request is not None:
            return state_after(request, change.entity), request.id
        if _is_outside(change):
            return OUTSIDE, None
        if change.kind == REMOVED:
            return (STAYS if self._uep.has(change) else TAKEN), None
        return (KEPT if change.kind == VALUE and self._uep.keeps(change) else TAKEN), None

    def row(self, comparison_id: int, change: Change) -> dict:
        """The columns of ``cpm_changes``."""
        place = change.place
        state, request_id = self.of(change)
        return {
            "comparison_id": comparison_id, "entity": change.entity, "kind": change.kind,
            "site_code": place.site_code, "site_type": place.site_type, "type": place.type, "province": place.province,
            "village_code": place.village_code, "village_name": place.village_name,
            "field": change.field, "old": change.old, "new": change.new, "note": change.note,
            "state": state, "change_request_id": request_id,
        }
