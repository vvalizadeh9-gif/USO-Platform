"""Insights › Month book (UEP-48). PM and Viewer read; only the PM writes.

Every route also needs the Roles performance feature, as Month did.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.access import Feature as F, require_access
from app.core.database import get_db
from app.models.reference import User
from app.services.month_book import pdf as book_pdf
from app.services.month_book import store

router = APIRouter(prefix="/month-book", tags=["month-book"])

READER = require_access(F.ROLES_PERFORMANCE)
EXPORTER = Depends(require_access(F.EXPORTS))


class NoteIn(BaseModel):
    note: str | None = Field(None, max_length=store.NOTE_MAX)


class ReopenIn(BaseModel):
    reason: str = Field(..., min_length=1, max_length=1000)


@router.get("/months")
def month_book_months(db: Session = Depends(get_db), user: User = Depends(READER)) -> dict:
    """Farvardin 1404 to the running month: frozen or open, and the flow of
    each measure in each month, for the strip."""
    return store.strip(db, user)


@router.get("/{month}.pdf", dependencies=[EXPORTER])
def month_book_pdf(month: str, db: Session = Depends(get_db), user: User = Depends(READER)) -> Response:
    """The selected month on one page."""
    shamsi = store.parse(month)
    body = book_pdf.build(store.view(db, user, shamsi))
    return Response(body, media_type="application/pdf", headers={
        "Content-Disposition": f'attachment; filename="uep-month-book-{shamsi.key}.pdf"',
    })


@router.get("/{month}")
def month_book_month(month: str, db: Session = Depends(get_db), user: User = Depends(READER)) -> dict:
    """One month: its frozen report (or a live one while open), the PM note,
    ``frozen_at`` and ``backfilled``."""
    return store.view(db, user, store.parse(month))


@router.put("/{month}/note")
def month_book_note(month: str, body: NoteIn, db: Session = Depends(get_db),
                    user: User = Depends(READER)) -> dict:
    """The PM note of a frozen month. PM only; audited."""
    shamsi = store.parse(month)
    store.set_note(db, user, shamsi, body.note)
    db.commit()
    return store.view(db, user, shamsi)


@router.post("/{month}/reopen")
def month_book_reopen(month: str, body: ReopenIn, db: Session = Depends(get_db),
                      user: User = Depends(READER)) -> dict:
    """Recompute a frozen month after a real data correction. PM only, with
    a reason; the old report is kept in the history; audited."""
    shamsi = store.parse(month)
    store.reopen(db, user, shamsi, body.reason)
    db.commit()
    return store.view(db, user, shamsi)
