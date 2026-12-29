"""The SSV report of each village: seen, added, replaced and removed.

A report belongs to a drive test. The ones shown are of the site's active
test, else of the last test that has any. Removing a report takes it off its
test; the bytes go with the usual clean-up of files nothing names.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.core.jalali import tehran_today
from app.models.reference import User
from app.models.workitem import DriveTest, DriveTestEvidence, Village, WorkItem
from app.services import cpm_columns as C
from app.services.work_item_rows import active_drive_test

from . import drive_test, uploads
from .changes import Change
from .errors import CorrectionError


@dataclass
class ReportEdit:
    """What is asked for one village: a new file in place of the old one, or
    only the old one gone."""

    add: str | None = None
    remove: bool = False


def _shown_test(wi: WorkItem) -> DriveTest | None:
    active = active_drive_test(wi)
    if active is not None:
        return active
    with_reports = [t for t in wi.drive_tests if any(e.village_id for e in t.evidence)]
    return max(with_reports, key=lambda t: t.id, default=None)


def shown(wi: WorkItem) -> dict[int, DriveTestEvidence]:
    """Village id -> the report the page shows."""
    test = _shown_test(wi)
    if test is None:
        return {}
    return {e.village_id: e for e in sorted(test.evidence, key=lambda e: e.id) if e.village_id is not None}


def _test_for(db: Session, user: User, wi: WorkItem) -> DriveTest:
    """The drive test a new report goes on; a site done in CPM has none yet."""
    test = _shown_test(wi)
    if test is not None:
        return test
    if C.normalize_dt_status(wi.dt_status) != C.DT_STATUS_DONE:
        raise CorrectionError("A report belongs to a drive test. Set the drive test to Done first.")
    return drive_test.add_approved_test(db, user, wi, wi.dt_date_gregorian or tehran_today())


def _add(user: User, test: DriveTest, village: Village, token: str) -> str:
    scan = uploads.take(user, token)
    if not scan.note or scan.note.get("village_id") != village.id:
        raise CorrectionError(f"This report was uploaded for another village than {village.village_code}.")
    test.evidence.append(DriveTestEvidence(
        sha256=scan.sha256, stored_path=scan.stored_path, original_filename=scan.filename,
        content_type=scan.content_type, size_bytes=scan.size_bytes, uploaded_by=user.id,
        uploaded_at=datetime.now(timezone.utc), village_id=village.id, report_check=scan.note["report_check"],
    ))
    return scan.filename


def _remove(test: DriveTest, village_id: int) -> None:
    for old in [e for e in test.evidence if e.village_id == village_id]:
        test.evidence.remove(old)


def apply(db: Session, user: User, wi: WorkItem, villages: dict[int, Village],
          edits: dict[int, ReportEdit]) -> list[Change]:
    out: list[Change] = []
    for village_id, edit in edits.items():
        village, was = villages[village_id], shown(wi).get(village_id)
        if not edit.add and was is None:
            continue
        test = _test_for(db, user, wi)
        before = was.original_filename if was else ""
        _remove(test, village_id)
        after = _add(user, test, village, edit.add) if edit.add else ""
        out.append(Change(f"SSV report, {village.village_code}", before, after, village_id))
    db.flush()
    return out
