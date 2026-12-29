"""The CPM values a PM or a coordinator corrected in UEP (UEP-110).

The CPM file is read again every month and would put the old value back. A
corrected value therefore has a row in ``cpm_kept_values``: the import leaves
the value alone and only notes what the file says now, which the page shows as
"CPM says X". Taking the CPM value back removes the row.
"""
from __future__ import annotations

from collections.abc import Iterable

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models.record_correction import ENTITY_VILLAGE, ENTITY_WORK_ITEM, CpmKeptValue

#: The columns of a work item that every CPM file writes -> the page's field.
IMPORTED_COLUMNS = {
    "project_name": "project", "equipment_type": "equipment", "power_status": "power", "last_stage": "stage",
    "referral_letter_number": "letter_no", "referral_date_shamsi": "letter_date",
    "launch_date_gregorian": "on_air", "launch_date_shamsi": "on_air",
}


class KeptValues:
    """The kept values of some rows, or of all of them, read once."""

    def __init__(self, rows: Iterable[CpmKeptValue]) -> None:
        self._rows = {(r.entity, r.entity_id, r.field): r for r in rows}
        self._owners = {key[:2] for key in self._rows}

    @classmethod
    def of(cls, db: Session, entity: str, ids: Iterable[int]) -> KeptValues:
        k = CpmKeptValue
        return cls(db.scalars(select(k).where(k.entity == entity, k.entity_id.in_(list(ids)))))

    @classmethod
    def every(cls, db: Session) -> KeptValues:
        return cls(db.scalars(select(CpmKeptValue)))

    def any_of(self, entity: str, entity_id: int | None) -> bool:
        """Whether UEP keeps anything on this row; most rows have nothing."""
        return (entity, entity_id) in self._owners

    def get(self, entity: str, entity_id: int, field: str) -> CpmKeptValue | None:
        return self._rows.get((entity, entity_id, field))

    def note(self, entity: str, entity_id: int | None, field: str, says: str | None) -> bool:
        """A CPM file says ``says``. True when UEP keeps its own value."""
        row = self._rows.get((entity, entity_id, field))
        if row is None:
            return False
        if row.cpm_value != (says or None):
            row.cpm_value = says or None
        return True

    def correct(self, db: Session, entity: str, entity_id: int, field: str, *, was: str, now: str,
                from_cpm: bool) -> None:
        """A person changed the value from ``was`` to ``now``."""
        key = (entity, entity_id, field)
        row = self._rows.get(key)
        if row is not None and (row.cpm_value or "") == now:
            db.delete(self._rows.pop(key))
        elif row is None and from_cpm:
            self._rows[key] = row = CpmKeptValue(entity=entity, entity_id=entity_id, field=field, cpm_value=was or None)
            db.add(row)


def forget_village(db: Session, village_id: int) -> None:
    """The village is deleted; its id may name another one some day."""
    k = CpmKeptValue
    db.execute(delete(k).where(k.entity == ENTITY_VILLAGE, k.entity_id == village_id))


def forget_technology(db: Session, work_item_id: int) -> None:
    """A PM accepted the CPM file's technology: UEP keeps none of its own."""
    k = CpmKeptValue
    db.execute(delete(k).where(k.entity == ENTITY_WORK_ITEM, k.entity_id == work_item_id, k.field == "technology"))
