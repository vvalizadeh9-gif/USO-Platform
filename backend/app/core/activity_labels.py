"""Plain words for the audit log's actions (UEP-48, Admin › User activity).

One table, next to :mod:`audit_actions`: the verb of each action and the noun
of each record type, so "UPDATED" on an "AcceptanceCase" reads "Updated an
acceptance case". An action or record type missing here still reads sensibly
(de-underscored), so adding an action never needs this file to stay legible.

Sign-ins and sign-outs are not actions: User activity counts them apart.
Read-only actions (exports, opened evidence) are actions, labelled as views
or exports.
"""
from __future__ import annotations

from app.core import audit_actions as A

#: Rows that are sessions, not work: counted as sign-ins (LOGIN_SUCCESS) or
#: not at all.
SESSION_ACTIONS = frozenset({A.LOGIN_SUCCESS, A.LOGIN_FAILED, A.LOGOUT})

KIND_CHANGE, KIND_VIEW, KIND_EXPORT = "change", "view", "export"

#: action -> (verb, kind)
VERBS: dict[str, tuple[str, str]] = {
    A.CREATED: ("Created", KIND_CHANGE),
    A.UPDATED: ("Updated", KIND_CHANGE),
    A.DELETED: ("Deleted", KIND_CHANGE),
    A.IMPORTED: ("Imported", KIND_CHANGE),
    A.SUBMITTED: ("Sent", KIND_CHANGE),
    A.APPROVED: ("Approved", KIND_CHANGE),
    A.REJECTED: ("Rejected", KIND_CHANGE),
    A.RETURNED: ("Returned", KIND_CHANGE),
    A.ASSIGNED: ("Assigned", KIND_CHANGE),
    A.REVIEWED: ("Reviewed", KIND_CHANGE),
    A.UNDONE: ("Undid", KIND_CHANGE),
    A.DATA_WIPED: ("Erased data in", KIND_CHANGE),
    A.EVIDENCE_VIEWED: ("Opened", KIND_VIEW),
    A.EVIDENCE_DOWNLOADED: ("Downloaded", KIND_EXPORT),
    A.EXPORTED: ("Exported", KIND_EXPORT),
    A.DT_APP_EXPORT: ("Exported", KIND_EXPORT),
    A.HOME_EXPORT: ("Exported", KIND_EXPORT),
    A.PASSWORD_CHANGED: ("Changed the password of", KIND_CHANGE),
    A.PASSWORD_RESET: ("Reset the password of", KIND_CHANGE),
    A.PASSWORD_RESET_REQUESTED: ("Asked for a password reset for", KIND_CHANGE),
    A.USER_CREATED: ("Created", KIND_CHANGE),
    A.USER_UPDATED: ("Updated", KIND_CHANGE),
    A.USER_ACTIVATED: ("Activated", KIND_CHANGE),
    A.USER_DEACTIVATED: ("Deactivated", KIND_CHANGE),
    A.USER_SUSPENDED: ("Suspended", KIND_CHANGE),
    A.USER_REACTIVATED: ("Reactivated", KIND_CHANGE),
    A.USER_ROLE_CHANGED: ("Changed the role of", KIND_CHANGE),
    A.USER_ACCESS_CHANGED: ("Changed the access of", KIND_CHANGE),
    A.ACCESS_ROLE_GRANT_CHANGED: ("Changed a role's access in", KIND_CHANGE),
    A.ACCESS_USER_OVERRIDE_CHANGED: ("Changed a personal exception in", KIND_CHANGE),
    A.ACCESS_ROLE_CREATED: ("Created", KIND_CHANGE),
    A.ACCESS_ROLE_DELETED: ("Deleted", KIND_CHANGE),
    A.BACKUP_CONFIRMED: ("Confirmed", KIND_CHANGE),
    A.BACKUP_FILE_MADE: ("Made", KIND_CHANGE),
    A.BACKUP_FILE_DOWNLOADED: ("Downloaded", KIND_VIEW),
    A.BACKUP_FILE_DELETED: ("Deleted", KIND_CHANGE),
    A.BACKUP_PASSWORD_SET: ("Password set", KIND_CHANGE),
    A.BACKUP_RESTORED: ("Restored", KIND_CHANGE),
    A.SIGNIN_SETTINGS_CHANGED: ("Changed", KIND_CHANGE),
    A.DATA_IMPORT_PREVIEWED: ("Previewed", KIND_VIEW),
    A.DATA_IMPORT_APPLIED: ("Applied", KIND_CHANGE),
    A.DATA_IMPORT_UNDONE: ("Undid", KIND_CHANGE),
    A.BUDGET_FILE_ADDED: ("Brought in", KIND_CHANGE),
    A.BUDGET_FILE_TAKEN_OUT: ("Took out", KIND_CHANGE),
    A.CONTRACTOR_CREATED: ("Added", KIND_CHANGE),
    A.CONTRACTOR_VISIBILITY_CHANGED: ("Showed or hid", KIND_CHANGE),
    A.REASON_CREATED: ("Added", KIND_CHANGE),
    A.REASON_CHANGED: ("Changed", KIND_CHANGE),
    A.UNKNOWN_NAME_CLOSED: ("Closed the sign-in tries of", KIND_CHANGE),
    A.ACCOUNT_KEPT: ("Kept the account of", KIND_CHANGE),
}

#: entity_type -> noun
NOUNS: dict[str, str] = {
    "User": "a user",
    "AcceptanceSubmission": "an acceptance filing",
    "AcceptanceCase": "an acceptance case",
    "Acceptance": "an acceptance record",
    "AcceptanceEvidence": "acceptance evidence",
    "AcceptanceAuthorityRequest": "an authority request",
    "AcceptanceMonthlyTarget": "the acceptance target",
    "WorkItem": "a site",
    "DriveTest": "a drive test",
    "DriveTestEvidence": "drive test evidence",
    "HcTask": "a health check",
    "HcAssignment": "a health check assignment",
    "HcRemediation": "a fix",
    "Assignment": "a drive test assignment",
    "ContractorMonthlyPlan": "a monthly plan",
    "CoordinatorPip": "a coordinator PIP",
    "Role": "a role",
    "contractor": "a contractor",
    "SubmissionItem": "a submission to ICT",
    "SubmissionSettings": "submission settings",
    "ProvinceMapping": "a province owner",
    "ProvinceAssignment": "a province assignment",
    "CraRegionCoordinator": "a region coordinator",
    "ProvinceCoordinator": "a province coordinator",
    "ProblemCategory": "a problem category",
    "ImportBatch": "a data import",
    "BudgetFile": "a budget file",
    "CpmImportBatch": "a CPM import",
    "CpmDataWipe": "CPM data",
    "CpmChangeRequest": "a CPM change",
    "mojri_import_run": "the Mojri tracker",
    "home_list": "a Home list",
    "list": "a list",
    "report": "a report",
    "SlaPolicy": "an SLA policy",
    "SignInSettings": "the sign-in page",
    "RankingPointRule": "the ranking points",
    "PasswordResetRequest": "a password reset request",
    "BackupConfirmation": "a backup",
    "BackupFile": "a backup file",
    "ActionQueueSla": "a queue SLA",
    "Repair": "a repair",
}


def _readable(text: str) -> str:
    return text.replace(".", " ").replace("_", " ").strip().capitalize()


def label(action: str, entity_type: str | None) -> tuple[str, str]:
    """``(plain words, kind)`` for one audit row."""
    verb, kind = VERBS.get(action, (_readable(action), KIND_CHANGE))
    noun = NOUNS.get(entity_type or "", _readable(entity_type or "").lower() or "a record")
    return f"{verb} {noun}", kind


#: The kinds of work User activity counts a person's actions by (UEP-124).
WORKS = (("dt", "Drive test"), ("hc", "Health check"), ("acc", "ICT and CRA"),
         ("out", "Files and reports"), ("other", "Other work"))
_WORK_OF = {
    **dict.fromkeys(("DriveTest", "DriveTestEvidence", "Assignment"), "dt"),
    **dict.fromkeys(("HcTask", "HcAssignment", "HcRemediation", "Repair"), "hc"),
    **dict.fromkeys(("AcceptanceSubmission", "AcceptanceCase", "Acceptance", "AcceptanceEvidence",
                     "AcceptanceAuthorityRequest", "SubmissionItem"), "acc"),
}


def work_of(action: str, entity_type: str | None) -> str:
    """The kind of work of one audit row: a file taken out is "out", whatever
    it was about."""
    if VERBS.get(action, ("", ""))[1] == KIND_EXPORT:
        return "out"
    return _WORK_OF.get(entity_type or "", "other")
