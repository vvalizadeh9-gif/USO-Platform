"""Correct record (UEP-110): a PM or a coordinator puts right what a site's
record says, whoever or whatever file wrote it.

``services/record_corrections`` holds the rules. Here a request is only turned
into its edits, and a ``CorrectionError`` into an answer the panel can show.
"""
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from sqlalchemy.orm import Session

from app.core.access import LEVEL_EDIT, Feature as F, require_access
from app.core.database import get_db
from app.models.reference import User
from app.models.workitem import Village
from app.schemas import record_corrections as S
from app.services.record_corrections import drive_test, read, save, scope, uploads
from app.services.record_corrections.answers import AnswerValues, FileEdits
from app.services.record_corrections.errors import CorrectionError
from app.services.record_corrections.fields import SITE_BY_KEY, VILLAGE_BY_KEY, from_wire
from app.services.record_corrections.reports import ReportEdit
from app.services.record_corrections.save import SiteEdits

router = APIRouter(prefix="/explorer/corrections", tags=["explorer"])

#: A PM or a coordinator. Which sites is ``record_corrections.scope``.
CORRECTOR = require_access(F.DT_REVIEW, LEVEL_EDIT)


@contextmanager
def _answered(db: Session) -> Iterator[None]:
    """All of it or nothing: a refused correction leaves no trace."""
    try:
        yield
    except CorrectionError as exc:
        db.rollback()
        raise HTTPException(exc.status, {"message": str(exc), "code": "correction"}) from None


# --------------------------------------------------------------------------
# From the wire
# --------------------------------------------------------------------------
def _known(key: str, known) -> str:
    if key not in known:
        raise CorrectionError("This value cannot be corrected.")
    return key


def _text(value: str | list[str]) -> str:
    if isinstance(value, list):
        raise CorrectionError("This value cannot be read.")
    return value.strip()


def _put(edit: SiteEdits, change: S.ChangeIn) -> None:
    match change:
        case S.PlainChangeIn(part="dt"):
            edit.drive_test[_known(change.key, drive_test.LABELS)] = _text(change.value)
        case S.PlainChangeIn():
            edit.site[_known(change.key, SITE_BY_KEY)] = from_wire(change.key, change.value)
        case S.VillageChangeIn():
            edit.villages[change.village][_known(change.key, VILLAGE_BY_KEY)] = from_wire(change.key, change.value)
        case S.ReportChangeIn():
            edit.reports[change.village] = ReportEdit(change.value.add, change.value.remove)
        case S.AnswerChangeIn():
            told = change.value
            edit.answers[change.part.upper(), change.village] = (
                AnswerValues(told.techs, told.no, told.date.strip(), told.category, told.owner, told.comment.strip()),
                FileEdits(tuple(told.files.remove), tuple(told.files.add)))


def _edits(changes: list[S.ChangeIn]) -> dict[int, SiteEdits]:
    out: dict[int, SiteEdits] = {}
    for change in changes:
        _put(out.setdefault(change.site, SiteEdits()), change)
    return out


# --------------------------------------------------------------------------
# The routes
# --------------------------------------------------------------------------
@router.get("")
def get_correction(
    ids: str = Query(pattern=r"^\d{1,9}(,\d{1,9})*$", description="Work item ids, with commas"),
    db: Session = Depends(get_db),
    user: User = Depends(CORRECTOR),
) -> dict:
    """What the panel shows of these sites, with the lists of its fields."""
    with _answered(db):
        return read.panel(db, user, [int(i) for i in ids.split(",")])


@router.post("", response_model=S.CorrectionSavedOut)
def save_correction(
    body: S.CorrectionIn,
    db: Session = Depends(get_db),
    user: User = Depends(CORRECTOR),
) -> dict:
    """Save every change, or none of them. It counts at once."""
    with _answered(db):
        changed = save.save(db, user, _edits(body.changes), body.reason)
    db.commit()
    return {"sites": changed}


@router.post("/files", response_model=S.HeldFileOut)
def upload_correction_file(
    file: UploadFile = File(...),
    kind: Literal["letter", "report"] = Form(...),
    village: int | None = Form(None),
    db: Session = Depends(get_db),
    user: User = Depends(CORRECTOR),
) -> dict:
    """Check and hold one file until the save names it by its token."""
    with _answered(db):
        if kind == "letter":
            held = uploads.hold_letter_file(db, user, file)
        else:
            held = uploads.hold_report(db, user, _own_village(db, user, village), file)
    db.commit()
    return held


def _own_village(db: Session, user: User, village_id: int | None) -> Village:
    village = db.get(Village, village_id) if village_id is not None else None
    if village is None or village.deleted_at is not None:
        raise CorrectionError("Pick the village of this report.")
    scope.require(db, user, [village.work_item_id])
    return village
