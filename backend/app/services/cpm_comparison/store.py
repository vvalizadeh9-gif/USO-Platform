"""Writing the comparison of a file down: with its import, and later for the
files that were imported before UEP compared them.
"""
from __future__ import annotations

import io
import logging
from dataclasses import asdict

import pandas as pd
from sqlalchemy import insert, select, update
from sqlalchemy.orm import Session

from app.models.acceptance import CpmChangeRequest, CpmImportBatch
from app.models.cpm_comparison import SITE, VILLAGE, CpmChange, CpmComparison, CpmComparisonTotal
from app.models.reference import User
from app.models.stored_file import StoredFile
from app.services import cpm_workbook, evidence_store
from app.services.cpm_comparison import states
from app.services.cpm_comparison.compare import Change, Difference, compare
from app.services.cpm_comparison.sheet import CpmSheet, read_sheet

log = logging.getLogger(__name__)


# --------------------------------------------------------------------------
# The file before
# --------------------------------------------------------------------------
def _before(db: Session, batch: CpmImportBatch | None) -> tuple[str, str] | None:
    """(name, digest) of the file ``batch`` is compared with: the import before
    it, or after an erase the last file that was compared."""
    b, c = CpmImportBatch, CpmComparison
    earlier = select(b.filename, b.source_sha256).join(StoredFile, StoredFile.sha256 == b.source_sha256)
    if batch is not None:
        earlier = earlier.where(b.id < batch.id)
    erased = (select(c.filename, c.source_sha256).join(StoredFile, StoredFile.sha256 == c.source_sha256)
              .where(c.import_batch_id.is_(None)))
    row = db.execute(earlier.order_by(b.id.desc()).limit(1)).first() or (
        db.execute(erased.order_by(c.imported_at.desc(), c.id.desc()).limit(1)).first())
    return tuple(row) if row else None


def _sheet_of(db: Session, digest: str) -> CpmSheet:
    return read_sheet(cpm_workbook.read_sheet(io.BytesIO(evidence_store.read_digest(db, digest))))


def with_previous(db: Session, frame: pd.DataFrame, batch: CpmImportBatch | None = None) -> tuple[str | None, Difference]:
    """The name of the file before, and what ``frame`` changed against it.
    ``batch``: its import; without one it comes after every other."""
    before = _before(db, batch)
    old = _sheet_of(db, before[1]) if before else None
    return (before[0] if before else None), compare(old, read_sheet(frame))


# --------------------------------------------------------------------------
# Writing
# --------------------------------------------------------------------------
def _change_row(comparison_id: int, change: Change, state: str, request_id: int | None) -> dict:
    place = change.place
    return {
        "comparison_id": comparison_id, "entity": change.entity, "kind": change.kind,
        "site_code": place.site_code, "site_type": place.site_type, "type": place.type, "province": place.province,
        "village_code": place.village_code, "village_name": place.village_name,
        "field": change.field, "old": change.old, "new": change.new, "note": change.note,
        "state": state, "change_request_id": request_id,
    }


def save(db: Session, batch: CpmImportBatch, frame: pd.DataFrame) -> CpmComparison:
    """Compare an imported file with the one before it. Caller commits."""
    db.flush()
    previous, difference = with_previous(db, frame, batch)
    person = db.get(User, batch.imported_by) if batch.imported_by else None
    row = CpmComparison(
        import_batch_id=batch.id, filename=batch.filename, source_sha256=batch.source_sha256,
        imported_at=batch.created_at, imported_by=person.full_name if person else None, previous_filename=previous,
    )
    db.add(row)
    db.flush()
    if difference.totals:
        db.execute(insert(CpmComparisonTotal), [
            {"comparison_id": row.id, "entity": entity, "type": type_, "province": province, **asdict(total)}
            for (entity, type_, province), total in difference.totals.items()
        ])
    if difference.changes:
        state = states.States(db, batch)
        db.execute(insert(CpmChange), [_change_row(row.id, c, *state.of(c)) for c in difference.changes])
    return row


def answered(db: Session, request: CpmChangeRequest, decision: str) -> None:
    """The PM decided a change request: its lines say so from now on."""
    for entity in (SITE, VILLAGE):
        db.execute(
            update(CpmChange)
            .where(CpmChange.change_request_id == request.id, CpmChange.entity == entity,
                   CpmChange.state == states.WAITING)
            .values(state=states.state_after(decision, entity, request.change_type))
        )


def detach(db: Session) -> None:
    """The CPM data is about to be erased, and its history stays."""
    db.execute(update(CpmChange).where(CpmChange.state == states.WAITING).values(state=states.UNANSWERED))
    db.execute(update(CpmChange).where(CpmChange.change_request_id.is_not(None)).values(change_request_id=None))
    db.execute(update(CpmComparison).values(import_batch_id=None))


# --------------------------------------------------------------------------
# The files imported before UEP compared them
# --------------------------------------------------------------------------
def not_compared(db: Session) -> list[int]:
    """The imports whose kept workbook was never compared, oldest first."""
    b = CpmImportBatch
    return list(db.scalars(
        select(b.id).join(StoredFile, StoredFile.sha256 == b.source_sha256)
        .outerjoin(CpmComparison, CpmComparison.import_batch_id == b.id)
        .where(CpmComparison.id.is_(None)).order_by(b.id)
    ))


def compare_kept(db: Session, batch_id: int) -> CpmComparison | None:
    """Compare one kept workbook, unless that was done meanwhile. Caller commits."""
    batch = db.get(CpmImportBatch, batch_id)
    if batch is None or db.scalar(select(CpmComparison.id).where(CpmComparison.import_batch_id == batch_id)):
        return None
    return save(db, batch, cpm_workbook.read_sheet(io.BytesIO(evidence_store.read_digest(db, batch.source_sha256))))
