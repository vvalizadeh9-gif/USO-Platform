"""Admin > System > Backup: a file with everything UEP knows (UEP-98).

Every route needs ``backup_files``, which only Admin has. There is no link that
works without signing in.
"""
from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core import audit_actions
from app.core.access import Feature as F
from app.core.access import require_access
from app.core.database import get_db
from app.core.passwords import PasswordError, validate_password
from app.models.backup_file import MAKING, BackupFile
from app.models.reference import User
from app.services import backup_files
from app.services.audit import record_audit

router = APIRouter(prefix="/admin/backup-files", tags=["admin"])
ADMIN = require_access(F.BACKUP_FILES, "edit")
GONE = "This backup file is not there any more. Files are deleted after a week. Make a new one."


class NewBackupFile(BaseModel):
    # Checked below. scripts/restore.sh reads it from the first line of a file.
    password: str = Field(max_length=128)


def _record(db: Session, user: User, action: str, row: BackupFile) -> None:
    record_audit(db, user_id=user.id, action=action, module="Admin", entity_type="BackupFile",
                 entity_id=row.id, new_value={"filename": row.filename})


@router.get("")
def list_backup_files(db: Session = Depends(get_db), _: User = Depends(ADMIN)) -> dict:
    return backup_files.page(db)


@router.post("", status_code=202)
def make_backup_file(body: NewBackupFile, db: Session = Depends(get_db), user: User = Depends(ADMIN)) -> dict:
    """Starts it and answers at once; the page asks again until it is ready."""
    try:
        validate_password(body.password)
    except PasswordError as exc:
        raise HTTPException(400, str(exc)) from None
    if not (body.password.isascii() and body.password.isprintable()):
        raise HTTPException(400, "Use English letters, numbers and signs only.")
    try:
        row = backup_files.make(db, user, body.password)
    except backup_files.CannotMake as exc:
        raise HTTPException(409, str(exc)) from None
    return {"id": row.id}


@router.get("/{file_id}/download")
def download_backup_file(file_id: int, db: Session = Depends(get_db), user: User = Depends(ADMIN)) -> StreamingResponse:
    row = backup_files.ready(db, file_id)
    if row is None:
        raise HTTPException(410, GONE)
    row.downloaded_at = datetime.now(timezone.utc)
    _record(db, user, audit_actions.BACKUP_FILE_DOWNLOADED, row)
    db.commit()
    return StreamingResponse(backup_files.parts(row.id), media_type="application/octet-stream", headers={
        "Content-Disposition": f'attachment; filename="{row.filename}"', "Content-Length": str(row.size_bytes),
        "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store",
        # nginx would otherwise keep the whole file in the frontend's small /tmp.
        "X-Accel-Buffering": "no",
    })


@router.delete("/{file_id}", status_code=204)
def delete_backup_file(file_id: int, db: Session = Depends(get_db), user: User = Depends(ADMIN)) -> None:
    row = db.get(BackupFile, file_id)
    if row is None:
        return
    if row.status == MAKING:
        raise HTTPException(409, "This file is still being made. Delete it when it is ready.")
    _record(db, user, audit_actions.BACKUP_FILE_DELETED, row)
    backup_files.remove(db, row)
    db.commit()
