"""UEP-52: the SSV report a contractor attaches to a drive test, one per village.

A drive test cannot be sent for approval until every village of the site has an
SSV report. A site sent back keeps the earlier reports: only the villages whose
report is replaced need a new file. Files are stored through ``evidence_store``;
this module only decides which file belongs to which village and what is missing.
"""
from fastapi import HTTPException, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.workitem import DriveTest, DriveTestEvidence, Village, WorkItem

#: The rule can be switched off by tests that exercise something else; the
#: product never does.
SSV_REQUIRED = True
SSV_EXTENSIONS = ("pdf", "xlsx", "zip")


def site_villages(db: Session, wi: WorkItem) -> dict[int, Village]:
    rows = db.execute(
        select(Village).where(Village.work_item_id == wi.id, Village.deleted_at.is_(None))
        .order_by(Village.village_name, Village.id)
    ).scalars()
    return {v.id: v for v in rows}


def _ext(name: str | None) -> str:
    return (name or "").rsplit(".", 1)[-1].lower() if "." in (name or "") else ""


def pair_files(villages: dict[int, Village], files: list[UploadFile], village_ids: list[int]) -> dict[int, UploadFile]:
    """Each file with its village, or 422 for a mismatch, an unknown or repeated village, or a wrong type."""
    if not files:
        return {}
    if len(files) != len(village_ids):
        raise HTTPException(422, "Say which village each SSV report is for.")
    paired: dict[int, UploadFile] = {}
    for vid, file in zip(village_ids, files, strict=True):
        if vid not in villages:
            raise HTTPException(422, "An SSV report names a village that is not on this site.")
        if vid in paired:
            raise HTTPException(422, f"Attach one SSV report per village ({villages[vid].village_name} has two).")
        if _ext(file.filename) not in SSV_EXTENSIONS:
            raise HTTPException(422, f"{file.filename}: an SSV report is a PDF, XLSX or ZIP file.")
        paired[vid] = file
    return paired


def earlier_reports(wi: WorkItem) -> dict[int, DriveTestEvidence]:
    """The latest SSV report of each village from the site's earlier drive tests."""
    found: dict[int, DriveTestEvidence] = {}
    for dt in sorted(wi.drive_tests, key=lambda d: d.id, reverse=True):
        for ev in dt.evidence:
            if ev.village_id is not None:
                found.setdefault(ev.village_id, ev)
    return found


def missing_villages(villages: dict[int, Village], new: dict[int, UploadFile], earlier: dict[int, DriveTestEvidence]) -> list[Village]:
    return [v for vid, v in villages.items() if vid not in new and vid not in earlier]


def require_complete(missing: list[Village]) -> None:
    if missing:
        names = ", ".join(v.village_name or v.village_code or f"#{v.id}" for v in missing)
        raise HTTPException(422, f"Upload the SSV report for every village before sending. Missing: {names}.")


def carry_over(dt: DriveTest, villages: dict[int, Village], new: dict[int, UploadFile], earlier: dict[int, DriveTestEvidence]) -> list[DriveTestEvidence]:
    """Copy the earlier report of each village that was not replaced onto the new drive test."""
    copies = []
    for vid in villages:
        ev = earlier.get(vid)
        if vid in new or ev is None:
            continue
        copies.append(DriveTestEvidence(
            drive_test_id=dt.id, sha256=ev.sha256, stored_path=ev.stored_path,
            original_filename=ev.original_filename, content_type=ev.content_type,
            size_bytes=ev.size_bytes, uploaded_by=ev.uploaded_by, uploaded_at=ev.uploaded_at,
            village_id=vid,
        ))
    return copies
