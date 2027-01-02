"""CPM data wipe service.

Deletes only CPM-derived operational data so an admin can start fresh with
a new import. Deliberately preserves: users, roles, contractors, provinces,
regions, problem categories, monthly plans, and the audit log itself (per the
agreed scope -- this is NOT a full factory reset).

Deletion order matters (children before parents) since we do explicit,
auditable deletes rather than relying on database-level CASCADE -- this
keeps the operation fully visible and reviewable in one place.

Every wiped table is declared once, in order, in :data:`WIPE_ORDER`. Twice a
new table referencing CPM data (acceptance submissions, then the Mojri
tracker) was added without a line here, and each time the wipe failed its FK
check on PostgreSQL and rolled back as "Erase failed". The tests in
``tests/test_data_wipe.py`` now walk the schema and fail if any table hanging
off ``sites``/``work_items``/``villages`` is missing from the list, or if a
child is ordered after its parent.
"""
from __future__ import annotations

from sqlalchemy import Table
from sqlalchemy.orm import Session

from app.models.access import ErrorEvent, SystemAlert, SystemSnapshot
from app.models.acceptance_case import AcceptanceCase, AcceptanceCaseEvent
from app.models.cpm_acceptance import CpmAcceptanceRecord
from app.models.cpm_comparison import CpmChange, CpmComparison, CpmComparisonSite, CpmComparisonTotal
from app.models.action_center import ActionDailySnapshot, DigestLog
from app.models.notification_read import NotificationRead
from app.models.stored_file import StoredFile
from app.models.budget import BudgetFile
from app.models.data_import import ImportBatch, ImportChange, ImportRow
from app.models.acceptance import (
    Acceptance,
    CpmChangeRequest,
    CpmImportBatch,
    AuditLog,
    Letter,
    MonthlySnapshot,
    Notification,
    SnapshotContractorCompletion,
    letter_villages,
)
from app.models.acceptance_workflow import (
    AcceptanceAuthorityRequest,
    AcceptanceEvidence,
    AcceptanceSubmission,
    AcceptanceSubmissionTech,
)
from app.models.health_check import (
    HcAssignment,
    HcFixMove,
    HcRemediation,
    HcTask,
    HcTaskTechnology,
    HcTaskVillage,
)
from app.models.mojri import MojriImportRun, MojriTrackerStatus
from app.models.performance import LifecycleStatusHistory
from app.models.record_correction import CpmKeptValue, RecordCorrection
from app.models.submission import (
    CpmVillageSighting,
    SubmissionBatch,
    SubmissionItem,
    SubmissionLetterFile,
    SubmissionPackageLink,
    SubmissionPackageLinkVillage,
)
from app.models.workitem import (
    Assignment,
    AssignmentVillage,
    DriveTest,
    DriveTestEvidence,
    DriveTestReport,
    RepeatDriveTest,
    RepeatDriveTestVillage,
    HealthCheck,
    Site,
    Village,
    WorkItem,
)
from app.services.cpm_comparison import store as cpm_comparison

# The exact confirmation phrase the caller must supply. Enforced both here
# (defense in depth) and in the API layer, so a direct API call without the
# UI can't trigger this by accident.
REQUIRED_CONFIRMATION_PHRASE = "ERASE ALL CPM DATA"
#: The phrase for :func:`wipe_all_data` (CPM data plus everything derived from it).
REQUIRED_ALL_DATA_PHRASE = "ERASE ALL DATA"

#: Every table the wipe empties, children before parents, as
#: (label in the result, table). The labels are the API's ``deleted`` keys and
#: are recorded in the audit log, so they never change once shipped.
WIPE_ORDER: tuple[tuple[str, Table], ...] = (
    # Data import (UEP-29): staged rows name work items and villages, and a
    # batch means nothing once they are gone. Batches go after the lifecycle
    # tables that point at them (assignments, drive tests, HC).
    ("import_changes", ImportChange.__table__),
    ("import_rows", ImportRow.__table__),
    # Acceptance cases (UEP-22): keyed by village; their events reference
    # acceptance_evidence, so both go first. The categories are master data
    # and stay.
    ("acceptance_case_events", AcceptanceCaseEvent.__table__),
    ("acceptance_cases", AcceptanceCase.__table__),
    # Letters and acceptance (the many-to-many join table first).
    ("letter_villages", letter_villages),
    ("letters", Letter.__table__),
    ("acceptances", Acceptance.__table__),
    # Acceptance submission workflow: what a contractor/coordinator files, so
    # any village with acceptance history has these.
    ("acceptance_evidence", AcceptanceEvidence.__table__),
    ("acceptance_submission_techs", AcceptanceSubmissionTech.__table__),
    ("acceptance_submissions", AcceptanceSubmission.__table__),
    # Request letters sent to ICT / CRA, keyed by village.
    ("acceptance_authority_requests", AcceptanceAuthorityRequest.__table__),
    # Health-check workflow. hc_remediations references hc_tasks (and
    # work_items) with no DB-level cascade, so it goes before hc_tasks.
    ("hc_task_villages", HcTaskVillage.__table__),
    ("assignment_villages", AssignmentVillage.__table__),
    ("hc_task_technologies", HcTaskTechnology.__table__),
    ("hc_fix_moves", HcFixMove.__table__),
    ("hc_remediations", HcRemediation.__table__),
    ("hc_tasks", HcTask.__table__),
    ("hc_assignments", HcAssignment.__table__),
    ("health_checks", HealthCheck.__table__),
    ("assignments", Assignment.__table__),
    # Explicit even though its FK cascades: the wipe is reviewable here, not
    # in a migration's ON DELETE clause.
    ("drive_test_evidence", DriveTestEvidence.__table__),
    ("drive_test_reports", DriveTestReport.__table__),
    ("repeat_drive_test_villages", RepeatDriveTestVillage.__table__),
    ("repeat_drive_tests", RepeatDriveTest.__table__),
    ("drive_tests", DriveTest.__table__),
    ("import_batches", ImportBatch.__table__),
    # Mojri tracker. Village ids are regenerated by the next import, so a
    # surviving status would attach to whichever new village reused the id.
    ("mojri_tracker_status", MojriTrackerStatus.__table__),
    # Submissions to ICT (UEP-21). Items are keyed by village; a batch means
    # nothing once its villages are gone, nor its letters' metadata. The
    # sightings reference cpm_import_batches. The owner setting stays.
    ("submission_package_link_villages", SubmissionPackageLinkVillage.__table__),
    ("submission_package_links", SubmissionPackageLink.__table__),
    ("submission_items", SubmissionItem.__table__),
    ("submission_batches", SubmissionBatch.__table__),
    ("submission_letter_files", SubmissionLetterFile.__table__),
    ("cpm_village_sightings", CpmVillageSighting.__table__),
    # Roles Performance's first-seen-on-air dates. Keyed by site and village
    # id with no foreign key, so a surviving row would date whichever new
    # entity reused the id; and it references cpm_import_batches.
    ("lifecycle_status_history", LifecycleStatusHistory.__table__),
    # UEP-110: what was corrected by hand, and the values kept from CPM. The
    # second names its rows by id with no foreign key, like the history above.
    ("record_corrections", RecordCorrection.__table__),
    ("cpm_kept_values", CpmKeptValue.__table__),
    # The CPM hierarchy itself.
    # What the CPM files said of ICT and CRA; references villages and imports.
    ("cpm_acceptance_records", CpmAcceptanceRecord.__table__),
    ("villages", Village.__table__),
    ("mojri_import_runs", MojriImportRun.__table__),  # UEP-63: villages reference it
    ("cpm_change_requests", CpmChangeRequest.__table__),
    ("work_items", WorkItem.__table__),
    ("sites", Site.__table__),
    ("cpm_import_batches", CpmImportBatch.__table__),
    # The per-contractor movement rows hang off monthly_snapshots.
    ("snapshot_contractor_completions", SnapshotContractorCompletion.__table__),
    ("monthly_snapshots", MonthlySnapshot.__table__),
)


def wipe_cpm_data(db: Session) -> dict[str, int]:
    """Delete all CPM-imported data. Returns a dict of deleted row counts.

    What each CPM file changed (``cpm_comparisons``) is history and stays, let
    go of the imports that are deleted here.

    Caller is responsible for checking the confirmation phrase before
    invoking this -- see the API endpoint for that check.
    """
    cpm_comparison.detach(db)
    return {label: db.execute(table.delete()).rowcount for label, table in WIPE_ORDER}


#: What "erase all data" empties on top of :data:`WIPE_ORDER`: records that grew
#: out of using the platform, not settings. Kept: users, roles and access
#: grants, contractors, provinces and regions, problem and rejection
#: categories, workflow reasons, plans and targets, SLA and ranking rules,
#: sign-in and submission settings, backup confirmations, login attempts.
#: Children before parents; ``stored_files`` and ``audit_logs`` go last because
#: nothing points at them with a foreign key.
ALL_DATA_EXTRA_ORDER: tuple[tuple[str, Table], ...] = (
    # What each CPM file changed: the files it was read from go with stored_files.
    ("cpm_changes", CpmChange.__table__),
    ("cpm_comparison_totals", CpmComparisonTotal.__table__),
    ("cpm_comparison_sites", CpmComparisonSite.__table__),
    ("cpm_comparisons", CpmComparison.__table__),
    ("notification_reads", NotificationRead.__table__),
    ("notifications", Notification.__table__),
    ("action_daily_snapshot", ActionDailySnapshot.__table__),
    ("digest_log", DigestLog.__table__),
    ("error_events", ErrorEvent.__table__),
    ("system_alerts", SystemAlert.__table__),
    ("system_snapshots", SystemSnapshot.__table__),
    ("budget_files", BudgetFile.__table__),
    ("stored_files", StoredFile.__table__),
    ("audit_logs", AuditLog.__table__),
)


def wipe_all_data(db: Session) -> dict[str, int]:
    """Delete the CPM data and everything derived from it; keep users and settings.

    Caller checks the confirmation phrase and writes the audit entry (the old
    audit log is erased here, so the entry must be written afterwards).
    """
    deleted = wipe_cpm_data(db)
    deleted.update({label: db.execute(t.delete()).rowcount for label, t in ALL_DATA_EXTRA_ORDER})
    return deleted
