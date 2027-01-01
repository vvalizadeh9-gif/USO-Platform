"""Admin > Today and Admin > Data's "which file is this" (UEP-84)."""
from __future__ import annotations

import io

from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile
from openpyxl import load_workbook
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.admin import apply_status, cpm_upload, refuse_cpm_file
from app.core import access, user_status
from app.core.access import Feature as F, require_access, require_any
from app.core.database import get_db
from app.models.acceptance import CpmChangeRequest
from app.models.auth import PasswordResetRequest
from app.models.reference import User
from app.services import admin_today, backup_files, cpm_template, evidence_store, mojri_tracker, system_health
from app.services.budget import sources as budget_sources
from app.services.cpm_columns import SHEET_NAME as CPM_SHEET
from app.services.cpm_import import CpmImportService
from app.services.data_import import columns as DC

router = APIRouter(prefix="/admin", tags=["admin"])
# Today itself, or CPM changes alone: PM decides those and has no Today.
_READERS = require_any((F.ADMIN_OVERVIEW, F.CPM_CHANGE_REQUESTS))


@router.get("/today")
def today(db: Session = Depends(get_db), user: User = Depends(_READERS)) -> dict:
    """What waits for this person. A part they may not act on is null, so the
    page neither shows it nor asks for it."""

    def may(feature: str) -> bool:
        return access.has(user, feature, "edit", db)

    people = may(F.USERS)
    out: dict = {
        "password_requests": db.scalar(
            select(func.count(PasswordResetRequest.id)).where(PasswordResetRequest.status == "Pending")
        ) if people else None,
        "unknown_names": admin_today.unknown_names(db) if people else None,
        "quiet_accounts": admin_today.quiet_accounts(db, user) if people else None,
        "cpm_changes": db.scalar(
            select(func.count(CpmChangeRequest.id)).where(CpmChangeRequest.status == "Pending")
        ) if may(F.CPM_CHANGE_REQUESTS) else None,
        "backup": None,
        "copy": backup_files.waiting(db) if may(F.BACKUP_FILES) else None,
    }
    if may(F.SYSTEM_HEALTH):
        backup = system_health.backups_block(db)
        out["backup"] = {**backup, "waiting": backup["state"] != system_health.OK}
    return out


class UnknownNameIn(BaseModel):
    username: str = Field(min_length=1, max_length=255)


@router.post("/today/unknown-names/close", status_code=204)
def close_unknown_name(
    body: UnknownNameIn, db: Session = Depends(get_db), admin: User = Depends(require_access(F.USERS, "edit")),
) -> None:
    admin_today.close_unknown_name(db, body.username, admin)
    db.commit()


class QuietAccountsIn(BaseModel):
    switch_off: list[int] = Field(default_factory=list, max_length=500)
    keep: list[int] = Field(default_factory=list, max_length=500)


@router.post("/today/quiet-accounts", status_code=204)
def decide_quiet_accounts(
    body: QuietAccountsIn, db: Session = Depends(get_db), admin: User = Depends(require_access(F.USERS, "edit")),
) -> None:
    """Switch off or keep the accounts nobody used: all of them, or none."""
    users = {u.id: u for u in db.scalars(select(User).where(User.id.in_([*body.switch_off, *body.keep])))}
    if missing := {*body.switch_off, *body.keep} - set(users):
        raise HTTPException(404, f"{len(missing)} of these accounts are not in UEP any more. Reload the page.")
    for user_id in body.switch_off:
        apply_status(db, users[user_id], admin, user_status.INACTIVE, "Not used for a month")
    for user_id in body.keep:
        admin_today.keep_account(db, users[user_id], admin)
    db.commit()


# ---------------- Data: one upload ----------------
def _kind(content: bytes) -> str | None:
    """'cpm', 'mojri', 'work' or 'budget', from the sheet's name and its first row."""
    try:
        workbook = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    except Exception:  # noqa: BLE001 -- any parse failure is "not a workbook"
        return None
    try:
        if CPM_SHEET in workbook.sheetnames:
            return "cpm"
        for sheet in workbook.worksheets:
            header = next(sheet.iter_rows(max_row=1, values_only=True), None)
            if header is None:
                continue
            if {DC.HEADER_INDEX.get(DC.normalize_header(v)) for v in header} >= set(DC.KEY_COLUMNS):
                return "work"
            if mojri_tracker.is_mojri_sheet(sheet):
                return "mojri"
            if budget_sources.recognise(header):
                return "budget"
        return None
    finally:
        workbook.close()


@router.post("/files/recognise")
def recognise_file(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(require_any((F.CPM_IMPORT, F.DATA_IMPORT, F.MOJRI_UPLOAD, F.BUDGET_SOURCES), "edit")),
) -> dict:
    """Which file this is. Each kind has its own preview and its own access."""
    if (file.filename or "").lower().endswith(".xls"):
        return {"kind": "cpm"}  # the only one that is ever sent in the old format
    if not (file.filename or "").lower().endswith(".xlsx"):
        raise HTTPException(400, "Only Excel files (.xlsx) can be read")
    try:
        content = evidence_store.read_capped(file.file)
    except evidence_store.EvidenceError as exc:
        raise HTTPException(400, str(exc)) from None
    kind = _kind(content)
    if kind is None:
        raise HTTPException(
            400,
            "UEP does not know this file. It reads the monthly CPM file, and the templates on this page.",
        )
    if kind != "cpm" or not access.has(user, F.CPM_IMPORT, "edit"):
        return {"kind": kind}
    # Held for the check and the import that follow, so the file is sent once.
    upload = evidence_store.keep_upload(db, "xlsx", content)
    db.commit()
    return {"kind": kind, "upload": upload}


@router.get("/cpm/template.xlsx")
def cpm_template_file(_: User = Depends(require_access(F.CPM_IMPORT, "edit"))) -> Response:
    """The empty CPM file, with the columns the import reads."""
    return Response(
        content=cpm_template.build(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{cpm_template.FILENAME}"'},
    )


@router.post("/cpm/preview")
def preview_cpm(
    file: UploadFile | None = File(None),
    upload: str | None = Form(None, max_length=64),
    filename: str | None = Form(None, max_length=255),
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.CPM_IMPORT, "edit")),
) -> dict:
    """What importing this CPM file would do. Nothing is written."""
    content, name = cpm_upload(db, file, upload, filename)
    try:
        return CpmImportService(db, user_id=user.id).preview_file(io.BytesIO(content), name)
    except Exception as exc:  # noqa: BLE001 -- see import_cpm
        raise refuse_cpm_file(db, name, exc) from None
