"""UEP-92: the Budget page and the Excel files behind it.

The allocated budget is one amount for all Iran, so the page is only for people
who see every province. Preview writes nothing: the file is sent again to be
saved, and its digest ties the two together.
"""
from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile
from sqlalchemy.orm import Session

from app.api.exports import recorded
from app.core import jalali
from app.core.access import Feature as F
from app.core.access import require_access
from app.core.database import get_db
from app.models.reference import User
from app.services import evidence_store
from app.services.budget import figures, files, sources
from app.services.visibility import visible_province_ids

router = APIRouter(prefix="/budget", tags=["budget"])

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
MAX_MB = 20
VIEWER = Depends(require_access(F.INSIGHTS_BUDGET))
EXPORTER = Depends(require_access(F.EXPORTS))
READER = Depends(require_access(F.BUDGET_SOURCES))
EDITOR = Depends(require_access(F.BUDGET_SOURCES, "edit"))

PriceDate = Literal["onair", "assigned"]
Moved = Literal["new", "same"]


def _all_iran(user: User) -> None:
    if visible_province_ids(user) is not None:
        raise HTTPException(403, "The budget is for all Iran. Your account sees some provinces only.")


def _download(content: bytes, filename: str) -> Response:
    return Response(content=content, media_type=XLSX, headers={
        "Content-Disposition": f'attachment; filename="{filename}"',
        "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store",
    })


def _upload(file: UploadFile) -> tuple[bytes, str]:
    name = file.filename or "budget.xlsx"
    if not name.lower().endswith(".xlsx"):
        raise HTTPException(400, "Only .xlsx files are accepted")
    try:
        content = evidence_store.read_capped(file.file, MAX_MB)
        evidence_store.validate(name, content, MAX_MB)
    except evidence_store.EvidenceError as exc:
        raise HTTPException(400, str(exc)) from None
    return content, name


def _refuse(exc: files.BudgetFileError):
    raise HTTPException(exc.status, exc.message) from None


def _source(key: str) -> sources.Source:
    source = sources.SOURCES.get(key)
    if source is None:
        raise HTTPException(404, "There is no such budget file")
    return source


def _figures(db: Session, price_date: str, moved: str) -> figures.Figures | None:
    return figures.build(db, price_date=price_date, moved=moved)


@router.get("")
def budget(price_date: PriceDate = "onair", moved: Moved = "new",
           db: Session = Depends(get_db), user: User = VIEWER) -> dict:
    """Everything the page draws, in billion rial."""
    _all_iran(user)
    result = _figures(db, price_date, moved)
    if result is None:
        return {"ready": False, "missing": figures.missing(db)}
    return figures.payload(result, jalali.tehran_today())


@router.get("/export.xlsx", dependencies=[recorded("Budget")])
def export(price_date: PriceDate = "onair", moved: Moved = "new",
           db: Session = Depends(get_db), user: User = VIEWER, _: User = EXPORTER) -> Response:
    _all_iran(user)
    result = _figures(db, price_date, moved)
    if result is None:
        raise HTTPException(409, "The allocated budget or the price book is not there yet")
    return _download(figures.workbook(result), f"UEP_budget_{jalali.tehran_today().isoformat()}.xlsx")


@router.get("/sources")
def list_sources(db: Session = Depends(get_db), _: User = READER) -> list[dict]:
    return files.listing(db)


@router.get("/sources/{key}/template.xlsx")
def template(key: str, current: int = Query(default=0, ge=0, le=1),
             db: Session = Depends(get_db), _: User = READER) -> Response:
    source = _source(key)
    rows = files.rows_in_use(db, source) if current else []
    return _download(sources.build_template(source, rows), source.template)


@router.post("/sources/preview")
def preview(file: UploadFile = File(...), db: Session = Depends(get_db), _: User = EDITOR) -> dict:
    """What bringing this file in would do. Nothing is written."""
    content, name = _upload(file)
    try:
        return files.check(db, content, name).preview
    except files.BudgetFileError as exc:
        _refuse(exc)


@router.post("/sources/errors.xlsx")
def errors(file: UploadFile = File(...), db: Session = Depends(get_db), _: User = EDITOR) -> Response:
    """The wrong rows of a file, as Excel."""
    content, name = _upload(file)
    try:
        checked = files.check(db, content, name)
    except files.BudgetFileError as exc:
        _refuse(exc)
    return _download(sources.errors_workbook(checked.read), "UEP_budget_errors.xlsx")


@router.post("/sources/commit")
def commit(file: UploadFile = File(...), digest: str = Form(...), db: Session = Depends(get_db),
           user: User = EDITOR) -> dict:
    content, name = _upload(file)
    try:
        saved = files.bring_in(db, user, content, name, digest)
    except files.BudgetFileError as exc:
        db.rollback()
        _refuse(exc)
    db.commit()
    return {"id": saved.id, "source": saved.source, "summary": saved.summary}


@router.get("/files/{file_id}")
def original(file_id: int, db: Session = Depends(get_db), _: User = READER) -> Response:
    try:
        saved = files.get(db, file_id)
        return _download(evidence_store.read_digest(db, saved.file_sha256), saved.filename.encode("ascii", "replace").decode().replace("?", "_"))
    except files.BudgetFileError as exc:
        _refuse(exc)
    except evidence_store.FileMissing:
        raise HTTPException(404, "The stored file is missing") from None


@router.post("/files/{file_id}/take-out", status_code=204)
def take_out(file_id: int, db: Session = Depends(get_db), user: User = EDITOR) -> None:
    try:
        files.take_out(db, user, files.get(db, file_id))
    except files.BudgetFileError as exc:
        db.rollback()
        _refuse(exc)
    db.commit()
