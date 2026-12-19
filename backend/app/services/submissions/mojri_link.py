"""What a Mojri import does to Submissions (UEP-21 §5.7).

Runs after the tracker statuses are written, inside the same transaction:

* every **sent** item whose village now reads in Mojri gets
  ``mojri_confirmed_at`` (this is what closes a follow-up -- there is no
  manual resolve);
* UEP-63: every DT-done village in Mojri with **no active item** is counted
  as sent (``counted.recompute``: a flag with the run id, no item, no sent
  date); marks the file no longer lists are cleared. A village in Mojri that
  is not DT done is never sent: it shows in the mismatch list.

The preview reports both counts before anything is written. Never touches
acceptance.
"""
from __future__ import annotations

from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.submission import SubmissionItem
from app.services.submissions import counted, follow_up


def _active_items(db: Session, village_ids: set[int]) -> dict[int, SubmissionItem]:
    if not village_ids:
        return {}
    rows = db.execute(
        select(SubmissionItem).where(
            SubmissionItem.village_id.in_(village_ids), SubmissionItem.superseded_at.is_(None)
        )
    ).scalars()
    return {item.village_id: item for item in rows}


def _late_ids(db: Session) -> set[int]:
    c = follow_up.clock(db)
    return set(
        db.execute(follow_up.item_select(SubmissionItem.id).where(follow_up.late_condition(c))).scalars()
    )


def effects(db: Session, in_mojri_ids: set[int]) -> dict:
    """The preview's two lines, for villages the file reads as in Mojri."""
    active = _active_items(db, in_mojri_ids)
    late = _late_ids(db)
    to_count, mismatch = counted.split(db, in_mojri_ids - set(active))
    return {
        "follow_ups_closed": sum(1 for item in active.values() if item.id in late),
        "outside_uep": len(to_count), "mismatch": len(mismatch),
    }


def apply(db: Session, in_mojri_ids: set[int], file_date: date, run_id: int) -> dict:
    active = _active_items(db, in_mojri_ids)
    confirmed = 0
    for item in active.values():
        if item.sent_at is not None and item.mojri_confirmed_at is None:
            item.mojri_confirmed_at = file_date
            confirmed += 1
    to_count, mismatch = counted.split(db, in_mojri_ids - set(active))
    marks = counted.recompute(db, run_id, to_count)
    db.flush()
    return {"confirmed": confirmed, "outside_uep": len(to_count), "mismatch": len(mismatch), **marks}
