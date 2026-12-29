"""A file on its way into a corrected record.

It is checked and stored at upload, and named by a signed token until the save
(``scan_tokens``): a letter's file by its type and size, an SSV report also by
Resolution 283, the same check a contractor's report has to pass.
"""
from __future__ import annotations

from fastapi import HTTPException, UploadFile
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.reference import User
from app.models.workitem import Village
from app.services import dt_report_check, dt_ssv, evidence_store, scan_tokens
from app.services.scan_tokens import Scan

from .errors import CorrectionError

NOT_PASSED = "This report does not pass Resolution 283, so it cannot stand as the SSV report."


def _out(token: str, scan: Scan) -> dict:
    return {"token": token, "name": scan.filename, "size": scan.size_bytes}


def hold_letter_file(db: Session, user: User, file: UploadFile) -> dict:
    """Store one file of an ICT or CRA letter. Caller commits."""
    try:
        content = evidence_store.read_capped(file.file)
        if evidence_store.letter_file_kind(file.filename or "") is None:
            raise evidence_store.EvidenceError("This kind of file cannot go with a letter.")
        return _out(*scan_tokens.issue(db, file.filename or "", content, user_id=user.id))
    except evidence_store.EvidenceError as exc:
        raise CorrectionError(str(exc)) from None


def hold_report(db: Session, user: User, village: Village, file: UploadFile) -> dict:
    """Check and store one village's SSV report. Caller commits."""
    with dt_ssv.upload_slot:
        try:
            content, result = dt_ssv.read_report(village.work_item, village, file, user)
        except HTTPException as exc:
            raise CorrectionError(str(exc.detail)) from None
        if result["status"] != dt_report_check.GREEN:
            raise CorrectionError(NOT_PASSED)
        return _out(*scan_tokens.issue(
            db, file.filename or "", content, user_id=user.id, limit_mb=get_settings().max_report_mb,
            note={"village_id": village.id, "report_check": result}))


def take(user: User, token: str) -> Scan:
    """The file a token names, for the person who uploaded it."""
    try:
        return scan_tokens.redeem(token, user_id=user.id)
    except scan_tokens.ScanError:
        raise CorrectionError("An uploaded file is too old. Remove it and attach it again.") from None
