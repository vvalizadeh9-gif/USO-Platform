"""Admin module endpoints: CPM import, user management, CPM validation."""
import io
import logging
from datetime import date as date_type, datetime, time, timezone
from pathlib import Path
from typing import Literal

from alembic.script import ScriptDirectory
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import and_, case, func, not_, or_, select, text
from sqlalchemy.orm import Session

from app.core import audit_actions, user_status
from app.core import access
from app.core.access import Feature as F, require_access
from app.core.database import get_db
from app.core.deps import ADMIN, COORDINATOR, REGIONAL
from app.core.passwords import PasswordError, validate_password
from app.core.streaming import disposition
from app.core.security import generate_temporary_password, hash_password
from app.models.access import BackupConfirmation
from app.models.acceptance import AuditLog, CpmChangeRequest, CpmImportBatch
from app.models.auth import PasswordResetRequest
from app.models.health_check import HcRemediation
from app.models.reference import (
    ProblemCategory,
    Province,
    Role,
    User,
)
from app.schemas import (
    AdminPasswordReset,
    AdminPasswordResetResult,
    AuditLogListOut,
    AuditLogOut,
    CpmChangeRequestOut,
    CpmDecisionRequest,
    CpmDecisionsRequest,
    CpmImportSummary,
    CpmWipeRequest,
    CpmWipeResult,
    LastCpmImportOut,
    PasswordResetRequestDecision,
    PasswordResetRequestOut,
    ProblemCategoryAdminOut,
    ProblemCategoryWrite,
    ProvinceAssignmentOut,
    ProvinceAssignmentUpdate,
    SystemHealthOut,
    UserCreate,
    UserOut,
    UserStatusChange,
    UserUpdate,
)
from app.services.action_queues.sla import category_sla_days
from app.services.audit import record_audit
from app.services.cpm_comparison import store as cpm_comparison
from app.services.cpm_import import CpmImportService
from app.services import (
    assignment_owner,
    evidence_store,
    kpi_mapping,
    province_assignment,
    signin_settings,
    system_health,
)
from app.services.data_wipe import (
    REQUIRED_ALL_DATA_PHRASE,
    REQUIRED_CONFIRMATION_PHRASE,
    wipe_all_data,
    wipe_cpm_data,
)

logger = logging.getLogger("uep.admin")

router = APIRouter(prefix="/admin", tags=["admin"])

_ALEMBIC_DIR = str(Path(__file__).resolve().parents[2] / "alembic")


# ---------------- Tab 1: CPM Import ----------------
def read_cpm_upload(file: UploadFile) -> bytes:
    """The bytes of an uploaded CPM workbook, or the 400 that says what is wrong."""
    if not (file.filename or "").lower().endswith((".xlsx", ".xls")):
        raise HTTPException(400, "Only Excel files are accepted")

    # Read with a ceiling. The workbook was once streamed straight to a file
    # with no size limit at all, so the only bound on it was nginx's.
    try:
        content = evidence_store.read_capped(file.file)
    except evidence_store.EvidenceError as exc:
        raise HTTPException(400, str(exc)) from None
    if not content:
        raise HTTPException(400, "The file is empty")
    return content


def cpm_upload(db: Session, file: UploadFile | None, upload: str | None, filename: str | None) -> tuple[bytes, str]:
    """The workbook and its name: sent with this request, or already held from
    the step that recognised it (``upload``), so a large file travels once."""
    if file is not None:
        return read_cpm_upload(file), file.filename
    if not upload or not (filename or "").lower().endswith((".xlsx", ".xls")):
        raise HTTPException(400, "No file was sent")
    try:
        return evidence_store.read_upload(db, upload, ("xlsx", "xls")), evidence_store.safe_filename(filename)
    except evidence_store.FileMissing:
        raise HTTPException(409, "UEP no longer has this file. Choose it again.") from None


def refuse_cpm_file(db: Session, filename: str, exc: Exception) -> HTTPException:
    """A file that is not the workbook it claims to be reached pandas and came
    back as an unhandled 500 with a stack trace -- BadZipFile for anything that
    is not really an .xlsx, or a KeyError for a real workbook without the
    expected sheet. Neither is a server fault; both are "that file is not the
    one we need", and the person who picked it is the one who can fix it."""
    db.rollback()
    # "filename" is a reserved LogRecord attribute; using it raises inside
    # the logger itself, turning a handled 400 back into an unhandled 500.
    logger.warning(
        "CPM import rejected",
        extra={"upload_filename": filename, "error": str(exc)},
    )
    return HTTPException(
        400,
        "That file could not be read as a CPM workbook. Check it is the "
        "monthly CPM Excel file and that it opens correctly.",
    )


@router.post("/cpm/import", response_model=CpmImportSummary)
def import_cpm(
    file: UploadFile | None = File(None),
    upload: str | None = Form(None, max_length=64),
    filename: str | None = Form(None, max_length=255),
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.CPM_IMPORT, "edit")),
):
    """Upload and process a monthly CPM Excel file."""
    content, name = cpm_upload(db, file, upload, filename)
    # Parsed from memory: nothing touches the disk, so the application keeps no
    # state of its own (UEP-20). The original bytes are kept in stored_files,
    # forever, in the import's own transaction.
    service = CpmImportService(db, user_id=user.id)
    try:
        batch = service.import_file(io.BytesIO(content), name, keep=content)
    except Exception as exc:  # noqa: BLE001 -- said in refuse_cpm_file
        raise refuse_cpm_file(db, name, exc) from None
    return batch


@router.get("/cpm/import-history", response_model=list[CpmImportSummary])
def cpm_import_history(
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    _: User = Depends(require_access(F.IMPORT_HISTORY, "view")),
):
    """List past CPM import batches, most recent first, for the history panel."""
    rows = db.execute(
        select(CpmImportBatch, User)
        .outerjoin(User, User.id == CpmImportBatch.imported_by)
        .order_by(CpmImportBatch.created_at.desc())
        .limit(limit)
    ).all()
    sizes = evidence_store.sizes(db, [batch.source_sha256 for batch, _who in rows])
    return [
        CpmImportSummary.model_validate(batch).model_copy(update={
            "imported_by_name": who.full_name if who else None,
            "size_bytes": sizes.get(batch.source_sha256),
        })
        for batch, who in rows
    ]


@router.get("/cpm/imports/{batch_id}/workbook")
def cpm_import_workbook(
    batch_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_access(F.IMPORT_HISTORY, "view")),
) -> Response:
    """The original workbook an import read, kept forever (UEP-20). API only."""
    batch = db.get(CpmImportBatch, batch_id)
    if batch is None or not batch.source_sha256:
        raise HTTPException(404, "Workbook not found")
    try:
        content = evidence_store.read_digest(db, batch.source_sha256)
    except evidence_store.FileMissing:
        raise HTTPException(404, "The stored file is missing") from None
    filename = evidence_store.safe_filename(batch.filename)
    return Response(
        content=content,
        media_type=evidence_store.media_type_for(filename),
        headers={
            "Content-Disposition": disposition(filename),
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'; sandbox",
            "Cache-Control": "private, no-store",
        },
    )


@router.post("/cpm/wipe-data", response_model=CpmWipeResult)
def wipe_cpm_import_data(
    payload: CpmWipeRequest,
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.CPM_IMPORT, "edit")),
):
    """Erase all CPM-imported data (sites, work items, villages, acceptances,
    letters, Mojri tracker statuses, import history, monthly snapshots).
    Users, roles, contractors, provinces, and problem categories are preserved.

    Requires the exact confirmation phrase to guard against accidental calls,
    including direct API calls that bypass the UI's confirmation dialog.
    """
    if payload.confirm != REQUIRED_CONFIRMATION_PHRASE:
        raise HTTPException(
            400,
            f"Confirmation phrase did not match. Expected exactly: "
            f"'{REQUIRED_CONFIRMATION_PHRASE}'",
        )

    deleted = wipe_cpm_data(db)
    total = sum(deleted.values())

    record_audit(
        db,
        user_id=user.id,
        action=audit_actions.DATA_WIPED,
        module="Admin",
        entity_type="CpmDataWipe",
        entity_id=None,
        new_value=deleted,
        reason="Manual CPM data wipe requested from Admin Console",
    )
    db.commit()

    return CpmWipeResult(deleted=deleted, total_deleted=total)


# ---------------- Tab 3: Validate CPM ----------------
@router.get("/cpm/change-requests", response_model=list[CpmChangeRequestOut])
def list_change_requests(
    db: Session = Depends(get_db),
    _: User = Depends(require_access(F.CPM_CHANGE_REQUESTS, "edit")),
):
    """List pending CPM change requests awaiting a decision."""
    return (
        db.query(CpmChangeRequest)
        .filter(CpmChangeRequest.status == "Pending")
        .order_by(CpmChangeRequest.id.desc())
        .all()
    )


@router.get("/cpm/change-requests/count")
def pending_change_request_count(
    db: Session = Depends(get_db),
    _: User = Depends(require_access(F.CPM_CHANGE_REQUESTS, "view")),
):
    """Count of pending CPM change requests, for the Validate CPM badge."""
    count = (
        db.query(CpmChangeRequest)
        .filter(CpmChangeRequest.status == "Pending")
        .count()
    )
    return {"pending": count}


@router.post("/cpm/change-requests/{cr_id}/decide")
def decide_change_request(
    cr_id: int,
    payload: CpmDecisionRequest,
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.CPM_CHANGE_REQUESTS, "edit")),
):
    """Accept / Ignore / Archive a CPM change request.

    Accept applies the new value to the work item; the others just close it.
    """
    _decide_change(db, cr_id, payload.decision, user)
    db.commit()
    return {"status": "ok"}


@router.post("/cpm/change-requests/decide", status_code=204)
def decide_change_requests(
    payload: CpmDecisionsRequest,
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.CPM_CHANGE_REQUESTS, "edit")),
) -> None:
    """Several answers at once (UEP-84): all of them are kept, or none."""
    for item in payload.decisions:
        _decide_change(db, item.id, item.decision, user)
    db.commit()


def _decide_change(db: Session, cr_id: int, decision: str, user: User) -> None:
    # Locked, not just read: the status check and the write that follows it were
    # a read-then-write with nothing between them, so two admins deciding the
    # same request at the same time both passed the check and both applied the
    # change. Harmless for an idempotent field assignment, not for anything
    # cumulative. SQLite ignores the row lock and does not need it -- one
    # writer at a time -- so this is a no-op there and real on PostgreSQL.
    cr = db.execute(
        select(CpmChangeRequest)
        .where(CpmChangeRequest.id == cr_id)
        .with_for_update()
    ).scalar_one_or_none()
    if cr is None:
        raise HTTPException(404, "Change request not found")
    if cr.status != "Pending":
        raise HTTPException(400, "Change request already decided")

    if decision == "Accepted":
        from app.services.cpm_apply import apply_change_request

        apply_change_request(db, cr, user_id=user.id)

    cr.status = decision
    cr.decided_by = user.id
    cr.decided_at = datetime.now(timezone.utc)
    cpm_comparison.answered(db, cr, decision)
    record_audit(
        db, user_id=user.id,
        action=(
            audit_actions.APPROVED if decision == "Accepted"
            else audit_actions.REJECTED
        ),
        module="CPM", entity_type="CpmChangeRequest",
        entity_id=cr.id, new_value={"decision": decision},
    )


@router.post("/wipe-all-data", response_model=CpmWipeResult)
def wipe_all_platform_data(
    payload: CpmWipeRequest,
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.CPM_IMPORT, "edit")),
):
    """Erase the CPM data and everything derived from it (files, notifications,
    snapshots, the audit log). Users, roles, contractors, provinces and other
    settings are kept. For the testing phase; needs its own confirmation phrase.
    """
    if payload.confirm != REQUIRED_ALL_DATA_PHRASE:
        raise HTTPException(
            400,
            f"Confirmation phrase did not match. Expected exactly: '{REQUIRED_ALL_DATA_PHRASE}'",
        )
    deleted = wipe_all_data(db)
    # Written after the erase: the audit log was one of the things erased.
    record_audit(
        db, user_id=user.id, action=audit_actions.DATA_WIPED, module="Admin",
        entity_type="AllDataWipe", entity_id=None, new_value=deleted,
        reason="Manual erase of all data requested from Admin Console",
    )
    db.commit()
    return CpmWipeResult(deleted=deleted, total_deleted=sum(deleted.values()))


# ---------------- Tab 2: User Management ----------------
#
# The whole of what an administrator can do to an account lives in this
# section: create, read, search, edit, move between statuses, reset the
# password, and read that person's history. Deliberately no more than that --
# no public registration, no invitation flow, no self-service role changes.
# This is an internal platform with a few dozen accounts, and every one of them
# is created by someone who knows the person.
#
# What is here is arranged so that more can be added without a redesign. Roles
# are already rows rather than an enum; province access is already a join
# table; statuses come from one module and are validated at the schema edge.
# A permissions table, when it is needed, hangs off Role without touching any
# of this.

def _user_snapshot(user: User) -> dict:
    """The audit-log view of a user row.

    Never includes ``password_hash``. The audit log is readable by every
    administrator and is kept forever; a hash in it is a hash that outlives the
    account, the password, and any reason anyone had to protect it.
    """
    return {
        "username": user.username,
        "first_name": user.first_name,
        "family_name": user.family_name,
        "email": user.email,
        "phone": user.phone,
        "role_id": user.role_id,
        "contractor_id": user.contractor_id,
        "sees_all_provinces": user.sees_all_provinces,
        "status": user.status,
        "province_ids": sorted(p.id for p in user.provinces),
    }


def _changed(before: dict, after: dict) -> dict:
    """Only the keys that actually differ, as ``{key: [old, new]}``.

    An audit entry that stores the whole row twice is technically complete and
    practically unreadable: the reader has to diff two JSON blobs by eye to
    find the one field that moved. Both full snapshots stay in ``old_value``
    and ``new_value``; this is what the summary line is built from.
    """
    return {k: [before.get(k), after.get(k)] for k in after if before.get(k) != after.get(k)}


@router.get("/users", response_model=list[UserOut])
def list_users(
    search: str | None = Query(
        default=None,
        max_length=100,
        description="Matches name, username or email, case-insensitively.",
    ),
    status_filter: str | None = Query(
        default=None,
        alias="status",
        description="Active, Inactive or Suspended.",
    ),
    role_id: int | None = Query(default=None),
    # Bounded, like every other list in this API. A deployment with a few dozen
    # users will never reach the ceiling; a bug that would have selected the
    # whole table now cannot.
    limit: int = Query(default=200, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    _: User = Depends(require_access(F.USERS, "view")),
):
    """List users, optionally searched and filtered.

    Ordered by family name rather than by id, because this is a list a person
    reads to find someone. Insertion order is meaningless to them.
    """
    query = db.query(User)

    if search:
        # ILIKE-equivalent that works on SQLite too: lower() both sides rather
        # than relying on a dialect's case-insensitive operator.
        needle = f"%{search.strip().lower()}%"
        query = query.filter(
            or_(
                func.lower(User.first_name).like(needle),
                func.lower(User.family_name).like(needle),
                func.lower(User.username).like(needle),
                func.lower(User.email).like(needle),
            )
        )
    if status_filter:
        if status_filter not in user_status.USER_STATUSES:
            raise HTTPException(
                400,
                "Unknown status. Expected one of: "
                + ", ".join(user_status.USER_STATUSES),
            )
        query = query.filter(User.status == status_filter)
    if role_id is not None:
        query = query.filter(User.role_id == role_id)

    return (
        query.order_by(User.family_name, User.first_name, User.id)
        .offset(offset)
        .limit(limit)
        .all()
    )


@router.get("/users/{user_id}", response_model=UserOut)
def get_user(
    user_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_access(F.USERS, "view")),
):
    """One user, for the detail view."""
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(404, "User not found")
    return user


@router.post("/users", response_model=UserOut, status_code=201)
def create_user(
    payload: UserCreate,
    db: Session = Depends(get_db),
    admin: User = Depends(require_access(F.USERS, "edit")),
):
    if db.query(User).filter(User.username == payload.username).first():
        raise HTTPException(400, "Username already exists")
    if payload.email and db.query(User).filter(User.email == payload.email).first():
        # Checked here as well as by the unique constraint, so the answer is a
        # sentence naming the problem rather than an IntegrityError surfacing
        # as a 500.
        raise HTTPException(400, "Another account already uses that email address")

    user = User(
        username=payload.username,
        password_hash=hash_password(payload.password),
        first_name=payload.first_name,
        family_name=payload.family_name,
        email=payload.email,
        phone=payload.phone,
        role_id=payload.role_id,
        contractor_id=payload.contractor_id,
        sees_all_provinces=payload.sees_all_provinces,
        status=payload.status,
    )
    db.add(user)
    db.flush()
    _set_provinces(db, user, payload.province_ids, admin)
    db.flush()
    _check_account(db, user)
    record_audit(
        db,
        user_id=admin.id,
        action=audit_actions.USER_CREATED,
        module="Admin",
        entity_type="User",
        entity_id=user.id,
        new_value=_user_snapshot(user),
        reason=f"Created account '{user.username}' for {user.full_name}",
    )
    db.commit()
    db.refresh(user)
    return user


def _other_active_admins(db: Session, user: User) -> int:
    return (
        db.query(User)
        .join(User.role)
        .filter(Role.name == ADMIN, User.id != user.id, User.active)
        .count()
    )


def _guard_status_change(db: Session, user: User, admin: User, new_status: str) -> None:
    """Refuse the status changes that would lock people out.

    Both guards apply to any move away from Active, not only to deactivation:
    suspending the last administrator locks the platform exactly as thoroughly
    as deactivating them, and when this only checked one of the two states the
    other was a way straight past it.
    """
    if user_status.may_sign_in(new_status):
        return
    if user.id == admin.id:
        raise HTTPException(
            400,
            "You cannot change your own account out of Active. Ask another "
            "administrator to do it.",
        )
    if user.role and user.role.name == ADMIN and _other_active_admins(db, user) == 0:
        raise HTTPException(
            400,
            "Cannot remove access from the last administrator. Give another "
            "account the Admin role first.",
        )


def _guard_role_change(db: Session, user: User, new_role_id: int) -> None:
    """Refuse a role change that would leave the platform with no administrator.

    The status guard above was a lock on one door of two. Deactivating the last
    admin was refused; changing that same account's role to Viewer was not, and
    produced exactly the same outcome -- a platform nobody can administer,
    recoverable only with database access.
    """
    if not (user.role and user.role.name == ADMIN):
        return
    new_role = db.get(Role, new_role_id)
    if new_role is not None and new_role.name == ADMIN:
        return  # Admin to Admin is not a change worth guarding.
    if user.active and _other_active_admins(db, user) == 0:
        raise HTTPException(
            400,
            "Cannot change the role of the last administrator. Give another "
            "account the Admin role first.",
        )


def _release_ict_submission_owner(db: Session, user: User, admin: User) -> None:
    """UEP-24 F12: an account that can no longer sign in stops owning the ICT
    submissions. The PM sees "No owner" and can still act, as today."""
    from app.services.submissions import scope as submission_scope

    row = submission_scope.settings(db)
    if row is None or row.owner_user_id != user.id:
        return
    row.owner_user_id = None
    record_audit(
        db, user_id=admin.id, action=audit_actions.UPDATED, module="Submissions",
        entity_type="SubmissionSettings", entity_id=row.id,
        old_value={"owner_user_id": user.id}, new_value={"owner_user_id": None},
        reason=f"Owner {user.username} no longer has access",
    )


def apply_status(
    db: Session, user: User, admin: User, new_status: str, reason: str | None
) -> bool:
    """Move a user between statuses, recording who did it. Returns False if unchanged.

    Shared by the general update, the dedicated status route and the legacy
    DELETE, because all three do exactly this and any difference between them
    would be a difference in what the guards catch.
    """
    previous = user.status
    if previous == new_status:
        return False

    _guard_status_change(db, user, admin, new_status)

    user.status = new_status
    if user_status.may_sign_in(new_status):
        # A live account must not carry a stale "suspended by X on Y". The
        # history of the moves lives in the audit log, which is the right place
        # for it -- these two columns only ever answer "and now?".
        user.status_changed_at = None
        user.status_changed_by = None
    else:
        user.status_changed_at = datetime.now(timezone.utc)
        user.status_changed_by = admin.id
        _release_ict_submission_owner(db, user, admin)
        assignment_owner.release(db, user, admin)
        # Losing the right to sign in should end the sessions already open, not
        # take effect whenever the current token happens to expire. The
        # get_current_user check catches this too, on the next request; bumping
        # the version is what makes it unambiguous.
        user.token_version += 1

    record_audit(
        db,
        user_id=admin.id,
        action=audit_actions.status_change_action(new_status, previous),
        module="Admin",
        entity_type="User",
        entity_id=user.id,
        old_value={"status": previous},
        new_value={"status": new_status},
        reason=reason or f"Status changed from {previous} to {new_status}",
    )
    return True


@router.patch("/users/{user_id}", response_model=UserOut)
def update_user(
    user_id: int,
    payload: UserUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(require_access(F.USERS, "edit")),
):
    """Edit a user's details, and optionally their status.

    Passwords are not settable here any more -- see
    ``POST /users/{id}/reset-password``. Folding a credential reset into the
    same call as "correct the spelling of their surname" made the two
    indistinguishable in the audit log afterwards, which is exactly the
    distinction anyone reading it later needs.
    """
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(404, "User not found")

    before = _user_snapshot(user)

    if payload.first_name is not None:
        user.first_name = payload.first_name
    if payload.family_name is not None:
        user.family_name = payload.family_name
    if "email" in payload.model_fields_set:
        # None is a meaningful value here -- clearing an address someone no
        # longer has -- so this checks whether the field was sent rather than
        # whether it is set, the same way contractor_id does below.
        if payload.email:
            clash = (
                db.query(User)
                .filter(User.email == payload.email, User.id != user.id)
                .first()
            )
            if clash is not None:
                raise HTTPException(
                    400, "Another account already uses that email address"
                )
        user.email = payload.email
    if "phone" in payload.model_fields_set:
        user.phone = payload.phone
    if payload.role_id is not None and payload.role_id != user.role_id:
        _guard_role_change(db, user, payload.role_id)
        if user.role.name == COORDINATOR:
            province_assignment.set_person(db, user, [], admin)
            assignment_owner.release(db, user, admin)
        user.role_id = payload.role_id
        db.flush()
        db.refresh(user, ["role"])
        # A different role is a different set of permissions, and tokens carry
        # the role they were minted with. Re-issue rather than let a session
        # keep acting under the old one.
        user.token_version += 1
    # contractor_id needs special handling: None is a valid value here
    # (clearing the contractor when a user's role changes away from
    # Contractor). "is not None" would silently ignore that clear, so we
    # check whether the field was explicitly sent instead.
    if "contractor_id" in payload.model_fields_set:
        user.contractor_id = payload.contractor_id
    if payload.sees_all_provinces is not None:
        user.sees_all_provinces = payload.sees_all_provinces
    if payload.province_ids is not None:
        _set_provinces(db, user, payload.province_ids, admin)
    if {"role_id", "contractor_id", "province_ids", "sees_all_provinces"} & payload.model_fields_set:
        db.flush()
        _check_account(db, user)

    # Applied last, and through the shared helper, so the guards that protect
    # the last administrator run whichever route the change came in by.
    status_moved = False
    if payload.status is not None:
        status_moved = apply_status(
            db, user, admin, payload.status, payload.status_reason
        )

    db.flush()
    after = _user_snapshot(user)
    changes = _changed(before, after)
    # A status-only edit has already been recorded, with the verb that names
    # what happened. A second "user updated" entry beside it would say less and
    # take up the same space.
    if changes and not (status_moved and set(changes) <= {"status"}):
        record_audit(
            db,
            user_id=admin.id,
            action=(
                audit_actions.USER_ROLE_CHANGED
                if "role_id" in changes
                else audit_actions.USER_UPDATED
            ),
            module="Admin",
            entity_type="User",
            entity_id=user.id,
            old_value=before,
            new_value=after,
            # The field names, so the log line says what was touched without
            # anyone having to open the before/after values to find out.
            reason=f"Updated {user.username}: " + ", ".join(sorted(changes)),
        )
    db.commit()
    db.refresh(user)
    return user


@router.post("/users/{user_id}/status", response_model=UserOut)
def change_user_status(
    user_id: int,
    payload: UserStatusChange,
    db: Session = Depends(get_db),
    admin: User = Depends(require_access(F.USERS, "edit")),
):
    """Activate, deactivate or suspend an account.

    A route of its own rather than a corner of the general update, because it
    is the operation an administrator most often comes here to perform and the
    one whose audit entry needs to be unmistakable. Nothing is deleted: see
    ``core/user_status.py``.
    """
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(404, "User not found")

    apply_status(db, user, admin, payload.status, payload.reason)
    db.commit()
    db.refresh(user)
    return user


@router.post("/users/{user_id}/reset-password", response_model=AdminPasswordResetResult)
def reset_user_password(
    user_id: int,
    payload: AdminPasswordReset,
    db: Session = Depends(get_db),
    admin: User = Depends(require_access(F.USERS, "edit")),
):
    """Set a temporary password on someone else's account.

    The response carries the new password in clear text, once. That is not a
    leak -- it is the only form in which it will ever exist, since what gets
    stored is an Argon2id hash and nothing can reverse it. An administrator who
    loses it before handing it over does another reset.

    Three things happen alongside it, and each matters:

    * ``must_change_password`` is set, so the account can do nothing but
      replace the credential two people now know.
    * ``token_version`` is bumped, which ends every session the account
      currently has. Resetting a password is the standard response to a
      compromised account, and until that line existed it left the attacker's
      token working for another eight hours.
    * Any pending reset request from this person is closed, so the queue in the
      console reflects what has actually been dealt with.
    """
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(404, "User not found")

    if payload.password is not None:
        # The schema ran the shared policy; this adds the one check it could
        # not, because the target's username is not in that payload.
        try:
            validate_password(payload.password, username=user.username)
        except PasswordError as exc:
            raise HTTPException(400, str(exc)) from None
        new_password = payload.password
    else:
        new_password = generate_temporary_password()

    user.password_hash = hash_password(new_password)
    user.must_change_password = True
    user.token_version += 1

    pending = (
        db.query(PasswordResetRequest)
        .filter(
            PasswordResetRequest.user_id == user.id,
            PasswordResetRequest.status == "Pending",
        )
        .all()
    )
    for req in pending:
        req.status = "Completed"
        req.handled_at = datetime.now(timezone.utc)
        req.handled_by = admin.id

    record_audit(
        db,
        user_id=admin.id,
        action=audit_actions.PASSWORD_RESET,
        module="Admin",
        entity_type="User",
        entity_id=user.id,
        # The fact of the reset, never the value. ``generated`` distinguishes
        # the server's random password from one the administrator chose, which
        # is the difference worth being able to see later.
        new_value={
            "username": user.username,
            "generated": payload.password is None,
            "closed_requests": len(pending),
        },
        reason=payload.reason or f"Password reset by {admin.username}",
    )
    db.commit()

    return AdminPasswordResetResult(
        username=user.username, temporary_password=new_password
    )


@router.get("/users/{user_id}/audit-logs", response_model=AuditLogListOut)
def user_audit_history(
    user_id: int,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    _: User = Depends(require_access(F.USERS, "view")),
):
    """Everything this person did, and everything done to their account.

    Both halves, deliberately. ``user_id`` on an audit row is the actor, so
    filtering on it alone would show what someone did and hide the fact that
    an administrator suspended them -- which is the half a reviewer opening
    this screen is most often looking for. The second clause picks up entries
    where this account is the *subject* instead.
    """
    if db.get(User, user_id) is None:
        raise HTTPException(404, "User not found")

    query = db.query(AuditLog).filter(
        or_(
            AuditLog.user_id == user_id,
            (AuditLog.entity_type == "User") & (AuditLog.entity_id == user_id),
        )
    )
    return _audit_page(db, query, limit=limit, offset=offset)


@router.delete("/users/{user_id}")
def delete_user(
    user_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(require_access(F.USERS, "edit")),
):
    """Deactivate a user. The row is kept.

    This endpoint used to call ``db.delete(user)``. It no longer removes
    anything, because user rows are referenced by ``audit_logs.user_id``,
    ``hc_tasks.reviewed_by``, ``work_items.coordinator_reviewed_by`` and
    ``work_items.pm_reviewed_by``. Deleting a reviewer turned every health check
    they had signed off into one reviewed by nobody -- the accountability trail
    went anonymous exactly where it mattered most. Over a ten-year platform,
    staff turnover guarantees that happens.

    Kept as an alias for ``POST /users/{id}/status`` with Inactive, which is
    what it now does. The verb is the wrong one for what happens, and the route
    that says what it means is the one to prefer; this exists so that an
    older client, or anyone reaching for the obvious REST verb, gets the safe
    behaviour rather than a 405.

    Province assignments are deliberately left in place, so reactivating
    restores the person's original access rather than silently giving them none.
    """
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(404, "User not found")

    username = user.username
    # ``apply_status`` is a no-op when the status already matches, which keeps
    # the audit trail pointing at whoever actually did the deactivation rather
    # than moving the timestamp on every repeat call.
    apply_status(db, user, admin, user_status.INACTIVE, "Deactivated by administrator")
    db.commit()
    return {"status": "ok", "deactivated": username}


# ---------------- Password reset requests ----------------
@router.get("/password-reset-requests", response_model=list[PasswordResetRequestOut])
def list_password_reset_requests(
    status_filter: str = Query(default="Pending", alias="status"),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    _: User = Depends(require_access(F.USERS, "view")),
):
    """People who said, from the sign-in page, that they cannot get in.

    Defaults to Pending, because that is the only list anybody opens this for.
    """
    rows = (
        db.query(PasswordResetRequest)
        .filter(PasswordResetRequest.status == status_filter)
        .order_by(PasswordResetRequest.requested_at.desc())
        .limit(limit)
        .all()
    )
    users = {
        u.id: u
        for u in db.query(User)
        .filter(User.id.in_({r.user_id for r in rows if r.user_id}))
        .all()
    } if rows else {}

    return [
        PasswordResetRequestOut(
            id=r.id,
            submitted_identifier=r.submitted_identifier,
            user_id=r.user_id,
            user_full_name=users[r.user_id].full_name if r.user_id in users else None,
            username=users[r.user_id].username if r.user_id in users else None,
            requested_at=r.requested_at,
            requested_ip=r.requested_ip,
            status=r.status,
            handled_at=r.handled_at,
            handled_by=r.handled_by,
        )
        for r in rows
    ]


@router.post("/password-reset-requests/{request_id}/dismiss")
def dismiss_password_reset_request(
    request_id: int,
    payload: PasswordResetRequestDecision,
    db: Session = Depends(get_db),
    admin: User = Depends(require_access(F.USERS, "edit")),
):
    """Close a request without resetting anything.

    The right answer to a request naming an account nobody recognises, or one
    the person has since resolved themselves. Actioning a request is the reset
    route above, which closes it as a side effect.
    """
    req = db.get(PasswordResetRequest, request_id)
    if req is None:
        raise HTTPException(404, "Request not found")
    if req.status != "Pending":
        raise HTTPException(400, "That request has already been dealt with")

    req.status = "Dismissed"
    req.handled_at = datetime.now(timezone.utc)
    req.handled_by = admin.id
    record_audit(
        db,
        user_id=admin.id,
        action=audit_actions.UPDATED,
        module="Admin",
        entity_type="PasswordResetRequest",
        entity_id=req.id,
        new_value={"status": "Dismissed"},
        reason=payload.reason or "Password reset request dismissed",
    )
    db.commit()
    return {"status": "ok"}


# ---------------- Admin Dashboard ----------------
# ---------------- Problem categories: the remediation routing table ----------
#
# A category is a row that says: this kind of failure belongs to that team, and
# they have this many days. The remediation loop reads it to decide whose queue
# a failed health check lands in, which makes it the one piece of workflow
# configuration that genuinely changes with the business rather than with the
# code.
#
# It was always meant to be editable -- ``owner_role_id`` and ``sla_days`` are
# columns, permission checks ask ``Role.is_category_owner`` rather than
# comparing against a list of names, and the seeding deliberately only fills in
# what is missing so an administrator's choices survive a restart. The
# documentation said an Admin could add a category and point it at a role. The
# API to do it was never written, so the only way was a code change and a
# deploy.
def _category_row(category: ProblemCategory, counts: dict) -> dict:
    open_count, total_count = counts.get(category.id, (0, 0))
    return {
        "id": category.id,
        "name": category.name,
        "active": category.active,
        "owner_role_id": category.owner_role_id,
        "owner_role_name": (
            category.owner_role.name if category.owner_role else None
        ),
        # Read-only here: set on Admin > SLA policies (UEP-15).
        "sla_days": category_sla_days(category),
        "open_fixes": open_count,
        "total_fixes": total_count,
    }


def _fix_counts(db: Session) -> dict[int, tuple[int, int]]:
    """Open and lifetime fix counts per category, in one query.

    Shown beside every row because re-pointing a category at another role, or
    deactivating it, is a decision about work in flight -- and the number of
    fixes riding on it is what makes that decision answerable.
    """
    rows = db.execute(
        select(
            HcRemediation.problem_category_id,
            func.count(HcRemediation.id),
            func.sum(
                case((HcRemediation.closed_at.is_(None), 1), else_=0)
            ),
        ).group_by(HcRemediation.problem_category_id)
    ).all()
    return {
        category_id: (int(open_count or 0), int(total or 0))
        for category_id, total, open_count in rows
    }


def _load_category(db: Session, category_id: int) -> ProblemCategory:
    category = db.get(ProblemCategory, category_id)
    if category is None:
        raise HTTPException(404, "Problem category not found")
    return category


def _assert_owner_role(db: Session, role_id: int | None) -> None:
    """A category may only be owned by a role flagged as a category owner.

    Pointing one at, say, Contractor would open fixes into a queue that role's
    screens do not have and its permissions do not reach -- the work would
    simply never be seen. Refusing here is the difference between a
    configuration mistake and a silently lost site.
    """
    if role_id is None:
        return
    role = db.get(Role, role_id)
    if role is None:
        raise HTTPException(400, "That role does not exist")
    if not role.is_category_owner:
        raise HTTPException(
            400,
            f"{role.name} is not a problem-category owner role, so fixes "
            "routed to it would appear in nobody's queue.",
        )


@router.get("/problem-categories", response_model=list[ProblemCategoryAdminOut])
def list_problem_categories(
    db: Session = Depends(get_db),
    _: User = Depends(require_access(F.PROBLEM_CATEGORIES, "view")),
):
    """Every category, active or not, with its routing and current load."""
    categories = (
        db.query(ProblemCategory).order_by(ProblemCategory.name).all()
    )
    counts = _fix_counts(db)
    return [_category_row(c, counts) for c in categories]


@router.post(
    "/problem-categories", response_model=ProblemCategoryAdminOut, status_code=201
)
def create_problem_category(
    payload: ProblemCategoryWrite,
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.PROBLEM_CATEGORIES, "edit")),
):
    """Add a category. Its owning role's Fix Queue appears with no release."""
    name = (payload.name or "").strip()
    if not name:
        raise HTTPException(400, "A category needs a name")
    if db.query(ProblemCategory).filter(ProblemCategory.name == name).first():
        raise HTTPException(409, f'A category called "{name}" already exists')
    _assert_owner_role(db, payload.owner_role_id)

    category = ProblemCategory(
        name=name,
        owner_role_id=payload.owner_role_id,
        # The starting value of its SLA policies row; changed there after.
        sla_days=payload.sla_days or 7,
        active=True if payload.active is None else payload.active,
    )
    db.add(category)
    db.flush()
    record_audit(
        db, user_id=user.id, action=audit_actions.CREATED,
        module="HealthCheck", entity_type="ProblemCategory",
        entity_id=category.id,
        new_value={
            "name": category.name,
            "owner_role_id": category.owner_role_id,
            "sla_days": category.sla_days,
        },
    )
    db.commit()
    db.refresh(category)
    return _category_row(category, _fix_counts(db))


@router.patch(
    "/problem-categories/{category_id}", response_model=ProblemCategoryAdminOut
)
def update_problem_category(
    category_id: int,
    payload: ProblemCategoryWrite,
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.PROBLEM_CATEGORIES, "edit")),
):
    """Rename a category, re-point it at another role, or change its SLA.

    Renaming is safe and is the intended way to change a category's wording:
    the row keeps its id, so every open fix and every historical round that
    points at it keeps pointing at it. Deleting is not offered at all, for the
    same reason -- there is no version of removing a category that does not
    also remove the record of the work done under it. Deactivating takes it out
    of the pickers and leaves the history intact.

    Re-pointing affects only fixes opened *afterwards*.
    ``hc_remediations.owner_role_id`` is copied from the category when the fix
    is created precisely so that a later change of ownership cannot silently
    reassign work someone is already doing.
    """
    category = _load_category(db, category_id)
    before = {
        "name": category.name,
        "owner_role_id": category.owner_role_id,
        "sla_days": category.sla_days,
        "active": category.active,
    }

    if payload.name is not None:
        name = payload.name.strip()
        if not name:
            raise HTTPException(400, "A category needs a name")
        clash = (
            db.query(ProblemCategory)
            .filter(ProblemCategory.name == name, ProblemCategory.id != category.id)
            .first()
        )
        if clash is not None:
            raise HTTPException(409, f'A category called "{name}" already exists')
        category.name = name

    if payload.owner_role_id is not None:
        _assert_owner_role(db, payload.owner_role_id)
        category.owner_role_id = payload.owner_role_id

    if payload.sla_days is not None and payload.sla_days != category_sla_days(category):
        raise HTTPException(422, "A category's SLA is set in SLA policies")

    if payload.active is not None:
        if not payload.active:
            open_fixes = (
                db.query(HcRemediation)
                .filter(
                    HcRemediation.problem_category_id == category.id,
                    HcRemediation.closed_at.is_(None),
                )
                .count()
            )
            if open_fixes:
                raise HTTPException(
                    409,
                    f"{open_fixes} fix(es) are still open against this "
                    "category. Close or re-route them before deactivating it, "
                    "or they will sit in a queue nobody is looking at.",
                )
        category.active = payload.active

    db.flush()
    record_audit(
        db, user_id=user.id, action=audit_actions.UPDATED,
        module="HealthCheck", entity_type="ProblemCategory",
        entity_id=category.id, old_value=before,
        new_value={
            "name": category.name,
            "owner_role_id": category.owner_role_id,
            "sla_days": category.sla_days,
            "active": category.active,
        },
    )
    db.commit()
    db.refresh(category)
    return _category_row(category, _fix_counts(db))


def _province_assignment_row(province: Province) -> dict:
    return {
        "id": province.id,
        "name": province.name,
        "coordinator_user_id": province.coordinator_user_id,
        "coordinator_name": province.coordinator.full_name if province.coordinator else None,
        "regional_manager_user_id": province.regional_manager_user_id,
        "regional_manager_name": (
            province.regional_manager.full_name if province.regional_manager else None
        ),
    }


@router.get("/provinces", response_model=list[ProvinceAssignmentOut])
def list_province_assignments(
    db: Session = Depends(get_db),
    _: User = Depends(require_access(F.PROVINCES, "view")),
):
    """Every canonical province, with its current coordinator/RM assignment.

    Backs the Province Assignments screen — the one place these are set, and
    the fact every coordinator/regional-manager filter elsewhere in the
    platform reads back.
    """
    from app.services.cpm_columns import CANONICAL_PROVINCE_BY_NORM, normalize_persian

    provinces = db.query(Province).order_by(Province.name).all()
    return [
        _province_assignment_row(p)
        for p in provinces
        if normalize_persian(p.name) in CANONICAL_PROVINCE_BY_NORM
    ]


@router.put(
    "/provinces/{province_id}/assignment", response_model=ProvinceAssignmentOut
)
def set_province_assignment(
    province_id: int,
    payload: ProvinceAssignmentUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.PROVINCES, "edit")),
):
    """Assign (or clear) this province's regional manager.

    Every filter that reads ``Province.regional_manager_user_id`` elsewhere
    trusts that whoever is named here actually holds that role — so a
    mismatched pick is refused here, once, rather than silently producing an
    empty result on some report far from where the mistake was made.

    The coordinator is no longer set here (UEP-17): it is given on
    Admin > Province assignments. The payload still carries it, and
    any value other than the province's current coordinator is a 422.
    """
    province = db.get(Province, province_id)
    if province is None:
        raise HTTPException(404, "No such province")
    if payload.coordinator_user_id != province.coordinator_user_id:
        raise HTTPException(422, province_assignment.SET_ELSEWHERE)

    before = {
        "coordinator_user_id": province.coordinator_user_id,
        "regional_manager_user_id": province.regional_manager_user_id,
    }

    def _resolve(user_id: int | None, role_name: str, label: str) -> int | None:
        if user_id is None:
            return None
        candidate = db.get(User, user_id)
        if candidate is None or candidate.role.name != role_name:
            raise HTTPException(422, f"That user is not a {label}")
        return user_id

    province.regional_manager_user_id = _resolve(
        payload.regional_manager_user_id, REGIONAL, "Regional Manager"
    )

    db.flush()
    record_audit(
        db, user_id=user.id, action=audit_actions.UPDATED,
        module="Reference", entity_type="ProvinceAssignment",
        entity_id=province.id, old_value=before,
        new_value={
            "coordinator_user_id": province.coordinator_user_id,
            "regional_manager_user_id": province.regional_manager_user_id,
        },
    )
    db.commit()
    db.refresh(province)
    return _province_assignment_row(province)


@router.get("/system-health", response_model=SystemHealthOut)
def system_health_view(
    db: Session = Depends(get_db),
    viewer: User = Depends(require_access(F.SYSTEM_HEALTH, "view")),
):
    """DB reachability, migration state and CPM import freshness (the Overview
    widget), plus the System health page's blocks (UEP-25)."""
    try:
        db.execute(select(1))
        db_status = "ok"
    except Exception:
        db.rollback()
        db_status = "error"

    try:
        current_revision = db.execute(
            text("SELECT version_num FROM alembic_version")
        ).scalar()
    except Exception:
        db.rollback()
        current_revision = None

    head_revision = ScriptDirectory(_ALEMBIC_DIR).get_current_head()

    last_batch = (
        db.query(CpmImportBatch)
        .order_by(CpmImportBatch.created_at.desc())
        .first()
    )
    last_cpm_import = None
    if last_batch is not None:
        importer = (
            db.get(User, last_batch.imported_by)
            if last_batch.imported_by is not None
            else None
        )
        last_cpm_import = LastCpmImportOut(
            filename=last_batch.filename,
            imported_by=importer.full_name if importer else None,
            created_at=last_batch.created_at,
            total_rows=last_batch.total_rows,
            new_count=last_batch.new_count,
            changed_count=last_batch.changed_count,
        )

    pending_change_requests_count = (
        db.query(CpmChangeRequest).filter(CpmChangeRequest.status == "Pending").count()
    )

    blocks = system_health.full(
        db, include_usage=access.has(viewer, F.SYSTEM_HEALTH, "edit", db)
    )
    return SystemHealthOut(
        db_status=db_status,
        alembic_current_revision=current_revision,
        alembic_head_revision=head_revision,
        alembic_mismatch=current_revision != head_revision,
        last_cpm_import=last_cpm_import,
        pending_change_requests_count=pending_change_requests_count,
        **blocks,
    )


@router.get("/system-health/history")
def system_health_history(
    days: int = Query(90, ge=1, le=730),
    db: Session = Depends(get_db),
    viewer: User = Depends(require_access(F.SYSTEM_HEALTH, "view")),
) -> list[dict]:
    """The daily snapshots behind the 90-day charts. Usage figures are
    Admin-only, as on the page."""
    rows = system_health.history(db, days)
    if not access.has(viewer, F.SYSTEM_HEALTH, "edit", db):
        for r in rows:
            r.pop("active_users"), r.pop("failed_logins"), r.pop("errors")
    return rows


class BackupConfirmationIn(BaseModel):
    date: date_type
    note: str | None = Field(default=None, max_length=500)


@router.put("/system-health/backup-confirmation")
def confirm_backup(
    body: BackupConfirmationIn,
    db: Session = Depends(get_db),
    admin: User = Depends(require_access(F.SYSTEM_HEALTH, "edit")),
) -> dict:
    """Admin records the last backup the database team confirmed. UEP cannot
    see their backups, so a person says when one was confirmed."""
    if body.date > datetime.now(timezone.utc).date():
        raise HTTPException(422, "The backup date can't be in the future.")
    row = BackupConfirmation(confirmed_on=body.date, note=(body.note or "").strip() or None,
                             entered_by=admin.id)
    db.add(row)
    db.flush()
    record_audit(
        db, user_id=admin.id, action=audit_actions.BACKUP_CONFIRMED, module="Admin",
        entity_type="BackupConfirmation", entity_id=row.id,
        new_value={"confirmed_on": body.date.isoformat(), "note": row.note},
        reason=f"Last backup confirmed {body.date.isoformat()}",
    )
    db.commit()
    system_health.clear_cache()
    return system_health.backups_block(db)


def _audit_page(
    db: Session, query, *, limit: int, offset: int
) -> AuditLogListOut:
    """Count, page and resolve one filtered audit query.

    Shared by the whole-log endpoint and the per-user history, so the two
    cannot drift into presenting the same rows differently. The name lookup is
    one query for the page rather than one per row -- an audit page is the
    place where an N+1 is most likely to go unnoticed and least affordable,
    since this is the fastest-growing table in the platform.
    """
    total_count = query.count()
    rows = query.order_by(AuditLog.id.desc()).offset(offset).limit(limit).all()

    user_ids = {r.user_id for r in rows if r.user_id is not None}
    users_by_id = {}
    if user_ids:
        users_by_id = {
            u.id: u for u in db.query(User).filter(User.id.in_(user_ids)).all()
        }

    items = [
        AuditLogOut(
            id=r.id,
            user_id=r.user_id,
            user_full_name=(
                users_by_id[r.user_id].full_name if r.user_id in users_by_id else None
            ),
            username=(
                users_by_id[r.user_id].username if r.user_id in users_by_id else None
            ),
            action=r.action,
            module=r.module,
            entity_type=r.entity_type,
            entity_id=r.entity_id,
            created_at=r.created_at,
            old_value=r.old_value,
            new_value=r.new_value,
            reason=r.reason,
            ip_address=r.ip_address,
            result=r.result,
        )
        for r in rows
    ]
    return AuditLogListOut(total_count=total_count, items=items)


def _log_kinds() -> dict:
    """The History's five kinds (UEP-84). Every entry has exactly one, so the
    first that fits is it and Work is all the rest."""
    signin = AuditLog.module == "Auth"
    people = or_(
        AuditLog.module == "Access",
        AuditLog.entity_type.in_(("User", "PasswordResetRequest", "ProvinceCoordinator", "UnknownSignIn")),
    )
    data = or_(
        AuditLog.module.in_(("CPM", "mojri")),
        AuditLog.entity_type.in_(("CpmDataWipe", "AllDataWipe")),
        AuditLog.action.like("data_import.%"),
    )
    settings = func.lower(AuditLog.module).in_(("admin", "reference"))
    earlier: list = []
    kinds = {}
    for name, rule in (("signin", signin), ("people", people), ("data", data), ("settings", settings)):
        kinds[name] = and_(rule, *(not_(e) for e in earlier))
        earlier.append(rule)
    kinds["work"] = and_(*(not_(e) for e in earlier))
    return kinds


@router.get("/audit-logs", response_model=AuditLogListOut)
def list_audit_logs(
    # Bounded, unlike before. audit_logs is the table that grows fastest over a
    # ten-year deployment, and it was the one endpoint that would hand back as
    # much of it as a single request asked for.
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    kind: Literal["signin", "people", "data", "settings", "work"] | None = None,
    action: str | None = None,
    module: str | None = None,
    entity_type: str | None = None,
    entity_id: int | None = None,
    user_id: int | None = None,
    result: str | None = None,
    search: str | None = Query(default=None, max_length=200),
    date_from: date_type | None = None,
    date_to: date_type | None = None,
    db: Session = Depends(get_db),
    _: User = Depends(require_access(F.AUDIT_LOG, "view")),
):
    """Paginated, filterable view of the append-only audit log.

    Read-only, and there is no companion route that is not: nothing in this API
    updates or deletes an audit row, for any role. A record that the platform
    can revise on request is not evidence of anything.
    """
    query = db.query(AuditLog)
    if kind is not None:
        query = query.filter(_log_kinds()[kind])
    if action is not None:
        query = query.filter(AuditLog.action == action)
    if module is not None:
        query = query.filter(AuditLog.module == module)
    if entity_type is not None:
        query = query.filter(AuditLog.entity_type == entity_type)
    if entity_id is not None:
        query = query.filter(AuditLog.entity_id == entity_id)
    if user_id is not None:
        query = query.filter(AuditLog.user_id == user_id)
    if result is not None:
        query = query.filter(AuditLog.result == result)
    if search:
        # Over the free-text reason and the person who did it. The before/after
        # values are JSON and searching them portably would mean a different
        # query per dialect -- the structured filters above find those.
        needle = f"%{search.strip().lower()}%"
        by_name = select(User.id).where(or_(
            func.lower(User.first_name + " " + User.family_name).like(needle),
            func.lower(User.username).like(needle),
        ))
        query = query.filter(or_(func.lower(AuditLog.reason).like(needle), AuditLog.user_id.in_(by_name)))
    if date_from is not None:
        query = query.filter(
            AuditLog.created_at >= datetime.combine(date_from, time.min, tzinfo=timezone.utc)
        )
    if date_to is not None:
        query = query.filter(
            AuditLog.created_at <= datetime.combine(date_to, time.max, tzinfo=timezone.utc)
        )

    return _audit_page(db, query, limit=limit, offset=offset)


def _check_account(db: Session, user: User) -> None:
    """UEP-24 F11/F12: no account that cannot work. A contractor needs its
    company; a coordinator needs a region or province; a regional manager
    needs its provinces, and is then linked to them in the province mapping."""
    role = db.get(Role, user.role_id)
    name = role.name if role else None
    # UEP-25: the data-area field follows the role's data_scope_type, so a new
    # role (CPO, say) asks for -- and requires -- the same field as the built-in
    # role it was copied from.
    scope = role.data_scope_type if role else "none"
    if scope == "contractor" and user.contractor_id is None:
        raise HTTPException(422, "Choose the contractor company for this account.")
    if scope == "cra_regions" and not (user.provinces or user.sees_all_provinces):
        raise HTTPException(422, "Give this account at least one province.")
    if scope == "provinces" and not (user.provinces or user.sees_all_provinces):
        who = "regional manager" if name == REGIONAL else "account"
        raise HTTPException(422, f"Choose the provinces this {who} covers.")
    if name == REGIONAL and user.provinces:
        kpi_mapping.link_regional_manager(db, user, user.provinces)


def _set_provinces(db: Session, user: User, province_ids: list[int], actor: User) -> None:
    """Replace the user's provinces with the given list. A coordinator's go
    through ``province_assignment``: a province has one coordinator."""
    if user.role.name == COORDINATOR and not user.sees_all_provinces:
        try:
            province_assignment.set_person(db, user, province_ids, actor)
        except province_assignment.AssignmentError as exc:
            raise HTTPException(422, str(exc)) from exc
        return
    user.provinces = db.query(Province).filter(Province.id.in_(province_ids)).all() if province_ids else []


# ---------------- Sign-in page (UEP-26) ----------------
class SignInSettingsIn(BaseModel):
    """What Admin > Sign-in page saves. Lengths, the email, the notice text and
    its window are checked in services/signin_settings with the page's own
    sentences; the caps here only bound the request."""

    support_name: str | None = Field(None, max_length=1000)
    support_hours: str | None = Field(None, max_length=1000)
    support_email: str | None = Field(None, max_length=1000)
    support_phone: str | None = Field(None, max_length=1000)
    notice_enabled: bool = False
    notice_text: str | None = Field(None, max_length=1000)
    notice_from: datetime | None = None
    notice_to: datetime | None = None


@router.get("/signin-settings")
def get_signin_settings_admin(
    db: Session = Depends(get_db),
    _: User = Depends(require_access(F.SIGNIN_SETTINGS, "view")),
) -> dict:
    """The full sign-in settings row, with who saved it last."""
    row = signin_settings.get_row(db)
    db.commit()
    return signin_settings.admin_view(row)


@router.put("/signin-settings")
def put_signin_settings(
    body: SignInSettingsIn,
    db: Session = Depends(get_db),
    admin: User = Depends(require_access(F.SIGNIN_SETTINGS, "edit")),
) -> dict:
    """Save the support contact and the notice; audited before -> after."""
    try:
        row, before, after = signin_settings.save(
            db, signin_settings.SettingsInput(**body.model_dump()), admin.id
        )
    except signin_settings.InvalidSettings as exc:
        db.rollback()
        raise HTTPException(422, str(exc)) from exc
    record_audit(
        db,
        user_id=admin.id,
        action=audit_actions.SIGNIN_SETTINGS_CHANGED,
        module="Admin",
        entity_type="SignInSettings",
        entity_id=row.id,
        old_value=before,
        new_value=after,
    )
    db.commit()
    db.refresh(row)
    return signin_settings.admin_view(row)
