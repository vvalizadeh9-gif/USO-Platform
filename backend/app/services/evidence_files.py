"""Serving one acceptance evidence file: view, sheet, email, download.

The caller decides who may open the file and hands over an :class:`Opened`;
this module only serves it, so My Work, Validation and Explorer answer with
the same type checks, the same headers and the same audit entries.
"""
from __future__ import annotations

from dataclasses import dataclass

from fastapi import Response
from sqlalchemy.orm import Session

from app.core import audit_actions
from app.models.acceptance_workflow import AcceptanceEvidence, AcceptanceSubmission
from app.models.reference import User
from app.services import email_evidence, evidence_sheet, evidence_store
from app.services.audit import record_audit


class EvidenceFileError(ValueError):
    """A file that cannot be served, with the HTTP status and code to say so."""

    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.code = code


@dataclass(frozen=True)
class Opened:
    """A file the caller may open, and the filing it belongs to."""

    record: AcceptanceEvidence
    submission: AcceptanceSubmission


# --------------------------------------------------------------------------
# Headers and bytes
# --------------------------------------------------------------------------
def disposition(kind: str, filename: str) -> str:
    safe = filename.replace('"', "'").replace("\r", "").replace("\n", "")
    return f'{kind}; filename="{safe}"'


def file_headers(filename: str, *, inline: bool) -> dict[str, str]:
    """A file's headers. A download is also sandboxed, so even opened by hand it
    can run nothing; an inline PDF is left to the browser's viewer (nginx's
    evidence-frame.conf lets the viewer frame it), its type proven by magic
    bytes and pinned by nosniff."""
    headers = {
        "Content-Disposition": disposition("inline" if inline else "attachment", filename),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
    }
    if not inline:
        headers["Content-Security-Policy"] = "default-src 'none'; sandbox"
    return headers


def read_bytes(db: Session, record: AcceptanceEvidence) -> bytes:
    try:
        return evidence_store.read(db, record.stored_path)
    except evidence_store.FileMissing:
        raise EvidenceFileError(404, "missing_file", "The stored file is missing") from None


def _serve(db: Session, record: AcceptanceEvidence, *, inline: bool) -> Response:
    # The type comes from the extension the magic bytes were checked against,
    # never from what the uploader sent; nosniff keeps the browser to it.
    shown = inline and evidence_store.kind_for(record.stored_path) in evidence_store.INLINE_KINDS
    return Response(
        content=read_bytes(db, record),
        media_type=evidence_store.media_type_for(record.stored_path),
        headers=file_headers(record.original_filename, inline=shown),
    )


def _audit(db: Session, user: User, action: str, opened: Opened, extra: dict | None = None) -> None:
    record_audit(
        db, user_id=user.id, action=action, module="Acceptance",
        entity_type="AcceptanceEvidence", entity_id=opened.record.id,
        new_value={
            "filename": opened.record.original_filename,
            "authority": opened.submission.authority,
            "letter_number": opened.submission.letter_number,
            **(extra or {}),
        },
    )
    db.commit()


# --------------------------------------------------------------------------
# The ways to open a file
# --------------------------------------------------------------------------
def view(db: Session, user: User, opened: Opened) -> Response:
    """Inline for a PDF or an image, else a download."""
    response = _serve(db, opened.record, inline=True)
    _audit(db, user, audit_actions.EVIDENCE_VIEWED, opened)
    return response


def download(db: Session, user: User, opened: Opened) -> Response:
    response = _serve(db, opened.record, inline=False)
    _audit(db, user, audit_actions.EVIDENCE_DOWNLOADED, opened)
    return response


def sheet(db: Session, user: User, opened: Opened) -> dict:
    """An Excel file's first sheet as rows, read-only and capped
    (``evidence_sheet``); 415 for anything else."""
    record = opened.record
    if evidence_store.extension_of(record.stored_path) != "xlsx":
        raise EvidenceFileError(415, "not_a_workbook", "Only an Excel attachment has a sheet")
    try:
        first = evidence_sheet.first_sheet(read_bytes(db, record))
    except evidence_sheet.SheetError as exc:
        raise EvidenceFileError(422, "unreadable_workbook", str(exc)) from None
    _audit(db, user, audit_actions.EVIDENCE_VIEWED, opened, {"sheet": first.name})
    return {"sheet": first.name, "columns": first.columns, "rows": first.rows, "truncated": first.truncated}


def _parsed(db: Session, record: AcceptanceEvidence) -> email_evidence.ParsedEmail:
    if evidence_store.kind_for(record.stored_path) != evidence_store.KIND_EMAIL:
        raise EvidenceFileError(400, "not_email", "This file is not an email")
    try:
        return email_evidence.parse(record.stored_path, read_bytes(db, record))
    except email_evidence.EmailError as exc:
        raise EvidenceFileError(422, "email_unreadable", str(exc)) from None


def email(db: Session, user: User, opened: Opened) -> dict:
    """The email's headers, its plain-text body and its attachments. Never
    its HTML: an HTML-only body arrives converted to text."""
    parsed = _parsed(db, opened.record)
    _audit(db, user, audit_actions.EVIDENCE_VIEWED, opened)
    return {
        "from": parsed.sender, "to": parsed.to, "cc": parsed.cc,
        "date": parsed.date, "subject": parsed.subject,
        "text_body": parsed.text_body,
        "attachments": [
            {"index": a.index, "filename": a.filename, "content_type": a.content_type,
             "size_bytes": a.size_bytes, "kind": a.kind}
            for a in parsed.attachments
        ],
    }


def email_attachment(
    db: Session, user: User, opened: Opened, index: int, *, download: bool = False
) -> Response:
    """One attachment. A PDF or an image whose bytes prove it may open inline;
    anything else is a download of opaque bytes."""
    attachments = _parsed(db, opened.record).attachments
    if not 0 <= index < len(attachments):
        raise EvidenceFileError(404, "not_found", "Attachment not found")
    attachment = attachments[index]
    inline = not download and attachment.kind in evidence_store.INLINE_KINDS
    _audit(
        db, user,
        audit_actions.EVIDENCE_VIEWED if inline else audit_actions.EVIDENCE_DOWNLOADED,
        opened, {"attachment": attachment.filename},
    )
    return Response(
        content=attachment.data,
        media_type=email_evidence.served_type(attachment),
        headers=file_headers(attachment.filename, inline=inline),
    )
