"""UEP-52: the SSV report a contractor attaches to a drive test, one per village.

A drive test cannot be sent for approval until every village of the site has an
SSV report. A site sent back keeps the earlier reports: only the villages whose
report is replaced need a new file.

UEP-85: reports are about 27 MB each, so they come one by one, before the drive
test is sent, and each must pass Resolution 283 (``dt_report_check``).
"""
from __future__ import annotations

import hashlib
import threading
import zipfile
from collections.abc import Iterable, Iterator
from datetime import datetime, timezone

from fastapi import HTTPException, UploadFile
from sqlalchemy import and_, delete, or_, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import SessionLocal
from app.models.reference import User
from app.models.workitem import Assignment, DriveTest, DriveTestEvidence, DriveTestReport, Village, WorkItem
from app.services import cpm_columns, dt_report_check, evidence_store
from app.services.action_queues.sources.acceptance import one_per_village
from app.services.submissions import package
from app.services.tech_parser import parse_technologies

#: The rule can be switched off by tests that exercise something else; the
#: product never does.
SSV_REQUIRED = True
REPORT_EXTENSIONS = ("xlsx", "zip")
#: An ICT batch is built from the ICT folder of the SSV ZIP (submissions/package).
NO_LOGS = "An Excel file alone has no ICT folder, so this village cannot go into an ICT batch. Upload its SSV ZIP for that."
upload_slot = threading.Lock()


def site_villages(db: Session, wi: WorkItem) -> dict[int, Village]:
    """Every village of the site, to name the reports it has."""
    rows = db.execute(select(Village).where(Village.work_item_id == wi.id, Village.deleted_at.is_(None))).scalars()
    return {v.id: v for v in rows}


def report_villages(db: Session, work_item_ids: Iterable[int]) -> dict[int, dict[int, Village]]:
    """work item -> the villages that need a report: its target (هدف) villages,
    one per village code. A site without a target village needs one for each of
    its villages. A repeat drive test asks only for the villages it is about
    (UEP-130). The forms list these and the server asks for the same ones."""
    found: dict[int, list[Village]] = {}
    for v in db.execute(select(Village).where(Village.work_item_id.in_(list(work_item_ids)), Village.deleted_at.is_(None))).scalars():
        found.setdefault(v.work_item_id, []).append(v)
    out = {}
    for work_item_id, villages in found.items():
        targets = [v for v in villages if v.awaiting_test] or [v for v in villages if cpm_columns.is_pure_target(v.target_classification)] or villages
        one_each = one_per_village([(v.id, v.work_item_id, v.village_code, v) for v in targets])
        out[work_item_id] = {row[0]: row[3] for row in sorted(one_each, key=lambda r: (r[2] or "", r[0]))}
    return out


def read_report(wi: WorkItem, village: Village, file: UploadFile, user: User) -> tuple[bytes, dict]:
    """One village's report and its Resolution 283 result, or a 422 that says
    what is wrong. Held in memory: call it with :data:`upload_slot`."""
    name = file.filename or ""
    limit_mb = get_settings().max_report_mb
    if name.rsplit(".", 1)[-1].lower() not in REPORT_EXTENSIONS:
        raise HTTPException(422, "Upload the regulator's Excel form, or the ZIP that has it.")
    try:
        content = evidence_store.read_capped(file.file, limit_mb)
        extension = evidence_store.validate(name, content, limit_mb)
        result = dt_report_check.check(
            content, extension, village_code=village.village_code,
            technologies=parse_technologies(wi.requested_technology), limit=limit_mb * 1024 * 1024)
    except (evidence_store.EvidenceError, dt_report_check.ReportProblem) as exc:
        raise HTTPException(422, str(exc)) from None
    if extension == "xlsx":
        result["warnings"].append(NO_LOGS)
    result["audit"] = {"sent_by": user.full_name, "checked_at": datetime.now(timezone.utc).isoformat(),
                       "rules": dt_report_check.RULES, "sha256": hashlib.sha256(content).hexdigest()}
    return content, result


def receive(db: Session, wi: WorkItem, village: Village, file: UploadFile, user: User) -> dict:
    """Check one village's report and, when it passes Resolution 283, keep it
    until the drive test is sent. Either way the village's earlier upload goes:
    a new file replaces it."""
    name = file.filename or ""
    # A report is held in memory while it is checked and stored, so each worker
    # takes one at a time; the next waits its turn.
    with upload_slot:
        content, result = read_report(wi, village, file, user)
        drop(db, village.id)
        if result["status"] == dt_report_check.GREEN:
            stored = evidence_store.store(db, name, content, get_settings().max_report_mb)
            db.add(DriveTestReport(
                work_item_id=wi.id, village_id=village.id, sha256=stored["sha256"], stored_path=stored["stored_path"],
                original_filename=name[:255], content_type=(file.content_type or "")[:100] or None,
                size_bytes=stored["size_bytes"], uploaded_by=user.id, uploaded_at=datetime.now(timezone.utc),
                report_check=result,
            ))
        db.commit()
    return result


def drop(db: Session, village_id: int) -> None:
    db.execute(delete(DriveTestReport).where(DriveTestReport.village_id == village_id))


def ready_reports(db: Session, work_item_ids: Iterable[int]) -> list[DriveTestReport]:
    """Checked reports waiting to be sent. One uploaded before the site's
    present assignment belongs to another contractor's visit and does not count."""
    current = and_(Assignment.work_item_id == DriveTestReport.work_item_id, Assignment.is_active.is_(True))
    return list(db.execute(
        select(DriveTestReport).outerjoin(Assignment, current)
        .where(DriveTestReport.work_item_id.in_(list(work_item_ids)),
               or_(Assignment.id.is_(None), Assignment.assigned_at <= DriveTestReport.uploaded_at))
        .order_by(DriveTestReport.id)
    ).scalars().unique())


def ready_rows(db: Session, work_item_ids: Iterable[int]) -> dict[int, list[dict]]:
    """work item -> its waiting reports, as the drive test form shows them."""
    out: dict[int, list[dict]] = {}
    for r in ready_reports(db, work_item_ids):
        out.setdefault(r.work_item_id, []).append(
            {"village_id": r.village_id, "name": r.original_filename, "size": r.size_bytes, "check": r.report_check})
    return out


def earlier_reports(wi: WorkItem) -> dict[int, DriveTestEvidence]:
    """The latest SSV report of each village from the site's earlier drive
    tests. One that never passed the Resolution 283 check has to be uploaded again."""
    found: dict[int, DriveTestEvidence] = {}
    for dt in sorted(wi.drive_tests, key=lambda d: d.id, reverse=True):
        for ev in dt.evidence:
            if ev.village_id is not None and (ev.report_check or {}).get("status") == dt_report_check.GREEN:
                found.setdefault(ev.village_id, ev)
    return found


def missing_villages(villages: dict[int, Village], new: dict[int, DriveTestReport], earlier: dict[int, DriveTestEvidence]) -> list[Village]:
    return [v for vid, v in villages.items() if vid not in new and vid not in earlier]


def require_complete(missing: list[Village]) -> None:
    if missing:
        names = ", ".join(v.village_name or v.village_code or f"#{v.id}" for v in missing)
        raise HTTPException(422, f"Upload the SSV report for every village before sending. Missing: {names}.")


def _evidence(dt: DriveTest, source: DriveTestReport | DriveTestEvidence) -> DriveTestEvidence:
    return DriveTestEvidence(
        drive_test_id=dt.id, sha256=source.sha256, stored_path=source.stored_path,
        original_filename=source.original_filename, content_type=source.content_type,
        size_bytes=source.size_bytes, uploaded_by=source.uploaded_by, uploaded_at=source.uploaded_at,
        village_id=source.village_id, report_check=source.report_check,
    )


def attach(db: Session, dt: DriveTest, villages: dict[int, Village], new: dict[int, DriveTestReport],
           earlier: dict[int, DriveTestEvidence]) -> None:
    """Put each village's report on the drive test: the new one, or the one kept
    from an earlier round."""
    db.add_all(_evidence(dt, source) for vid in villages if (source := new.get(vid) or earlier.get(vid)))
    for report in new.values():
        db.delete(report)


def zip_stream(files: list[tuple[str, str]]) -> Iterator[bytes]:
    """(name, stored path) as one ZIP, a piece at a time: one report can be far
    larger than a worker's share of the memory. Has its own session, since
    it runs after the request's session is closed."""
    sink = package.Sink()
    with SessionLocal() as db, zipfile.ZipFile(sink, "w", zipfile.ZIP_STORED) as out:
        for name, stored_path in files:
            try:
                source = evidence_store.open_file(db, stored_path, release=True)
            except evidence_store.FileMissing:
                continue
            with source, out.open(name, "w", force_zip64=True) as target:
                while piece := source.read(package.CHUNK):
                    target.write(piece)
                    yield sink.drain()
    yield sink.drain()
