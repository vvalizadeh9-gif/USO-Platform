"""Import all models so SQLAlchemy metadata and Alembic can discover them."""
from app.models.acceptance import (
    Acceptance,
    AuditLog,
    CpmChangeRequest,
    CpmImportBatch,
    Letter,
    MonthlySnapshot,
    Notification,
    SnapshotContractorCompletion,
    letter_villages,
)
from app.models.access import (
    AccessVersion,
    BackupConfirmation,
    ErrorEvent,
    SystemAlert,
    Feature,
    RoleFeatureGrant,
    SystemSnapshot,
    UserFeatureOverride,
)
from app.models.acceptance_case import (
    AcceptanceCase,
    AcceptanceCaseEvent,
    AcceptanceRejectionCategory,
)
from app.models.acceptance_plan import AcceptanceMonthlyTarget
from app.models.acceptance_workflow import (
    AcceptanceAuthorityRequest,
    AcceptanceEvidence,
    AcceptanceSubmission,
    AcceptanceSubmissionTech,
)
from app.models.action_center import ActionDailySnapshot, ActionQueueSla, DigestLog
from app.models.auth import LoginAttempt, PasswordResetRequest, SpentCaptcha
from app.models.health_check import (
    HcAssignment,
    HcFixMove,
    HcRemediation,
    HcTask,
    HcTaskTechnology,
    HcTaskVillage,
)
from app.models.backup_file import (
    BackupFile,
    BackupFileKey,
    BackupFilePart,
    BackupFileRestore,
    BackupFileRestorePart,
)
from app.models.budget import BudgetFile
from app.models.cpm_acceptance import CpmAcceptanceRecord
from app.models.cpm_comparison import CpmChange, CpmComparison, CpmComparisonSite, CpmComparisonTotal
from app.models.data_import import ImportBatch, ImportChange, ImportRow
from app.models.kpi import ProvinceMapping
from app.models.mojri import MojriImportRun, MojriTrackerStatus
from app.models.performance import LifecycleStatusHistory
from app.models.coordinator_pip import CoordinatorPip
from app.models.monthly_plan import ContractorMonthlyPlan
from app.models.province_assignment import ProvinceAssignmentHistory
from app.models.ranking import RankingPointRule
from app.models.rollout import RolloutSubscription
from app.models.signin_settings import SignInSettings
from app.models.sla_policy import SlaPolicy, SlaPolicyHistory
from app.models.stored_file import StoredFile
from app.models.submission import (
    CpmVillageSighting,
    SubmissionBatch,
    SubmissionItem,
    SubmissionLetterFile,
    SubmissionSettings,
)
from app.models.reference import (
    Contractor,
    ProblemCategory,
    Province,
    Region,
    Role,
    User,
    user_province_access,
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
from app.models.workflow_reason import WorkflowReason
from app.models.notification_read import NotificationRead
from app.models.record_correction import CpmKeptValue, RecordCorrection

__all__ = [
    "CpmKeptValue",
    "RecordCorrection",
    "BackupFile",
    "BackupFileKey",
    "BackupFilePart",
    "BackupFileRestore",
    "BackupFileRestorePart",
    "BudgetFile",
    "WorkflowReason",
    "NotificationRead",
    "ImportBatch",
    "ImportChange",
    "ImportRow",
    "AccessVersion",
    "BackupConfirmation",
    "ErrorEvent",
    "SystemAlert",
    "Feature",
    "RoleFeatureGrant",
    "SystemSnapshot",
    "UserFeatureOverride",
    "AcceptanceCase",
    "AcceptanceCaseEvent",
    "AcceptanceRejectionCategory",
    "CpmVillageSighting",
    "SubmissionBatch",
    "SubmissionItem",
    "SubmissionLetterFile",
    "SubmissionSettings",
    "ProvinceAssignmentHistory",
    "SignInSettings",
    "SlaPolicy",
    "RankingPointRule",
    "RolloutSubscription",
    "SlaPolicyHistory",
    "StoredFile",
    "Acceptance",
    "AcceptanceAuthorityRequest",
    "ActionDailySnapshot",
    "ActionQueueSla",
    "DigestLog",
    "AcceptanceMonthlyTarget",
    "AcceptanceEvidence",
    "AcceptanceSubmission",
    "AcceptanceSubmissionTech",
    "AuditLog",
    "CpmAcceptanceRecord",
    "CpmChange",
    "CpmComparison",
    "CpmComparisonSite",
    "CpmComparisonTotal",
    "CpmChangeRequest",
    "CpmImportBatch",
    "Letter",
    "LifecycleStatusHistory",
    "MonthlySnapshot",
    "SnapshotContractorCompletion",
    "HcAssignment",
    "HcFixMove",
    "HcRemediation",
    "LoginAttempt",
    "PasswordResetRequest",
    "SpentCaptcha",
    "HcTask",
    "HcTaskTechnology",
    "HcTaskVillage",
    "Notification",
    "letter_villages",
    "Contractor",
    "ContractorMonthlyPlan",
    "CoordinatorPip",
    "MojriImportRun",
    "MojriTrackerStatus",
    "ProvinceMapping",
    "ProblemCategory",
    "Province",
    "Region",
    "Role",
    "User",
    "user_province_access",
    "Assignment",
    "AssignmentVillage",
    "DriveTest",
    "DriveTestEvidence",
    "DriveTestReport",
    "RepeatDriveTest",
    "RepeatDriveTestVillage",
    "HealthCheck",
    "Site",
    "Village",
    "WorkItem",
]
