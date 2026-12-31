"""How fresh the figures are: the moment the last CPM workbook came in."""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.acceptance import CpmImportBatch


def cpm_imported_at(db: Session) -> datetime | None:
    """When the last CPM workbook was imported, or None before the first."""
    return db.execute(select(func.max(CpmImportBatch.created_at))).scalar()
