"""ICT and CRA validation, and the evidence viewer (UEP-16).

Read endpoints for the two validation pages and every way an evidence file
is opened. Deciding stays ``POST /acceptance/letters/review`` (my_work.py).
The rules live in ``acceptance_validation`` and ``email_evidence``; this
module resolves the caller, maps errors and writes the audit row every view
and download leaves.
"""
from __future__ import annotations

import io
import zipfile

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.orm import Session

from app.core import audit_actions
from app.core.access import VALIDATION_TAB, check, require_any
from app.core.database import get_db
from app.core.deps import PM
from app.core.streaming import disposition
from app.models.reference import User
from app.services import acceptance_validation as V
from app.services import evidence_files as files
from app.services import evidence_store
from app.services.acceptance_letters import normalize_letter_number
from app.services.audit import record_audit

from .my_work import require_worker

router = APIRouter(prefix="/acceptance", tags=["validation"])

require_validator = require_any(tuple(VALIDATION_TAB.values()))


def _error(status: int, code: str, message: str) -> HTTPException:
    return HTTPException(status, {"code": code, "message": message, "errors": []})


def _authority(user: User, raw: str) -> str:
    """The authority asked for, whose own tab the caller must have."""
    authority = (raw or "").upper().strip()
    if authority not in ("ICT", "CRA"):
        raise _error(400, "invalid_authority", "authority must be ICT or CRA")
    check(user, VALIDATION_TAB[authority])
    return authority


def _run(fn, *args, **kwargs):
    try:
        return fn(*args, **kwargs)
    except (V.ValidationError, files.EvidenceFileError) as exc:
        raise _error(exc.status, exc.code, str(exc)) from None


# --------------------------------------------------------------------------
# The pages
# --------------------------------------------------------------------------
@router.get("/my-work/validation")
def validation_list(
    authority: str = Query(..., description="ICT|CRA"),
    group: str = V.GROUP_LETTER,
    late: bool = False,
    has_rejection: bool = False,
    contractor_id: int | None = None,
    province_id: int | None = None,
    region_id: int | None = None,
    q: str | None = Query(None, max_length=120),
    cursor: str | None = None,
    limit: int = 200,
    db: Session = Depends(get_db),
    user: User = Depends(require_validator),
) -> dict:
    """One authority's filings waiting for validation, grouped by letter or
    site. ``counts.waiting`` / ``late`` are the Home queue's own figures."""
    if (province_id is not None or region_id is not None) and user.role.name != PM:
        raise _error(403, "forbidden_filter", "Province and region filters are the PM's")
    result = _run(
        V.list_groups, db, user, _authority(user, authority), group,
        V.Filters(late=late, has_rejection=has_rejection, contractor_id=contractor_id,
                  province_id=province_id, region_id=region_id, q=q),
        cursor=cursor, limit=limit,
    )
    return {
        "authority": result.authority,
        "group": group,
        "counts": result.counts,
        "groups": result.groups,
        "next_cursor": result.next_cursor,
        "sla_days": result.sla_days,
        "contractors": result.contractors,
        "provinces": result.provinces if user.role.name == PM else [],
        "regions": result.regions if user.role.name == PM else [],
    }


@router.get("/my-work/validation/villages")
def validation_villages(
    authority: str = Query(..., description="ICT|CRA"),
    letter_id: str | None = Query(None, max_length=120),
    late: bool = False,
    contractor_id: int | None = None,
    region_id: int | None = None,
    q: str | None = Query(None, max_length=120),
    db: Session = Depends(get_db),
    user: User = Depends(require_validator),
) -> dict:
    """UEP-32: every filed village waiting for one authority, grouped by
    letter, late first -- same scope and filters as ``validation_list``."""
    if region_id is not None and user.role.name != PM:
        raise _error(403, "forbidden_filter", "Province and region filters are the PM's")
    out = _run(V.village_inbox, db, user, _authority(user, authority),
               V.Filters(late=late, contractor_id=contractor_id, region_id=region_id, q=q),
               normalize_letter_number(letter_id) if letter_id else None)
    if user.role.name != PM:
        out["regions"] = []
    # The coordinator's area chip: the provinces they are granted.
    out["area"] = [] if user.sees_all_provinces else sorted(p.name for p in user.provinces)
    return out


@router.get("/my-work/validation/{group}/{key:path}")
def validation_group(
    group: str,
    key: str,
    authority: str = Query(..., description="ICT|CRA"),
    db: Session = Depends(get_db),
    user: User = Depends(require_validator),
) -> dict:
    """One letter's filings, or one site's for both authorities (kept apart)."""
    return _run(V.group_detail, db, user, _authority(user, authority), group, key)


# --------------------------------------------------------------------------
# Evidence
# --------------------------------------------------------------------------
def _open(db: Session, user: User, evidence_id: int) -> files.Opened:
    """The file, when it belongs to a filing this user may see (else a 404)."""
    return files.Opened(*_run(V.evidence_record, db, user, evidence_id))


@router.get("/my-work/evidence/{evidence_id}")
def evidence_view(
    evidence_id: int, db: Session = Depends(get_db), user: User = Depends(require_worker),
) -> Response:
    """One file for the viewer: inline for a PDF or an image, else a download."""
    return _run(files.view, db, user, _open(db, user, evidence_id))


@router.get("/my-work/evidence/{evidence_id}/sheet")
def evidence_sheet(
    evidence_id: int, db: Session = Depends(get_db), user: User = Depends(require_worker),
) -> dict:
    """UEP-32: an Excel attachment's first sheet as rows. Same access as the download."""
    return _run(files.sheet, db, user, _open(db, user, evidence_id))


@router.get("/my-work/evidence/{evidence_id}/download")
def evidence_download(
    evidence_id: int, db: Session = Depends(get_db), user: User = Depends(require_worker),
) -> Response:
    return _run(files.download, db, user, _open(db, user, evidence_id))


@router.get("/my-work/evidence/{evidence_id}/email")
def evidence_email(
    evidence_id: int, db: Session = Depends(get_db), user: User = Depends(require_worker),
) -> dict:
    """The email's headers, plain-text body and attachments. Never its HTML."""
    return _run(files.email, db, user, _open(db, user, evidence_id))


@router.get("/my-work/evidence/{evidence_id}/email/attachments/{index}")
def evidence_email_attachment(
    evidence_id: int, index: int, download: bool = False,
    db: Session = Depends(get_db), user: User = Depends(require_worker),
) -> Response:
    """One attachment, inline only for a PDF or an image whose bytes prove it."""
    return _run(files.email_attachment, db, user, _open(db, user, evidence_id), index, download=download)


def _zip_name(authority: str, letter_number: str) -> str:
    base = evidence_store.safe_filename(f"{authority}-{letter_number}".replace("/", "-"))
    return f"{base}.zip"


@router.get("/my-work/letters/evidence.zip")
def letter_evidence_zip(
    authority: str = Query(...), letter_number: str = Query(..., max_length=120),
    db: Session = Depends(get_db), user: User = Depends(require_worker),
) -> Response:
    """Every file of one letter, once each, as one zip named after it."""
    authority = _authority(user, authority)
    number = normalize_letter_number(letter_number)
    records = V.letter_files(db, user, authority, number)
    if not records:
        raise _error(404, "not_found", "No evidence on this letter")
    buffer = io.BytesIO()
    names: set[str] = set()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        for record in records:
            name = evidence_store.safe_filename(record.original_filename)
            stem, dot, ext = name.rpartition(".")
            n = 1
            while name in names:
                n += 1
                name = f"{stem}-{n}.{ext}" if dot else f"{name}-{n}"
            names.add(name)
            archive.writestr(name, _run(files.read_bytes, db, record))
    record_audit(
        db, user_id=user.id, action=audit_actions.EVIDENCE_DOWNLOADED, module="Acceptance",
        entity_type="AcceptanceEvidence", entity_id=None,
        new_value={"authority": authority, "letter_number": number,
                   "evidence_ids": [r.id for r in records], "zip": True},
    )
    db.commit()
    return Response(
        content=buffer.getvalue(),
        media_type="application/zip",
        headers={"Content-Disposition": disposition(_zip_name(authority, number))},
    )
