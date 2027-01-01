"""Admin > System > Backup: the nightly copies of UEP, and putting one back (UEP-98).

Every route needs ``backup_files``, which only Admin has. The link of a download
works only for an Admin who is signed in.
"""
from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request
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
from app.services import backup_files, backup_restore
from app.services.audit import record_audit

router = APIRouter(prefix="/admin/backup-files", tags=["admin"])
ADMIN = require_access(F.BACKUP_FILES, "edit")
GONE = "This copy is not there any more. UEP deletes each one after a week."


class CopyPassword(BaseModel):
    password: str = Field(max_length=128)


class NewRestore(BaseModel):
    filename: str = Field(min_length=1, max_length=255)
    size: int = Field(gt=0)


class StartRestore(CopyPassword):
    confirm: str = Field(max_length=100)


def _record(db: Session, user: User, action: str, row: BackupFile) -> None:
    record_audit(db, user_id=user.id, action=action, module="Admin", entity_type="BackupFile",
                 entity_id=row.id, new_value={"filename": row.filename})


@router.get("")
def list_copies(db: Session = Depends(get_db), _: User = Depends(ADMIN)) -> dict:
    return {**backup_files.page(db), "restore": backup_restore.state(db),
            "restore_phrase": backup_restore.PHRASE, "restore_part_bytes": backup_restore.PART_BYTES}


@router.put("/password", status_code=204)
def set_copy_password(body: CopyPassword, db: Session = Depends(get_db), user: User = Depends(ADMIN)) -> None:
    try:
        validate_password(body.password)
    except PasswordError as exc:
        raise HTTPException(400, str(exc)) from None
    backup_files.set_password(db, user, body.password)
    db.commit()


@router.post("", status_code=202)
def make_copy(db: Session = Depends(get_db), user: User = Depends(ADMIN)) -> dict:
    """Starts it and answers at once; the page asks again until it is ready."""
    try:
        row = backup_files.make(db, user)
    except backup_files.CannotMake as exc:
        raise HTTPException(409, str(exc)) from None
    return {"id": row.id}


@router.get("/{file_id}/download")
def download_copy(file_id: int, db: Session = Depends(get_db), user: User = Depends(ADMIN)) -> StreamingResponse:
    row = backup_files.ready(db, file_id)
    if row is None:
        raise HTTPException(410, GONE)
    content = backup_files.Download(db, row)
    row.downloaded_at = datetime.now(timezone.utc)
    _record(db, user, audit_actions.BACKUP_FILE_DOWNLOADED, row)
    db.commit()
    db.close()  # a long download would hold the connection otherwise
    return StreamingResponse(iter(content), media_type="application/octet-stream", headers={
        "Content-Disposition": f'attachment; filename="{row.filename}"', "Content-Length": str(content.size),
        "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store",
        # nginx would otherwise keep the whole file in the frontend's small /tmp.
        "X-Accel-Buffering": "no",
    })


@router.delete("/{file_id}", status_code=204)
def delete_copy(file_id: int, db: Session = Depends(get_db), user: User = Depends(ADMIN)) -> None:
    row = db.get(BackupFile, file_id)
    if row is None:
        return
    if row.status == MAKING:
        raise HTTPException(409, "This copy is still being made. Delete it when it is ready.")
    _record(db, user, audit_actions.BACKUP_FILE_DELETED, row)
    backup_files.remove(db, row)
    db.commit()


# ---------------- Putting one back ----------------
@router.post("/restore", status_code=201)
def begin_restore(body: NewRestore, db: Session = Depends(get_db), user: User = Depends(ADMIN)) -> dict:
    try:
        row = backup_restore.begin(db, user, body.filename, body.size)
    except backup_restore.CannotRestore as exc:
        raise HTTPException(409, str(exc)) from None
    db.commit()
    return {"id": row.id}


async def _body(request: Request) -> bytes:
    """One part, and not a byte more than a part has."""
    content = bytearray()
    async for piece in request.stream():
        content += piece
        if len(content) > backup_restore.PART_BYTES:
            raise HTTPException(413, "This part is too large.")
    return bytes(content)


@router.put("/restore/{restore_id}/parts/{number}", status_code=204)
def receive_part(restore_id: int, number: int, user: User = Depends(ADMIN), content: bytes = Depends(_body),
                 db: Session = Depends(get_db)) -> None:
    try:
        backup_restore.receive(db, restore_id, number, content)
    except backup_restore.CannotRestore as exc:
        raise HTTPException(409, str(exc)) from None
    db.commit()


@router.post("/restore/{restore_id}/start", status_code=202)
def start_restore(restore_id: int, body: StartRestore, db: Session = Depends(get_db),
                  user: User = Depends(ADMIN)) -> dict:
    if body.confirm != backup_restore.PHRASE:
        raise HTTPException(400, f"Type {backup_restore.PHRASE} exactly.")
    try:
        backup_restore.start(db, restore_id, body.password, user)
    except backup_restore.CannotRestore as exc:
        raise HTTPException(409, str(exc)) from None
    return {"id": restore_id}


@router.delete("/restore", status_code=204)
def cancel_restore(db: Session = Depends(get_db), _: User = Depends(ADMIN)) -> None:
    try:
        backup_restore.cancel(db)
    except backup_restore.CannotRestore as exc:
        raise HTTPException(409, str(exc)) from None
    db.commit()
