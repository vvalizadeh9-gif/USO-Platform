"""How far a site has come, for the CPM changes (UEP-117).

Before on air nothing was tested or sent yet, so a CPM change is taken over at
once. From on air on it may undo work, and a PM answers it.
"""
from __future__ import annotations

from sqlalchemy import select, union
from sqlalchemy.orm import Session

from app.models.workitem import Assignment, DriveTest, WorkItem
from app.services import cpm_columns as C

ON_AIR = "on_air"
_FIRST = "design"
_KEYS = {
    "طراحی": _FIRST, "site_survey": "survey", "حفاری": "digging",
    "فونداسیون_و_کیورینگ": "foundation", "نصب_دکل": "tower",
}


def stage_key(value: object) -> str:
    """The stage of a CPM cell; one that is blank or not known is the first."""
    if C.is_onair_stage(value):
        return ON_AIR
    return _KEYS.get((C.normalize_stage(value) or "").lower(), _FIRST)


class LiveSites:
    """Tells which sites are on air or later, with one query in all."""

    def __init__(self, db: Session) -> None:
        self._with_test = set(db.scalars(union(select(DriveTest.work_item_id), select(Assignment.work_item_id))))

    def has(self, wi: WorkItem, says: object = None) -> bool:
        """``says``: the stage in the new file. Either one on air is enough,
        and so is a drive test, whatever stage CPM names."""
        return (C.is_onair_stage(wi.last_stage) or C.is_onair_stage(says)
                or bool(C.normalize_dt_status(wi.dt_status)) or wi.id in self._with_test)

    def stage_of(self, wi: WorkItem) -> str:
        return ON_AIR if self.has(wi) else stage_key(wi.last_stage)
