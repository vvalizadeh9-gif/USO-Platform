"""Pydantic schemas (request/response contracts)."""
from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.core.user_status import USER_STATUSES
from app.schemas.my_work import CpmFacts, SideDetailOut
# The PIP bounds are defined once, in the service that enforces them, and
# imported here so the request schema and the rule cannot disagree.
from app.services.monthly_plan import (
    MAX_COMMITTED_COUNT,
    MAX_RETURN_COMMENT,
    MAX_REVISION_COMMENT,
    MAX_SHAMSI_YEAR,
    MIN_SHAMSI_YEAR,
)

#: The PIP streams and the revision reasons, as request types. The same
#: values as ``models/monthly_plan.PLAN_STREAMS`` / ``REVISION_REASONS``, which
#: the service checks again for callers that do not come through a schema.
PlanStream = Literal["DT", "ACCEPTANCE", "ICT", "CRA"]
RevisionReason = Literal["SITES_BLOCKED", "SCOPE_CHANGE", "PERMITS", "OTHER"]


class ORMModel(BaseModel):
    """Base for schemas read from ORM objects."""

    model_config = ConfigDict(from_attributes=True)


#: The closed set of account statuses, as a type. Built from the tuple in
#: ``core/user_status.py`` rather than written out again, so the schema and the
#: model cannot disagree about what a valid status is -- a typo becomes a 422
#: naming the field instead of a row nobody can sign in as.
UserStatusLiteral = Literal[USER_STATUSES]  # type: ignore[valid-type]


class EmailStr(str):
    """An email address, validated for shape and normalised to lower case.

    Hand-rolled rather than pulled from ``email-validator``: that package
    resolves MX records by default and carries an IDNA dependency tree, and
    this platform runs on a server with no route to the public internet. What
    is actually needed here is to catch a typo in an admin form -- an address
    is a way to reach a colleague, not a credential and not something the
    application ever sends to.
    """

    @classmethod
    def __get_pydantic_core_schema__(cls, source, handler):
        from pydantic_core import core_schema

        return core_schema.no_info_after_validator_function(
            cls._validate,
            core_schema.str_schema(strip_whitespace=True, max_length=255),
        )

    @staticmethod
    def _validate(value: str) -> str:
        # Deliberately permissive: one @, something either side, a dot in the
        # domain, no spaces. Anything stricter starts rejecting addresses that
        # genuinely work, which is a worse failure than accepting one that does
        # not -- nothing here depends on the address being deliverable.
        local, _, domain = value.partition("@")
        if not local or not domain or "@" in domain:
            raise ValueError("Enter an email address, for example name@example.com")
        if "." not in domain or domain.startswith(".") or domain.endswith("."):
            raise ValueError("Enter an email address, for example name@example.com")
        if any(c.isspace() for c in value):
            raise ValueError("An email address cannot contain spaces")
        return value.lower()


# ---------- Auth ----------
class LoginRequest(BaseModel):
    username: str
    password: str


def _checked_password(value: str, username: str | None = None) -> str:
    """Run the shared policy, reporting failures as a 422 on the right field."""
    from app.core.passwords import PasswordError, validate_password

    try:
        return validate_password(value, username=username)
    except PasswordError as exc:
        raise ValueError(str(exc)) from None


class PasswordChange(BaseModel):
    """A user changing their own password.

    The current one is required even though the request is authenticated: it is
    what stops a borrowed unlocked laptop becoming a permanent takeover.
    """

    current_password: str = Field(min_length=1, max_length=200)
    new_password: str

    @field_validator("new_password")
    @classmethod
    def _policy(cls, value: str) -> str:
        # The username is not in this payload, so the "not built from the
        # username" check runs in the endpoint, which knows who is calling.
        return _checked_password(value)


class CaptchaChallenge(BaseModel):
    token: str
    num1: int
    num2: int


class SessionResponse(BaseModel):
    """A successful sign-in. The token itself is in the session cookie."""

    user: UserOut


# ---------- Reference ----------
class ProvinceOut(ORMModel):
    id: int
    name: str


class RegionOut(ORMModel):
    id: int
    name: str


class UserOptionOut(ORMModel):
    """A person, reduced to what a filter dropdown needs to offer them."""

    id: int
    full_name: str


class ProvinceAssignmentOut(ORMModel):
    """A province and who Admin has assigned to own it, for the Province
    Assignments screen and for resolving a coordinator/RM filter elsewhere."""

    id: int
    name: str
    coordinator_user_id: int | None = None
    coordinator_name: str | None = None
    regional_manager_user_id: int | None = None
    regional_manager_name: str | None = None


class ProvinceAssignmentUpdate(BaseModel):
    """Set (or clear, with null) this province's coordinator and regional
    manager. Both fields are always sent — this replaces the assignment
    rather than patching one side of it."""

    coordinator_user_id: int | None = None
    regional_manager_user_id: int | None = None


class ContractorOut(ORMModel):
    id: int
    name: str
    type: str
    active: bool


class ContractorCreate(BaseModel):
    name: str
    type: str = "drive_test"


class ProblemCategoryOut(ORMModel):
    id: int
    name: str
    active: bool


class ProblemCategoryCreate(BaseModel):
    name: str


class ProblemCategoryAdminOut(ORMModel):
    """A category as the Admin console shows it: routing and current load.

    ``open_fixes`` is why this is a separate schema from the dropdown's
    ``ProblemCategoryOut``. Re-pointing a category at a different role, or
    deactivating it, is a decision about work in flight, and the number of
    fixes currently open against it is the fact that makes that decision
    answerable.
    """

    id: int
    name: str
    active: bool
    owner_role_id: int | None = None
    owner_role_name: str | None = None
    sla_days: int
    open_fixes: int = 0
    total_fixes: int = 0


class ProblemCategoryWrite(BaseModel):
    """Create or update a category. Every field optional on update.

    ``sla_days`` is bounded rather than free: zero means every fix is overdue
    the moment it opens, and a value in the hundreds silently disables the
    only pressure the remediation loop applies.
    """

    name: str | None = Field(default=None, min_length=2, max_length=120)
    owner_role_id: int | None = None
    sla_days: int | None = Field(default=None, ge=1, le=365)
    active: bool | None = None


class RoleOut(ORMModel):
    id: int
    name: str
    # True for the roles that own a health-check problem category. Exposed so
    # a screen can say what picking this role actually signs someone up for,
    # instead of the frontend keeping its own copy of the list.
    is_category_owner: bool = False
    # UEP-25: which data-area field the user form asks for, and where the
    # role lands. Roles are managed in Admin > Access.
    description: str | None = None
    landing: str = "standard"
    data_scope_type: str = "all"
    is_system: bool = False


# ---------- Users ----------
class UserOut(ORMModel):
    """A user as every screen sees them.

    There is no password field of any kind, and there never will be: the
    plaintext does not exist anywhere to put in one, and the hash is not
    something a browser has any use for.
    """

    id: int
    username: str
    first_name: str
    family_name: str
    # Derived from the two names above, not stored. Sent because roughly twenty
    # places display a person's name and none of them should be assembling it
    # themselves.
    full_name: str
    email: str | None = None
    role: RoleOut
    contractor_id: int | None = None
    sees_all_provinces: bool
    # Active / Inactive / Suspended. See app/core/user_status.py.
    status: str
    # Whether this status permits signing in. Redundant with ``status`` today,
    # and kept because it is what the interface actually branches on -- so a
    # fourth status would not need every screen to relearn which ones count.
    active: bool
    status_changed_at: datetime | None = None
    status_changed_by: int | None = None
    # True while the account is working off a temporary password an
    # administrator issued, and can do nothing but replace it.
    must_change_password: bool = False
    # Whether the daily Action Center email reaches this person. They change
    # it themselves through PUT /me/notifications.
    email_digest_enabled: bool = True
    last_login_at: datetime | None = None
    provinces: list[ProvinceOut] = []
    # Whether the account is linked to a name in the province mapping
    # (UEP-24 F11): a Regional Manager's Home reads its area only when it is.
    kpi_linked: bool = False


class UserCreate(BaseModel):
    # Lengths match the columns in models/reference.py. Without them an
    # oversized value travels all the way to the database to be refused there,
    # as a 500 rather than a 422 naming the field.
    username: str = Field(min_length=1, max_length=80)
    password: str
    first_name: str = Field(min_length=1, max_length=80)
    family_name: str = Field(min_length=1, max_length=80)
    # Optional, because some users genuinely have no work address. Validated
    # for shape when given, so a typo is caught at the form rather than
    # discovered when someone needs to reach that person about their account.
    email: EmailStr | None = None
    role_id: int
    contractor_id: int | None = None
    sees_all_provinces: bool = False
    province_ids: list[int] = []
    status: UserStatusLiteral = "Active"

    @model_validator(mode="after")
    def _policy(self) -> "UserCreate":
        _checked_password(self.password, self.username)
        return self


class UserUpdate(BaseModel):
    """The fields an administrator may change on someone else's account.

    Note what is *not* here: ``username``, which is the identifier the audit
    log and every reviewer column point at by name, and ``password``, which now
    has its own endpoint. Password setting was folded into this general-purpose
    update, which meant a routine "fix the spelling of their surname" request
    and a credential reset were the same call, indistinguishable in the log
    afterwards. They are separate operations and are now separate routes.

    ``extra="forbid"`` so that a caller still sending ``password`` here gets a
    422 naming the field rather than a 200 that quietly did not set it. On a
    credential operation, silently ignoring the request is the worst of the
    available answers: the administrator believes the password was changed, and
    finds out otherwise from the person who cannot sign in.
    """

    model_config = ConfigDict(extra="forbid")

    first_name: str | None = Field(default=None, min_length=1, max_length=80)
    family_name: str | None = Field(default=None, min_length=1, max_length=80)
    email: EmailStr | None = None
    role_id: int | None = None
    contractor_id: int | None = None
    sees_all_provinces: bool | None = None
    province_ids: list[int] | None = None
    status: UserStatusLiteral | None = None
    # Why the status is changing. Optional for everything else, because a
    # corrected surname explains itself; a suspension does not.
    status_reason: str | None = Field(default=None, max_length=500)


class UserStatusChange(BaseModel):
    """Move one account between Active, Inactive and Suspended."""

    status: UserStatusLiteral
    reason: str | None = Field(default=None, max_length=500)


class AdminPasswordReset(BaseModel):
    """An administrator resetting somebody else's password.

    ``password`` is optional and usually omitted: leaving it out has the server
    generate one, which is the better path -- a password an administrator
    invents for someone else tends to be a pattern they reuse for everyone
    else. Supplying one is allowed for the case where it has to be read down a
    phone line and the recipient needs it to be sayable.
    """

    password: str | None = None
    reason: str | None = Field(default=None, max_length=500)

    @field_validator("password")
    @classmethod
    def _policy(cls, value: str | None) -> str | None:
        # The username is not in this payload; the endpoint adds that check,
        # where the target account is known.
        return _checked_password(value) if value is not None else None


class AdminPasswordResetResult(BaseModel):
    """What the administrator is shown once, and never again.

    The temporary password is in the response body because this is the only
    moment it exists in readable form -- what is stored is an Argon2id hash,
    and nothing can turn that back into text. If the administrator loses it
    before handing it over, the answer is another reset, not a lookup.
    """

    status: str = "ok"
    username: str
    temporary_password: str
    must_change_password: bool = True


class PasswordResetRequestIn(BaseModel):
    """Someone on the sign-in page saying they cannot get in.

    One free-text field, because the person typing it should not have to know
    whether the platform identifies them by username or by email address.
    """

    identifier: str = Field(min_length=1, max_length=255)


class PasswordResetRequestOut(ORMModel):
    id: int
    submitted_identifier: str
    user_id: int | None = None
    # Filled in by the endpoint when the identifier matched a real account, so
    # the console can show a name rather than only what was typed.
    user_full_name: str | None = None
    username: str | None = None
    requested_at: datetime
    requested_ip: str | None = None
    status: str
    handled_at: datetime | None = None
    handled_by: int | None = None


class PasswordResetRequestDecision(BaseModel):
    """Close a reset request that is not going to be actioned."""

    reason: str | None = Field(default=None, max_length=500)


# ---------- Work Item / Village ----------
class AcceptanceOut(ORMModel):
    id: int
    technology: str
    ict_status: str
    ict_date: date | None
    cra_status: str
    cra_date: date | None


class VillageOut(ORMModel):
    id: int
    village_code: str | None
    village_name: str | None
    households: int | None
    population: int | None
    acceptances: list[AcceptanceOut] = []


class WorkItemListItem(ORMModel):
    """One row of the Work Items list.

    Carries the union of every column any stage tab needs; the frontend picks
    which subset to render per stage. Fields are None when not applicable
    (e.g. ``dt_approval_date`` before a coordinator has approved), so a single
    endpoint serves all tabs rather than one endpoint per stage.
    """

    id: int
    site_code: str | None = None
    site_type: str
    province: str | None = None
    requested_technology: str | None
    current_stage: str
    project_name: str | None
    # The CPM on-air date as CPM wrote it (Shamsi text), and the site's first
    # village by name with how many it has (hc_queues.with_villages).
    launch_date_shamsi: str | None = None
    village: str | None = None
    village_count: int = 0

    # Assignment (latest active, else latest ever)
    assignment_date: datetime | None = None
    assignment_user: str | None = None
    contractor_name: str | None = None
    returned_date: datetime | None = None

    # Drive test (latest active)
    dt_submission_date: date | None = None
    dt_approval_date: datetime | None = None
    dt_approval_user: str | None = None
    # Whole days between assignment and DT submission.
    aging_days: int | None = None
    # Whole days since the assignment — running to the DT if one was
    # submitted, to today if not. This is the one a contractor is judged on.
    assigned_aging_days: int | None = None


class WorkItemDetail(ORMModel):
    """One work item, as the assignment screen shows it.

    Villages and their ICT/CRA acceptances used to hang off this response and
    fill half the screen. They belong to the acceptance process, which has its
    own workspace (My Work) and its own dashboard; carrying them here also
    meant every open of an assignment paid for the whole village/acceptance
    graph.
    """

    id: int
    site_code: str | None = None
    site_type: str
    province: str | None = None
    requested_technology: str | None
    deployed_technology: str | None
    project_name: str | None
    pm_name: str | None
    power_status: str | None
    current_stage: str
    assignment_date: datetime | None = None
    assigned_aging_days: int | None = None
    # The drive test currently awaiting/holding a decision, if any. The
    # coordinator's approve/reject panel needs its id to act on.
    active_drive_test_id: int | None = None
    dt_submission_date: date | None = None


# ---------- Workflow actions ----------
class HealthCheckCreate(BaseModel):
    status: str  # Ready | Problematic
    problem_category_id: int | None = None
    comment: str | None = None


class AssignmentCreate(BaseModel):
    assignment_type: str  # first | official
    contractor_id: int
    remarks: str | None = None


# How many records one bulk request may name. The acceptance endpoint already
# capped its list at 200; these two were written without one, and bulk_assign
# runs a scoped query per id, so an unbounded list holds a transaction open for
# as long as the caller cares to make it. 500 is comfortably more than the
# largest real batch (a monthly CPM import touches ~15k rows, but nobody
# assigns that many sites to one contractor in one action).
MAX_BULK_IDS = 500


class BulkAssignmentCreate(BaseModel):
    work_item_ids: list[int] = Field(min_length=1, max_length=MAX_BULK_IDS)
    contractor_id: int
    assignment_type: str = "official"  # bulk assign defaults to official
    remarks: str | None = None


class DriveTestCreate(BaseModel):
    execution_date: date
    report_link: str | None = None
    #: UEP-40: what changed; required only when resending a sent-back test.
    comment: str | None = Field(None, max_length=1000)


class ReturnToCoordinatorRequest(BaseModel):
    """Contractor hands a site back before attempting drive test."""

    reason: str = Field(min_length=3, max_length=1000)


class ReviewRequest(BaseModel):
    decision: str  # Approved | Rejected | Returned
    comment: str | None = None


class AcceptanceUpdate(BaseModel):
    ict_status: str | None = None
    ict_date: date | None = None
    cra_status: str | None = None
    cra_date: date | None = None



# ---------- Acceptance submissions ----------
#
# The vocabulary the My Work workspace renders. These are labels only — what
# each one *means*, and which one a village is in, is decided in
# services/acceptance_workflow.py, whose STATUS_* constants carry the same
# spellings. Nothing here is a rule.
AuthorityStatus = Literal["Approved", "Rejected", "Returned", "Pending", "NotFiled"]
"""Where one village stands with one authority (ICT or CRA).

``Approved``  a validated submission approved every requested technology
``Rejected``  a validated submission rejected at least one
``Returned``  the most recent submission was sent back, awaiting a new round
``Pending``   the most recent submission is awaiting a PM or coordinator
``NotFiled``  nothing has ever been submitted
"""

RollupStatus = Literal["Closed", "Partial", "Open"]
"""A village or a site, rolled up.

For a village: ``Closed`` when ICT *and* CRA are Approved, ``Partial`` when one
is and the other is not, ``Open`` when neither is. For a site: ``Closed`` when
every village it serves is closed, ``Partial`` when some are, ``Open`` when
none are.
"""


class TechnologyClaim(BaseModel):
    """One technology's claimed verdict inside a submission."""

    technology: str
    claimed_status: str  # Approved | Rejected
    # Required by the service when the status is Rejected.
    comment: str | None = None


class AcceptanceSubmissionCreate(BaseModel):
    authority: str  # ICT | CRA
    letter_number: str = Field(min_length=1, max_length=120)
    # Shamsi, "1404/05/29". Converted to Gregorian for storage by the endpoint,
    # so the calendar conversion lives in one place rather than in the browser.
    letter_date_shamsi: str | None = None
    technologies: list[TechnologyClaim]


class AcceptanceSubmissionUpdate(BaseModel):
    letter_number: str = Field(min_length=1, max_length=120)
    letter_date_shamsi: str | None = None
    technologies: list[TechnologyClaim]


class AcceptanceReviewRequest(BaseModel):
    decision: str  # Validated | Returned
    comment: str | None = None


class EvidenceOut(ORMModel):
    id: int
    original_filename: str
    content_type: str | None
    size_bytes: int
    uploaded_at: datetime


class TechnologyClaimOut(ORMModel):
    technology: str
    claimed_status: str
    comment: str | None


class AcceptanceSubmissionOut(ORMModel):
    id: int
    village_id: int
    authority: str
    round_no: int
    letter_number: str
    letter_date: date | None
    letter_date_shamsi: str | None = None
    source: str
    review_status: str
    submitted_by_name: str | None = None
    submitted_at: datetime
    reviewed_by_name: str | None = None
    reviewed_at: datetime | None = None
    review_comment: str | None = None
    technologies: list[TechnologyClaimOut] = []
    evidence: list[EvidenceOut] = []
    # Context, so a review queue row is readable without a second request.
    village_name: str | None = None
    village_code: str | None = None
    site_code: str | None = None
    province_name: str | None = None


class AcceptanceVillageRow(BaseModel):
    """One village on the acceptance list, with its derived verdicts."""

    village_id: int
    village_code: str | None
    village_name: str | None
    site_code: str | None
    work_item_id: int
    province_name: str | None
    requested_technologies: list[str]
    ict_verdict: str
    cra_verdict: str
    verdict: str
    # Where each authority stands as the queue reads it — wider than the three
    # verdicts above, because "returned to me" and "waiting on a reviewer" are
    # different work even though both are Pending as a verdict.
    ict_status: AuthorityStatus = "NotFiled"
    cra_status: AuthorityStatus = "NotFiled"
    village_status: RollupStatus = "Open"
    site_status: RollupStatus
    # Which queue group this village belongs to, so the workspace can head its
    # list without re-deriving the server's partition in the browser.
    bucket: Literal[
        "needs_attention", "ready", "awaiting_review", "closed"
    ] = "ready"
    # Days since this village's acceptance last moved — a submission sent, a
    # validation, a return. None when nothing has been filed yet. This is what
    # lets the list answer "how long has this been sitting with ICT", which is
    # the question that actually moves a province office.
    waiting_days: int | None = None
    pending_authorities: list[str] = []
    returned_authorities: list[str] = []
    can_submit: list[str] = []


class AcceptanceVillageList(BaseModel):
    total: int
    rows: list[AcceptanceVillageRow]


class AcceptanceBucketCounts(BaseModel):
    """How much work sits in each queue bucket, for the filter chips.

    The four buckets partition the villages this user can see, so they always
    sum to ``total`` — a village is in exactly one of them, which is what lets
    the left pane be read as a whole book of work rather than four overlapping
    searches.
    """

    needs_attention: int
    ready: int
    awaiting_review: int
    closed: int
    total: int


class BulkSubmissionCreate(BaseModel):
    """One letter, many villages.

    An ICT letter routinely covers a hundred villages at once. Filing them one
    at a time is the same form a hundred times, and the hundredth is where the
    typo goes in.
    """

    village_ids: list[int] = Field(min_length=1, max_length=200)
    authority: str  # ICT | CRA
    letter_number: str = Field(min_length=1, max_length=120)
    letter_date_shamsi: str | None = None
    # The same per-technology verdicts are applied to every village. A village
    # whose requested technologies differ from the claim fails validation, and
    # the whole batch rolls back naming it — a partial batch would leave the
    # submitter with no way to tell which villages went in.
    technologies: list[TechnologyClaim]


class BulkSubmissionRow(BaseModel):
    village_id: int
    submission_id: int


class BulkSubmissionResult(BaseModel):
    created: list[BulkSubmissionRow]
    letter_number: str
    count: int


class AcceptanceVillageDetail(BaseModel):
    # My Work's fields (schemas/my_work.py).
    village_id: int
    facts: CpmFacts
    contractor_name: str | None
    sides: dict[str, SideDetailOut]
    # Deprecated: the old workspace's fields, removed with the old endpoints.
    village: AcceptanceVillageRow
    dt_status: str | None
    submissions: list[AcceptanceSubmissionOut]


class AcceptanceUploadLimits(BaseModel):
    accepted_extensions: list[str]
    max_file_mb: int
    max_files_per_submission: int


# ---------- Letters ----------
class LetterCreate(BaseModel):
    letter_number: str
    letter_date: date | None = None
    authority: str
    province_id: int | None = None
    comment: str | None = None
    village_ids: list[int] = []


class LetterOut(ORMModel):
    id: int
    letter_number: str
    letter_date: date | None
    authority: str
    attachment_path: str | None
    comment: str | None


class CpmWipeRequest(BaseModel):
    confirm: str  # must exactly match the required confirmation phrase


class CpmWipeResult(BaseModel):
    deleted: dict[str, int]
    total_deleted: int


# ---------- CPM ----------
class CpmImportSummary(ORMModel):
    id: int
    filename: str
    total_rows: int
    new_count: int
    new_villages_count: int = 0
    changed_count: int
    changed_village_qty: int = 0
    changed_site_type: int = 0
    changed_requested_tech: int = 0
    unchanged_count: int
    skipped_satellite: int
    created_at: datetime
    # Not persisted -- set on the batch object for this one response only, so
    # a CPM layout drift (a column inserted/removed upstream of one this
    # importer reads positionally) surfaces immediately in the UI instead of
    # silently importing data into the wrong fields. See
    # cpm_columns.find_header_mismatches.
    header_warnings: list[str] = []


class CpmChangeRequestOut(ORMModel):
    id: int
    site_code: str
    change_type: str = "field"
    field_name: str
    old_value: str | None
    new_value: str | None
    detail: str | None = None
    payload_json: str | None = None
    status: str


class CpmDecisionRequest(BaseModel):
    decision: str  # Accepted | Ignored | Archived


# ---------- Notifications ----------
class NotificationOut(ORMModel):
    id: int
    type: str
    message: str
    is_read: bool
    created_at: datetime


# ---------- Health Check workflow (Phase A) ----------
class SiteVillage(BaseModel):
    """One of a site's villages, for the village count's list (UEP-31)."""

    id: int
    name: str | None = None
    code: str | None = None
    is_new: bool = False


class HcBasketItem(BaseModel):
    work_item_id: int
    site_code: str | None
    site_type: str
    province: str | None
    requested_technologies: list[str]
    # 1 for a first-ever check; 2+ for a site coming back after its fixes were
    # closed. ``returning_reason`` says what was fixed, and is None on round 1.
    round_no: int = 1
    returning_reason: str | None = None
    # Where the site stands in the health-check loop right now — New, In
    # health check, Awaiting triage, Fix in progress, Ready for re-check or
    # Health check passed (see health_check.HC_STATE_*). The pool holds every
    # on-air site whose drive test is not Done, so the state is what tells a
    # Coordinator which of them they can act on rather than which rows exist.
    hc_state: str = "New"
    # Whether a fresh health check can be raised for it now. False only while
    # a check is already open, which is what create_assignment refuses.
    assignable: bool = True
    # The site's DT status as the dashboard reads it: Ongoing, Problematic or
    # None. Never Done — a finished drive test leaves the pool.
    dt_status: str | None = None
    # When this round became eligible: a returning site's last fix closing,
    # or a round-1 site's CPM launch date. None when neither is known (see
    # health_check._pool_waiting_since) — never a substitute date.
    waiting_since: datetime | None = None
    days_waiting: int | None = None
    previous_contractor_id: int | None = None
    previous_contractor: str | None = None
    # The first of the site's villages by name, and how many it has (see
    # hc_queues.with_villages). Both empty when the site carries none.
    village: str | None = None
    village_count: int = 0
    villages: list[SiteVillage] = []


class HcAssignmentCreate(BaseModel):
    contractor_id: int
    work_item_ids: list[int] = Field(min_length=1, max_length=MAX_BULK_IDS)
    remarks: str | None = None


class HcConfirmRequest(BaseModel):
    """Ready results to confirm in one go."""

    task_ids: list[int] = Field(min_length=1, max_length=MAX_BULK_IDS)


class HcBulkReviewRequest(BaseModel):
    """Results sent to remediation in one go, with the owning teams (UEP-24 F13)."""

    task_ids: list[int] = Field(min_length=1, max_length=MAX_BULK_IDS)
    problem_categories: list[str] = Field(default_factory=list, max_length=20)


class ContractorProvinceShare(BaseModel):
    province: str
    share: float


class ContractorLoadRow(BaseModel):
    """One contractor's workload in a process (see services/contractor_load)."""

    contractor_id: int
    name: str
    open: int = 0
    late: int = 0
    avg_submit_days: float | None = None
    provinces: list[ContractorProvinceShare] = []


class PipelineStep(BaseModel):
    count: int = 0
    late: int = 0
    oldest_days: int | None = None
    sla_days: int | None = None


class PipelineSummary(BaseModel):
    """The strip's counts, by key (see services/pipeline.STRIP)."""

    hc1: PipelineStep
    hc2: PipelineStep
    hc3: PipelineStep
    dt4: PipelineStep
    dt5: PipelineStep
    dt6: PipelineStep
    done: PipelineStep
    remediation: PipelineStep
    reroutes: PipelineStep
    sent_back: PipelineStep


class HcTechResult(BaseModel):
    technology: str
    result: str  # Normal | NotNormal
    reason_category: str | None = None
    comment: str | None = None


class HcTaskResultSubmit(BaseModel):
    technology_results: list[HcTechResult] = Field(min_length=1)


class HcTechnologyOut(ORMModel):
    technology: str
    result: str | None
    reason_category: str | None
    comment: str | None


class HcTaskOut(ORMModel):
    id: int
    work_item_id: int
    site_code: str | None = None
    site_type: str | None = None
    province: str | None = None
    requested_technologies: list[str] = []
    overall_result: str | None
    problem_category: str | None
    problem_categories: list[str] = []
    round_no: int = 1
    reviewed: bool = False
    technologies: list[HcTechnologyOut] = []


class HcReviewSubmit(BaseModel):
    """Coordinator/PM triage of a completed HC task.

    A Not-Ready site takes one *or more* categories — a site blocked by both
    power and planning opens a fix for each, worked in parallel. Ready sites
    send an empty list.

    ``problem_category`` is the superseded single-value field, still accepted
    so an older client keeps working; when both are sent the list wins.
    """
    problem_categories: list[str] = []
    problem_category: str | None = None

    def selected(self) -> list[str]:
        if self.problem_categories:
            return self.problem_categories
        return [self.problem_category] if self.problem_category else []


class HcRemediationOut(BaseModel):
    """One open fix in a category owner's queue."""
    id: int
    work_item_id: int
    site_code: str | None = None
    province: str | None = None
    category: str | None = None
    round_no: int = 1
    technologies: list[str] = []
    issue: str | None = None
    days_open: int = 0
    days_late: int = 0
    due_at: datetime | None = None
    also_waiting_on: list[str] = []
    reroute_pending: bool = False


class HcRemediationClose(BaseModel):
    note: str | None = None


class HcRerouteRequest(BaseModel):
    to_category: str
    reason: str


class HcRerouteDecision(BaseModel):
    approve: bool


# ---------- The active queues ----------
#
# One shape per queue rather than one generic row, because each answers a
# different question and the columns that make it answerable differ. A shared
# "queue item" would carry every field for every queue and leave each screen
# to work out which of them mean anything.
class HcQueueCounts(BaseModel):
    """How many items wait in each queue. Drives the tab badges."""

    pool: int = 0
    # The slice of the pool that can be assigned right now. ``pool`` is the
    # quantity (every on-air site whose drive test is not Done); this is what
    # a Coordinator can act on this minute, and drives the nav badge.
    pool_assignable: int = 0
    in_progress: int = 0
    # Health-check assignments in ``in_progress`` outstanding longer than
    # ``hc_queues.HC_LATE_AFTER_DAYS`` -- the "N late" chip on the tab.
    # Assignments, not sites: "late" is a property of what was handed over.
    hc_in_progress_late: int = 0
    hc_review: int = 0
    remediation: int = 0
    reroutes: int = 0
    dt_assignment: int = 0
    dt_in_progress: int = 0
    dt_review: int = 0


class HcPendingSite(BaseModel):
    """One site still out with its health-check subcontractor."""

    task_id: int
    work_item_id: int
    site_code: str | None = None
    province: str | None = None
    assigned_at: datetime | None = None
    days_waiting: int = 0


class HcInProgressRow(BaseModel):
    assignment_id: int
    code: str
    contractor_id: int | None = None
    contractor_name: str | None = None
    assigned_at: datetime | None = None
    days_outstanding: int = 0
    sites_total: int = 0
    sites_submitted: int = 0
    sites_pending: int = 0
    pending_sites: list[str | None] = []
    # The pending sites one by one, inside the caller's scope.
    pending: list[HcPendingSite] = []


class HcRemediationRow(BaseModel):
    id: int
    work_item_id: int
    site_code: str | None = None
    province: str | None = None
    category: str | None = None
    owner_role: str | None = None
    round_no: int = 1
    technologies: list[str] = []
    issue: str | None = None
    days_open: int = 0
    days_late: int = 0
    due_at: datetime | None = None
    reroute_pending: bool = False


class HcRerouteRow(BaseModel):
    id: int
    work_item_id: int
    site_code: str | None = None
    province: str | None = None
    from_category: str | None = None
    to_category: str | None = None
    reason: str | None = None
    proposed_by: str | None = None
    proposed_at: datetime | None = None
    days_open: int = 0


class DtAssignmentRow(BaseModel):
    work_item_id: int
    site_code: str | None = None
    site_type: str | None = None
    province: str | None = None
    requested_technologies: list[str] = []
    rounds_taken: int = 1
    hc_contractor: str | None = None
    ready_since: datetime | None = None
    days_waiting: int = 0
    # Set when the site is back from a contractor who could not proceed.
    # Re-assigning is the same action, so it belongs in the same queue.
    returned_reason: str | None = None
    village: str | None = None
    village_count: int = 0
    # Villages CPM added after the site's drive test was assigned or done;
    # the site is back in Assign for those alone (UEP-14 §4).
    new_villages: int = 0
    villages: list[SiteVillage] = []


class DtInProgressRow(BaseModel):
    """One site out with a drive-test contractor, waiting on them.

    Read-only: there is no action a reviewer takes from this row, so it carries
    what answers "who is late" and "what did I send back" and nothing else. In
    particular no reviewer identity -- the comment is the decision, and who
    wrote it is the site history's business, not a queue column's.
    """

    work_item_id: int
    site_code: str | None = None
    site_type: str | None = None
    province: str | None = None
    requested_technologies: list[str] = []
    contractor_id: int | None = None
    contractor_name: str | None = None
    assigned_at: datetime | None = None
    days_since_assigned: int = 0
    # "sent_back" | "with_contractor"
    status: str = "with_contractor"
    # Both set only when the status is sent back: the reviewer's own words and
    # the day they said them.
    sent_back_comment: str | None = None
    sent_back_at: datetime | None = None


class MyDtTodoRow(DtInProgressRow):
    """A contractor's own To Do row: ``DtInProgressRow`` plus the drive test
    to attach a submission to, when one is already active (a resubmission
    after being sent back)."""

    active_drive_test_id: int | None = None


class MyDtSubmittedRow(BaseModel):
    """A contractor's own submitted drive test, awaiting review.

    Carries evidence file names, not the files or reviewer identity -- this
    is read-only for the contractor, and it is their own submission, not the
    reviewer's queue.
    """

    work_item_id: int
    drive_test_id: int
    site_code: str | None = None
    province: str | None = None
    execution_date: date | None = None
    submitted_at: datetime | None = None
    days_waiting: int = 0
    evidence_filenames: list[str] = []


class MyDtCounts(BaseModel):
    todo: int = 0
    submitted: int = 0


class DtReviewRow(BaseModel):
    drive_test_id: int
    work_item_id: int
    site_code: str | None = None
    site_type: str | None = None
    province: str | None = None
    contractor_name: str | None = None
    execution_date: date | None = None
    submitted_at: datetime | None = None
    days_waiting: int = 0
    report_link: str | None = None
    evidence: list[EvidenceOut] = []


class HcHistoryEvent(BaseModel):
    """One entry on a site's health-check timeline."""
    at: datetime | None = None
    round_no: int = 1
    kind: str  # assigned | passed | failed | routed | fixed
    title: str
    detail: str | None = None
    actor: str | None = None
    aging: str | None = None


class HcAssignmentOut(ORMModel):
    id: int
    code: str
    title: str | None = None
    contractor_id: int
    status: str
    remarks: str | None
    created_at: datetime
    tasks: list[HcTaskOut] = []
    # When the batch is due back (UEP-31): assigned + the health-check SLA.
    due_at: datetime | None = None


class HcAssignmentListItem(ORMModel):
    id: int
    code: str
    contractor_id: int
    status: str
    created_at: datetime
    task_count: int = 0
    # Feedback breakdown for the HC History detail view. All additive/optional
    # so older clients that ignore them keep working unchanged.
    sites_ready: int = 0
    sites_not_ready: int = 0
    sites_pending: int = 0
    feedback_received_at: datetime | None = None
    aging_days: int | None = None
    aging_ongoing: bool = False


class HcResultRow(BaseModel):
    task_id: int | None = None
    work_item_id: int
    site_code: str | None
    site_type: str
    overall_result: str | None
    problem_category: str | None
    problem_categories: list[str] = []
    round_no: int = 1
    # What the site actually asked for, which is the set the reviewer's Ready /
    # Not Ready verdict was computed over. Rendering it beside the per-
    # technology detail is what makes "all requested technologies normal"
    # checkable rather than something to take on trust.
    requested_technologies: list[str] = []
    reviewed: bool = False
    assignment_code: str
    contractor_name: str | None = None       # the subcontractor (SC) who did the HC
    technologies: list[HcTechnologyOut] = []  # per-technology Normal/NotNormal detail
    # When the result came in: the review queue's clock.
    completed_at: datetime | None = None
    days_waiting: int = 0


# ---------- Drive Test Project dashboard ----------
class KpiWithDelta(BaseModel):
    """A KPI value with its month-over-month delta and optional percentage."""

    value: int
    delta: int | None = None          # +/- vs last month; None = no prior data
    percent_of_onair: float | None = None  # share of total on-air, where relevant


class DriveTestKpis(BaseModel):
    total_onair: KpiWithDelta
    total_dt_done: KpiWithDelta
    total_remaining: KpiWithDelta
    total_ongoing: KpiWithDelta
    total_problematic: KpiWithDelta
    # On-air sites no drive test has begun on. Ongoing used to absorb these,
    # being defined as "not done and not problematic"; naming them keeps the
    # four states a partition of on-air and Remaining their sum.
    total_not_started: KpiWithDelta
    current_month_dt_done: KpiWithDelta


class ChartPoint(BaseModel):
    """One labelled figure on the dashboard.

    ``key`` is the stable identifier the drill-through link travels with,
    where the point has one: the age-band keys, an ongoing stage, a problem
    category. ``name`` stays what it always was — display text, which for the
    age bands carries an en dash and for everything else is a wording somebody
    may improve. A URL built out of display text breaks the moment the wording
    changes, and breaks silently: the list comes back empty rather than
    wrong-looking. Optional and defaulted, so every existing point and every
    existing reader is unaffected.
    """

    name: str
    value: int
    key: str | None = None


class ProvinceProgressPoint(BaseModel):
    name: str
    onair: int
    done: int
    remaining: int
    done_percent: float


class ContractorAchievementRow(BaseModel):
    """One contractor's month: what they committed to and what they delivered.

    A contractor account receives exactly one of these — its own. The filter
    that guarantees that is in the query, not in this shape.
    """

    contractor_id: int
    name: str
    pip: int
    actual: int
    #: Actual over PIP. ``None``, never ``0``, when there is no approved plan
    #: to measure against — the two are different facts and the screen renders
    #: them differently.
    achievement_percent: float | None = None


class PlanAndDelivery(BaseModel):
    """The plan-and-delivery section of the Drive Test dashboard, one month."""

    shamsi_year: int
    shamsi_month: int
    month_label: str

    pip: int
    assigned: int
    actual: int
    achievement_percent: float | None = None

    #: How many of the contractors expected to file for this month have an
    #: approved plan, and how many do not. The second number is why a PIP
    #: total can be lower than the programme really is, said out loud rather
    #: than left to be inferred from a total that looks complete.
    #: ``None`` for a contractor account: its PIP is its own (UEP-37).
    committed_contractors: int | None
    uncommitted_contractors: int | None

    #: Always ``None`` since UEP-37: a contractor is shown nothing about the
    #: programme, and staff have the rows themselves.
    programme_achievement_percent: float | None = None

    rows: list[ContractorAchievementRow] = []


class OngoingBreakdown(BaseModel):
    """The ongoing total, split three ways.

    Each list is a partition of ``total``: the stage buckets sum to it, and so
    do the contractor rows once ``without_contractor`` is added back. That is
    the property the section exists to have, and it is asserted in the tests
    rather than left to the reader to trust.
    """

    total: int
    #: Workflow order, not size order, and zero buckets are kept — the tab is
    #: read as a pipeline.
    by_stage: list[ChartPoint]
    #: A contractor account sees its own row plus one unnamed aggregate; staff
    #: see every company by name.
    by_contractor: list[ChartPoint]
    #: Ongoing sites attributed to nobody. Not a contractor row — an
    #: unassigned site is a queue item, not a workload — but reported so the
    #: contractor rows visibly reconcile to ``total``.
    without_contractor: int
    by_province: list[ChartPoint]

    #: How long each ongoing site has been held, in bands, oldest last.
    #:
    #: The clock is the day the site was assigned to a contractor — the day
    #: somebody took the drive test on. A reassignment restarts it, which is
    #: correct rather than a flaw: the question the bands answer is how long
    #: the company holding a site now has held it.
    by_age: list[ChartPoint] = []
    #: Ongoing sites with no live assignment, so no clock has started on them.
    #: Reported for the same reason ``without_contractor`` is: without it the
    #: bands look short by exactly this many and the view stops reconciling.
    without_assignment_date: int = 0


class ProblematicBreakdown(BaseModel):
    """The problematic total by category, by province, and by how long.

    ``by_age`` answers the question the category split cannot: a bar saying
    64 sites are on temporary power does not say whether that is this week's
    news or last year's, and only the second is somebody's to answer for.
    The clock is when each site last *entered* the state, replayed from the
    platform's dated transitions — see ``DriveTestAnalytics.problematic_since``
    — and it shares the ongoing breakdown's bands so the two cards compare.

    ``without_problem_date`` is the sites that clock cannot speak for: a
    Problematic status imported from a CPM workbook is a bare column with no
    date behind it. They are reported beside the bands rather than inside
    them, because a site with no clock is not a site whose clock reads zero.
    """

    total: int
    by_category: list[ChartPoint]
    by_province: list[ChartPoint]
    by_age: list[ChartPoint] = []
    without_problem_date: int = 0


class ProvinceBreakdownRow(BaseModel):
    """One province's full picture, for the province table.

    A superset of :class:`ProvinceProgressPoint`, which the existing progress
    table still uses and which is deliberately left alone. The rows arrive
    sorted by ``remaining`` descending.
    """

    name: str
    onair: int
    done: int
    remaining: int
    ongoing: int
    problematic: int
    not_started: int = 0
    done_percent: float


class DriveTestSiteRow(BaseModel):
    """One site behind a figure on the Drive Test dashboard.

    Built entirely from data that already exists — no column was added to the
    database for this list, and nothing here is estimated. Where a fact is not
    recorded the field is ``None`` and the screen shows a dash; see
    ``oldest_open_fix_days`` in particular.
    """

    work_item_id: int
    site_code: str | None = None
    #: Every village this work item serves, comma-joined. One site usually
    #: serves several, which is why this is one string rather than a column
    #: pretending there is one village per site.
    villages: str | None = None
    province: str | None = None
    #: The effective contractor's name, or ``None`` for an unattributed site.
    contractor: str | None = None
    #: Done, Ongoing or Problematic — which of the dashboard's three buckets
    #: this row falls in, by the dashboard's own predicates.
    bucket: str
    current_stage: str

    launch_date: str | None = None          # Shamsi
    days_since_launch: int | None = None
    #: When the company holding this site took it on, and how long ago. The
    #: age band runs on this clock, not on the launch date: the dashboard's
    #: bands ask how long the current holder has held it.
    assignment_date: str | None = None      # Shamsi
    days_since_assignment: int | None = None
    age_band: str | None = None             # display label, or None

    #: When this site last *became* problematic, and how long ago. This is
    #: the answer to "how long has this site been a problem", per site, which
    #: is the figure somebody gets asked about by name. Replayed from the
    #: platform's dated transitions, so a site flagged, fixed and flagged
    #: again is aged from the latest flag rather than the first.
    #:
    #: ``None`` on a site that is not problematic, and on one whose
    #: Problematic status arrived in a CPM workbook with no date behind it.
    #: Never estimated -- the same rule as ``oldest_open_fix_days`` below.
    problematic_since: str | None = None     # Shamsi
    days_problematic: int | None = None
    problem_age_band: str | None = None      # display label, or None

    problem_categories: list[str] = []
    fix_owners: list[str] = []

    #: Days since the oldest still-open fix was opened.
    #:
    #: ``None`` for a site flagged Problematic by a CPM import that has no
    #: in-app fix behind it: there is no opened_at to count from, and a guess
    #: dressed as a measurement is worse than a blank. Never estimated.
    oldest_open_fix_days: int | None = None
    #: The largest number of days any open fix is past its due date, or
    #: ``None`` when nothing is late.
    max_days_late: int | None = None

    hc_round: int | None = None
    dt_execution_date: str | None = None    # Shamsi
    dt_approved_at: str | None = None       # Shamsi
    dt_evidence_count: int = 0


class FilterOption(BaseModel):
    """One value a filter control may offer, as the endpoint spells it.

    The screen used to keep its own copy of these vocabularies, transcribed
    from the service that owns them. That copy went stale the first time a
    band was re-cut: the dropdown went on offering keys the endpoint had
    stopped accepting, so every option in it answered 422 — a filter control
    that cannot filter. Serving the list from the one place that validates it
    is what makes drift impossible rather than merely unlikely.
    """

    key: str
    label: str


class DriveTestSiteList(BaseModel):
    """The sites behind one dashboard figure.

    ``total`` is the count *before* pagination, and it is the number the
    reader clicked. That equality is the whole feature: a list that can differ
    from the figure that opened it is worse than no list at all.
    """

    total: int
    rows: list[DriveTestSiteRow] = []
    #: The filters that were actually applied, echoed back so the screen can
    #: render its pills from the server's reading of the query string rather
    #: than from its own.
    filters_applied: dict[str, str] = {}
    generated_at: datetime

    #: The vocabularies this endpoint accepts, for the screen's own controls.
    #: Sent with every response rather than fetched separately: they are small,
    #: and a control built from them can never offer a value the request that
    #: carried them would refuse.
    age_bands: list[FilterOption] = []
    ongoing_stages: list[FilterOption] = []


class ContractorScorecardRow(BaseModel):
    """One contractor's whole book of work, on a scale that compares.

    The ongoing breakdown ranks contractors by a raw count, which mostly ranks
    them by size: a company holding 400 sites will sit above one holding 100
    whatever either of them is doing. These rows carry the denominator, so
    ``done_percent`` says how far through its own book each company is and two
    contractors of different sizes can be read against each other.

    ``contractor_id`` is ``None`` for the unattributed row — on-air sites no
    company can be tied to. It is kept rather than dropped so the rows still
    sum to the programme, and it carries no drill-through because there is no
    contractor to drill into.
    """

    contractor_id: int | None = None
    name: str
    #: The company's book of work: drive tests it has finished plus the sites
    #: it is still holding. Problematic sites are *not* in it — those have not
    #: been committed to the contractor — so ``assigned`` is the denominator
    #: ``done_percent`` divides by, and ``problematic`` sits beside it rather
    #: than inside it.
    assigned: int
    done: int
    ongoing: int
    problematic: int
    #: On-air sites carrying this contractor's name that no drive test has
    #: begun on. Outside ``assigned`` for the same reason ``problematic`` is:
    #: nothing has been committed on them yet.
    not_started: int = 0
    done_percent: float


class ProvinceOption(BaseModel):
    """One province the caller is allowed to narrow the dashboard to.

    Only provinces already inside the caller's scope appear here, so the
    filter control cannot offer a province the answer would then refuse.
    """

    id: int
    name: str


class DriveTestOverview(BaseModel):
    kpis: DriveTestKpis
    ongoing_by_contractor: list[ChartPoint]
    problematic_by_category: list[ChartPoint]
    dt_done_by_contractor: list[ChartPoint]
    dt_done_yearly: list[ChartPoint]
    dt_done_monthly: list[dict]
    progress_by_province: list[ProvinceProgressPoint]
    current_month_label: str
    ongoing_breakdown: OngoingBreakdown
    problematic_breakdown: ProblematicBreakdown
    province_breakdown: list[ProvinceBreakdownRow]

    #: Every contractor's book of work with its denominator attached, so the
    #: screen can rank by completion rather than by size.
    contractor_scorecard: list[ContractorScorecardRow] = []

    #: When this payload was computed, so the screen can say how old it is
    #: instead of describing a one-time fetch as "live".
    generated_at: datetime

    #: The provinces this caller may narrow to, and which one is applied.
    #: ``province_id`` of ``None`` means the caller's full scope.
    provinces: list[ProvinceOption] = []
    province_id: int | None = None


class TrendPoint(BaseModel):
    """One Shamsi month on the trend axis.

    Every balance is optional because an uncaptured month has none. See
    ``services/dt_trends`` for why such a month is returned at all rather
    than dropped: the gap is information, and a line that closes over it
    would draw a continuity that was never observed.
    """

    shamsi_year: int
    shamsi_month: int
    label: str

    #: False when nobody signed in during this month, so nothing was captured.
    captured: bool = False
    #: True when the balances came from the row's original ``total_*`` reading
    #: (taken near the start of the month) because the row predates movement
    #: capture and carries no closing balance.
    estimated: bool = False
    #: True for the month still in progress: its figures are the last reading
    #: taken, not a final one.
    is_open: bool = False

    onair: int | None = None
    dt_done: int | None = None
    remaining: int | None = None
    ongoing: int | None = None
    problematic: int | None = None


class MonthFlows(BaseModel):
    """What moved through one month, as a ledger that closes.

    ``opening_remaining + new_onair - dt_completed == closing_remaining`` by
    construction. See ``services/snapshots.reconcile`` for which of these
    figures is measured outright and which is derived — they are not equally
    direct, and a reader drawing conclusions from them should know which.
    """

    shamsi_year: int
    shamsi_month: int
    label: str
    is_open: bool

    opening_remaining: int
    closing_remaining: int
    new_onair: int
    dt_completed: int
    newly_problematic: int
    problematic_resolved: int


class ContractorMonthFlows(BaseModel):
    """A contractor's assignment ledger for the current month (UEP-37).

    ``opening_remaining + new_assignments - dt_completed - moved_away ==
    closing_remaining``. ``new_onair`` repeats ``new_assignments`` for the
    screen's existing row.
    """

    shamsi_year: int
    shamsi_month: int
    label: str
    is_open: bool

    opening_remaining: int
    closing_remaining: int
    new_onair: int
    new_assignments: int
    dt_completed: int
    moved_away: int


class DriveTestTrend(BaseModel):
    """The trailing-month series plus the newest month that has a ledger."""

    months: list[TrendPoint]
    latest_flows: MonthFlows | ContractorMonthFlows | None = None
    province_id: int | None = None


class FlowBalance(BaseModel):
    """On-air and DT-done counts for one bucket of the flow chart."""

    on_air: int
    dt_done: int


class FlowMonth(BaseModel):
    """One Shamsi month of the flow chart: what went on air and was
    drive-tested during it, not a running balance."""

    year: int
    month: int
    on_aired: int
    dt_done: int
    is_open: bool = False


class DriveTestFlow(BaseModel):
    """On-air and DT-done activity by Shamsi month, from Farvardin 1404 to
    the current month, computed live from work items (see
    ``DriveTestAnalytics.monthly_flow``) -- unlike ``/trend``, this does not
    read the monthly snapshot table."""

    opening: FlowBalance
    months: list[FlowMonth]
    not_placed: FlowBalance
    province_id: int | None = None


class ProvinceAssignedRow(BaseModel):
    province_id: int | None = None
    name: str
    assigned: int
    dt_done: int
    pending: int


class ContractorDriveTestOverview(DriveTestOverview):
    """The overview plus a contractor's own figures (UEP-38)."""

    total_assigned: int
    total_dt_done: int
    total_pending: int
    by_province: list[ProvinceAssignedRow]
    by_duration: list[ChartPoint]
    no_assignment_date: int
    no_dt_date: int


class ContractorDriveTestFlow(DriveTestFlow):
    """A contractor's flow: ``on_air``/``on_aired`` count assignments."""

    basis: str = "assigned"


# ----- Acceptance dashboard -----
class AcceptanceKpis(BaseModel):
    """Overview KPI cards. Counts are of every (site, village) row in the
    DT-Done هدف universe — duplicates are not removed."""

    # Every هدف village on a live site, drive-tested or not — the head of the
    # funnel the other three cards are steps of. Defaulted so a cached or
    # hand-built payload without it still validates.
    total_onair_villages: int = 0
    # The on-air figure split by launch: راه اندازی دائم / راه اندازی موقت.
    # The two always sum to ``total_onair_villages``.
    total_onair_permanent: int = 0
    total_onair_temporary: int = 0
    total_dt_done_villages: int
    total_ict_approval: int
    # "Remained" is rejected + pending, kept as-is for the consumers that read
    # it; the two fields under it split the same number into a refusal the
    # programme has to answer and a wait it has to chase.
    total_ict_remained: int
    total_ict_rejected: int = 0
    total_ict_pending: int = 0
    total_cra_approval: int
    total_cra_remained: int
    total_cra_rejected: int = 0
    total_cra_pending: int = 0


class AcceptanceAnalysis(BaseModel):
    """Work-item (site) and village level cross tabs of ICT vs CRA approval."""

    sites_ict_full: int
    sites_cra_full: int
    sites_ict_and_cra_full: int
    sites_ict_not_cra: int
    sites_cra_not_ict: int
    villages_ict_not_cra: int
    villages_cra_not_ict: int
    # Villages finished with both authorities — the "fully accepted" headline.
    villages_both_approved: int = 0
    # The four states one village can be in, from acceptance_workflow's own
    # queue buckets. Exclusive and exhaustive, so they sum to
    # AcceptanceKpis.total_dt_done_villages and can be read as one bar — which
    # "approved vs remained" could not, because remained was a residual that
    # merged a refusal, a wait and a village nobody had ever filed.
    villages_accepted: int = 0
    villages_needs_attention: int = 0
    villages_in_review: int = 0
    villages_not_filed: int = 0
    # Remaining, split the way the KPI band shows it: a refusal somebody has
    # to answer, and a wait somebody has to chase. The pair sums to
    # total_dt_done_villages - villages_accepted exactly.
    villages_rejected: int = 0
    villages_remained: int = 0


class ProvinceAcceptanceRow(BaseModel):
    """Per-province ICT & CRA approval status."""

    name: str
    # So a figure in this row can open the villages it counted, scoped to this
    # province. Null only for a site with no province on it.
    province_id: int | None = None
    # ``total`` is the DT-Done هدف universe — the villages acceptance can act
    # on, and the denominator of every percentage here. ``total_villages`` is
    # every هدف village in the province, drive-tested or not: the two together
    # say how much of the province is even eligible yet.
    total: int
    total_villages: int = 0
    ict_approved: int
    ict_remained: int
    ict_approved_pct: float
    ict_remained_pct: float
    cra_approved: int
    cra_remained: int
    cra_approved_pct: float
    cra_remained_pct: float
    # The oldest wait among this province's villages still sitting with each
    # authority. None when nothing is pending there — which is not zero days.
    # The *authority* clock: what you quote to the office you are calling.
    ict_oldest_days: int | None = None
    cra_oldest_days: int | None = None
    # The *programme* clock: the oldest outstanding village measured from its
    # drive test, and the distribution behind it. Unlike the pair above, these
    # are defined for a village nobody has ever filed — which is the case the
    # authority clock could not see. Each bucket map counts every village
    # outstanding with that authority, so it sums to ``*_remained``.
    ict_oldest_age_days: int | None = None
    cra_oldest_age_days: int | None = None
    ict_age_buckets: dict[str, int] = Field(default_factory=dict)
    cra_age_buckets: dict[str, int] = Field(default_factory=dict)
    # Outstanding split into its two disjoint halves, each aged on the same
    # clock. Refused and unanswered are different conversations, and the pair
    # sums back to the combined map above — which rejected-versus-remained
    # could not, one being a subset of the other.
    ict_rejected: int = 0
    ict_pending: int = 0
    cra_rejected: int = 0
    cra_pending: int = 0
    ict_rejected_oldest_age_days: int | None = None
    ict_pending_oldest_age_days: int | None = None
    cra_rejected_oldest_age_days: int | None = None
    cra_pending_oldest_age_days: int | None = None
    ict_rejected_age_buckets: dict[str, int] = Field(default_factory=dict)
    ict_pending_age_buckets: dict[str, int] = Field(default_factory=dict)
    cra_rejected_age_buckets: dict[str, int] = Field(default_factory=dict)
    cra_pending_age_buckets: dict[str, int] = Field(default_factory=dict)


class ContractorAcceptanceKpis(AcceptanceKpis):
    """A contractor's KPIs, with its villages in acceptance (UEP-38)."""

    in_acceptance: int


class AcceptanceOverview(BaseModel):
    kpis: ContractorAcceptanceKpis | AcceptanceKpis
    analysis: AcceptanceAnalysis
    provinces: list[ProvinceAcceptanceRow]


class AcceptanceSiteRow(BaseModel):
    """One site behind a dashboard figure, with the villages it counted on it.

    ``villages`` is this site's share of the figure; the four counts under it
    say what those villages are doing. They are counted over the same
    selection, so they never exceed it — and for a figure that is already one
    state (Approved, say) they are simply that state's own count.
    """

    site_id: int | None = None
    site_code: str | None = None
    province_id: int | None = None
    province: str = "—"
    villages: int
    village_names: list[str] = Field(default_factory=list)
    dt_done: int = 0
    approved: int = 0
    rejected: int = 0
    pending: int = 0


class AcceptanceSiteList(BaseModel):
    """The sites behind one figure on the Acceptance dashboard.

    ``total`` is the figure that was clicked — villages, not sites — computed
    before the page is cut, so the panel's headline count can be trusted
    against the card that opened it. ``rows`` is the current page of sites.
    """

    metric: str
    label: str
    total: int
    site_count: int
    rows: list[AcceptanceSiteRow]


# ----- Acceptance plan: the PM's monthly target, and the trend against it -----
class AcceptancePlanPeriod(BaseModel):
    """One version of MTN's monthly internal acceptance target."""

    shamsi_year: int
    shamsi_month: int
    label: str
    target_count: int
    set_by: str | None = None
    set_at: datetime | None = None
    note: str | None = None


class AcceptancePlanResponse(BaseModel):
    current: AcceptancePlanPeriod | None
    previous: AcceptancePlanPeriod | None
    history: list[AcceptancePlanPeriod]


class AcceptancePlanUpdate(BaseModel):
    shamsi_year: int
    shamsi_month: int
    target_count: int
    note: str | None = None


class AcceptanceTrendMonth(BaseModel):
    """One Shamsi month's acceptance pace: new this month, and running totals."""

    shamsi_year: int
    shamsi_month: int
    label: str
    ict_new: int
    cra_new: int
    fully_accepted_new: int
    ict_cumulative: int
    cra_cumulative: int
    fully_accepted_cumulative: int
    #: The plan: MTN's internal target for staff, the contractor's own
    #: approved Acceptance PIP for a contractor. None where there is none.
    target_monthly: int | None = None
    target_cumulative: int | None = None
    #: The contractors' approved Acceptance PIPs (summed, or one contractor's).
    pip_monthly: int | None = None
    pip_cumulative: int | None = None
    #: Same as ``target_cumulative``; kept for the dashboard that reads it.
    target_count: int | None


class AcceptanceTrendsResponse(BaseModel):
    months: list[AcceptanceTrendMonth]


# ----- /acceptance/progress: the Acceptance Dashboard's chart and month panel -----
class AcceptanceProgressToday(BaseModel):
    """The Tehran day the response was computed on, in Shamsi terms.

    Sent rather than worked out in the browser: the length of a Shamsi month
    is the server's to know (``core/jalali``).
    """

    shamsi_year: int
    shamsi_month: int
    day: int
    days_in_month: int


class AcceptanceProgressStream(BaseModel):
    """One stream's month: what was approved, and both plans for it.

    Every plan field is None -- never 0 -- when there is no plan for that
    month and stream, when plans are not available for the scope, and (the
    ``internal_*`` pair) when the caller may not see the Internal PIP.
    ``approved`` and ``approved_cumulative`` are None for a month that has
    not started (``is_future``).
    """

    approved: int | None
    approved_cumulative: int | None
    internal_plan: int | None = None
    internal_plan_cumulative: int | None = None
    contractor_plan: int | None = None
    contractor_plan_cumulative: int | None = None
    # UEP-41 (additive): each plan's actual over the plan's own scope (like
    # with like), its gap and today's expected figure.
    internal_actual: int | None = None
    contractor_actual: int | None = None
    internal_gap: int | None = None
    contractor_gap: int | None = None
    internal_expected_today: int | None = None
    contractor_expected_today: int | None = None
    # Staff only: in-scope DT contractors, and how many have an approved plan.
    contractors_with_plan: int | None = None
    contractors_total: int | None = None
    # Contractor only: their own plans (Monthly plan module's statuses).
    plans_waiting: int | None = None
    plan_submitted: bool | None = None
    contractor_plan_approved_on: str | None = None


class AcceptanceProgressMonth(BaseModel):
    shamsi_year: int
    shamsi_month: int
    #: The Shamsi month's name, e.g. مهر.
    label: str
    is_current: bool
    #: After the running month: plans only, nothing approved yet.
    is_future: bool = False
    days_in_month: int
    village: AcceptanceProgressStream
    ict: AcceptanceProgressStream
    cra: AcceptanceProgressStream


class AcceptanceProgress(BaseModel):
    today: AcceptanceProgressToday
    #: False when the view is narrowed to a province: plans are set for the
    #: whole programme, never per province.
    plans_available: bool
    #: False for a contractor, and for staff narrowed to one contractor.
    internal_visible: bool
    #: Every Shamsi year with a dated approval or a plan the caller may see,
    #: plus the current year, newest first (the dashboard's year dropdown).
    years: list[int] = []
    #: Oldest first. Without ``year`` the last is the running month; with it,
    #: Farvardin to Esfand of that year.
    months: list[AcceptanceProgressMonth]


# ---------- Admin Dashboard ----------
class AdminStatsOut(BaseModel):
    active_users_count: int
    active_contractors_count: int
    users_by_role: dict[str, int]
    users_without_province_access: int
    dormant_users: int


class LastCpmImportOut(BaseModel):
    filename: str
    imported_by: str | None = None
    created_at: datetime
    total_rows: int
    new_count: int
    changed_count: int


class SystemHealthOut(BaseModel):
    db_status: str  # ok | error
    alembic_current_revision: str | None = None
    alembic_head_revision: str | None = None
    alembic_mismatch: bool
    last_cpm_import: LastCpmImportOut | None = None
    pending_change_requests_count: int

    # UEP-25: the full System health page. Fields are only added, so the
    # Overview widget built on the ones above keeps working.
    summary: dict | None = None
    kubernetes_connected: bool = False
    kubernetes_message: str | None = None
    app: dict | None = None
    resources: dict | None = None
    database: dict | None = None
    backups: dict | None = None
    freshness: dict | None = None
    #: Admin only. PM and Viewer read System health without it.
    usage: dict | None = None


class AuditLogOut(BaseModel):
    """One audit entry, with the user resolved to a name.

    The field order is the order the requirements list them in, and the order
    the table renders: who, what, where, which record, when, what changed, from
    where, and whether it worked.
    """

    id: int
    user_id: int | None
    user_full_name: str | None = None
    username: str | None = None
    action: str
    module: str
    entity_type: str
    entity_id: int | None
    created_at: datetime
    old_value: dict | None = None
    new_value: dict | None = None
    reason: str | None = None
    ip_address: str | None = None
    result: str


class AuditLogListOut(BaseModel):
    total_count: int
    items: list[AuditLogOut]


# ---------------------------------------------------------------------------
# Contractor monthly plan (PIP)
#
# The bounds these schemas enforce are imported from the service that enforces
# them rather than written out again, so a schema and its rule cannot drift
# apart -- the failure mode being a 422 the service would have allowed, or
# worse, a 200 the service then refuses.
# ---------------------------------------------------------------------------
class MonthlyPlanOut(ORMModel):
    """One version of one contractor's plan for one month."""

    id: int
    contractor_id: int
    stream: str
    shamsi_year: int
    shamsi_month: int
    version: int
    is_current: bool
    committed_count: int | None
    status: str
    is_default: bool
    submitted_by: int | None
    submitted_at: datetime | None
    decided_by: int | None
    decided_at: datetime | None
    return_comment: str | None
    revision_reason: str | None = None
    revision_comment: str | None = None
    #: Set when the PM approved a different number: what was asked for, and
    #: why it was changed. ``committed_count`` is then the approved figure.
    asked_count: int | None = None
    decision_comment: str | None = None
    #: Handed in after day 3 of the month it covers. Derived from
    #: ``submitted_at``, not stored -- see services/monthly_plan.is_late.
    is_late: bool = False


class PlanningMonth(BaseModel):
    """The month being submitted: the number, its standing, and the clock.

    Everything about the month the contractor is filing *for*, in one place,
    so the form has one object to read rather than a plan that may be null and
    five sibling fields that describe it anyway.

    ``days_remaining`` is computed here rather than in the browser because the
    arithmetic needs the length of a Shamsi month, and the platform's rule is
    that one implementation converts dates and it is the server's.
    """

    shamsi_year: int
    shamsi_month: int
    shamsi_month_name: str
    #: "مهر 1405" — the month as a person reads it.
    label: str
    stream: str = "DT"
    version: int | None = None
    #: None when nothing has been filed. Not an error and not a 404: on day
    #: one of the month it is the normal state, and it is the state the form
    #: most needs to render.
    status: str | None = None
    committed_count: int | None = None
    return_comment: str | None = None
    #: The PM who wrote that comment, by display name. The comment is the
    #: first thing the contractor should read and "somebody sent this back"
    #: is a worse thing to be told than who did.
    returned_by: str | None = None
    deadline_shamsi: str
    deadline_gregorian: date
    deadline_passed: bool
    is_late: bool = False
    #: Signed: negative once the deadline is behind us. "Three days late" and
    #: "due today" are different things to be told.
    days_remaining: int
    #: The approved number this contractor is held to for the month, and its
    #: version. Differs from ``committed_count`` while a revision is pending
    #: or after one was returned: the approved number stays in force until a
    #: revision of it is approved. None when nothing has been approved.
    in_force_count: int | None = None
    in_force_version: int | None = None
    #: On a revision request: why the contractor asked.
    revision_reason: str | None = None
    revision_comment: str | None = None
    #: On an approved plan the PM changed: the number the contractor asked for
    #: and the PM's reason. ``in_force_count`` is then what was approved.
    asked_count: int | None = None
    decision_comment: str | None = None
    #: Whether an approved plan for this month may still be revised -- the
    #: running month, up to the end of day 15, Tehran time.
    revision_open: bool = False


class MonthStanding(BaseModel):
    """Where the contractor stands in the month now running.

    The three figures, and the split behind the first of them. They come from
    the computation the stream's dashboard reads (``DriveTestAnalytics.scorecard``
    for DT, ``acceptance_progress`` for the village streams), so this screen and
    that one cannot report different numbers for the same contractor and month.
    """

    shamsi_year: int
    shamsi_month: int
    shamsi_month_name: str
    label: str
    #: Sites held this month: ``carried_in + newly_assigned``. A stock, not a
    #: flow — two months of it cannot be added together, because a site open
    #: across both is in both.
    assignment: int
    carried_in: int
    newly_assigned: int
    #: None, never 0. A contractor with no approved plan has not committed to
    #: nothing, they have not committed.
    pip: int | None = None
    delivered: int
    #: Days elapsed over days in the Shamsi month, as a percentage. Display
    #: only — nothing decides anything from it.
    pace_pct: float


class PlanMonthPoint(BaseModel):
    """One month on the contractor's six-month chart.

    No percentages: a percentage is a way of drawing two numbers that are
    already here, and computing it on both sides of the wire is how the two
    come to disagree. The screen divides.
    """

    shamsi_year: int
    shamsi_month: int
    shamsi_month_name: str
    label: str
    assignment: int
    pip: int | None = None
    delivered: int
    #: True on the last entry only — the month still being worked on, whose
    #: figures are not final.
    in_progress: bool = False


class MonthlyPlanContext(BaseModel):
    """This month's plan plus what the SC needs in order to fill it in.

    One response rather than four calls, because it is all one screen: the
    number being submitted, where the running month stands, and the six months
    behind it.

    The four fields above ``planning`` are the response's older shape and are
    kept so that nothing reading ``/pip/my`` breaks; the screen reads the
    blocks below them.
    """

    shamsi_year: int
    shamsi_month: int
    shamsi_month_name: str
    #: The caller's own company.
    contractor_name: str | None = None
    plan: MonthlyPlanOut | None = None
    previous_month_committed: int | None = None
    open_assignments: int
    deadline_shamsi: str
    deadline_gregorian: date
    deadline_passed: bool
    planning: PlanningMonth
    current_month: MonthStanding
    #: Oldest first, the running month last. Six entries unless the programme
    #: itself is younger than that.
    history: list[PlanMonthPoint] = []


class MonthlyPlanHistoryRow(BaseModel):
    """One month of a contractor's own history.

    ``committed_count`` is filled in only for an approved plan. A number that
    was submitted and not yet decided is a proposal, and showing it in a
    history of commitments would make it look like one.
    """

    shamsi_year: int
    shamsi_month: int
    shamsi_month_name: str
    committed_count: int | None = None
    status: str | None = None
    version: int | None = None


class MonthlyPlanQueueRow(BaseModel):
    """One contractor in the PM's queue for a month, whether they filed or not.

    Two months meet in this row and they are not the same month. The plan
    fields — ``committed_count``, ``status``, ``version`` — belong to the month
    being decided. The three figures below them belong to the month now
    running, and are what the PM is judging the proposal against: a number is
    credible or not in the light of what this company is holding and finishing
    right now.
    """

    contractor_id: int
    contractor_name: str
    plan_id: int | None = None
    status: str | None = None
    committed_count: int | None = None
    previous_month_committed: int | None = None
    version: int | None = None
    submitted_at: datetime | None = None
    is_late: bool = False
    return_comment: str | None = None
    #: The approved number in force for the month being decided. Differs
    #: from ``committed_count`` while a revision is pending: that is the
    #: number asked for, this is the one that stands until it is approved.
    in_force_count: int | None = None
    revision_reason: str | None = None
    revision_comment: str | None = None
    asked_count: int | None = None
    decision_comment: str | None = None
    #: Sites held in the month now running: carried in plus newly assigned.
    assignment: int = 0
    #: What was approved for the running month. None, never 0.
    pip: int | None = None
    #: Drive tests completed in the running month.
    delivered: int = 0


class MonthlyPlanQueueOut(BaseModel):
    """Every contractor's standing for the month being decided.

    ``current_month`` is the programme's own version of the three figures on
    each row — the same computation, summed — so the PM reads the month as a
    whole above the companies that make it up.
    """

    shamsi_year: int
    shamsi_month: int
    shamsi_month_name: str
    #: "مهر 1405" — the month being decided, as a person reads it.
    label: str
    stream: str = "DT"
    deadline_shamsi: str
    deadline_passed: bool
    days_remaining: int
    current_month: MonthStanding
    rows: list[MonthlyPlanQueueRow]


class ScorecardRow(BaseModel):
    """One contractor inside one month of the scorecard."""

    contractor_id: int
    name: str | None
    #: None, never 0 — a contractor with no approved plan has not committed to
    #: nothing, they have not committed, and the three percentages below are
    #: None with it rather than reporting a failure that has not happened.
    pip: int | None
    carried_in: int
    newly_assigned: int
    available: int
    delivered: int
    released: int
    carried_out: int
    achievement_percent: float | None
    execution_percent: float | None
    coverage_percent: float | None


class ScorecardMonth(BaseModel):
    shamsi_year: int
    shamsi_month: int
    shamsi_month_name: str
    pip: int
    carried_in: int
    newly_assigned: int
    available: int
    delivered: int
    released: int
    carried_out: int
    achievement_percent: float | None
    coverage_percent: float | None
    execution_percent: float | None
    committed_contractors: int
    uncommitted_contractors: int
    rows: list[ScorecardRow]


class ScorecardOut(BaseModel):
    """Several Shamsi months of commitment against delivery.

    ``summable`` and ``balances`` are part of the payload because the
    distinction is not cosmetic: ``carried_in``, ``available`` and
    ``carried_out`` are balances, and a site open for three months appears in
    all three of their months. Adding a balance column down the page counts
    that site three times. Only the flows in ``summable`` may be totalled.
    """

    months: list[ScorecardMonth]
    summable: list[str]
    balances: list[str]
    is_contractor: bool


class PlanRevision(BaseModel):
    """One version of one contractor's plan, in the order it happened.

    Who did what and when: ``submitted_*`` is the contractor's act (handing
    the plan in, or asking for the revision), ``decided_*`` the PM's
    (approving or returning it).
    """

    version: int
    status: str
    committed_count: int | None
    is_current: bool
    #: The approved version this contractor is held to. Exactly one row
    #: carries it once anything has been approved.
    in_force: bool = False
    is_late: bool
    return_comment: str | None
    revision_reason: str | None = None
    revision_comment: str | None = None
    submitted_by: str | None = None
    submitted_at: datetime | None = None
    submitted_shamsi: str | None
    decided_at: datetime | None = None
    decided_shamsi: str | None
    decided_by: str | None


class PlanRevisionsOut(BaseModel):
    contractor_id: int
    contractor_name: str
    stream: str = "DT"
    shamsi_year: int
    shamsi_month: int
    shamsi_month_name: str
    revisions: list[PlanRevision]


# ----- /pip/overview: the PM's Monthly Plan page, both streams -----
class HitCount(BaseModel):
    """Closed months where Delivered >= PIP, out of months that had a PIP."""

    hit: int
    of: int


class OverviewKpis(BaseModel):
    assignment: int | None = None
    internal_pip: int | None = None
    contractor_pip: int | None = None
    gap_vs_internal: int | None = None
    delivered: int
    achievement_percent: float | None = None
    expected_by_today: int | None = None
    pace_diff: int | None = None


class OverviewAllContractors(BaseModel):
    assignment: int | None = None
    pip: int | None = None
    delivered: int
    diff: int | None = None
    plans_approved: int
    plans_total: int
    hit_last_6: HitCount


class OverviewRow(BaseModel):
    contractor_id: int
    name: str | None = None
    assignment: int | None = None
    pip: int | None = None
    delivered: int
    diff: int | None = None
    #: approved | awaiting_approval | returned | revision_requested | not_submitted
    status: str
    pip_above_assignment: bool | None = None
    hit_last_6: HitCount
    #: Month view only: this contractor's PIP spread over the month's days so
    #: far, and delivered minus it. None for a year, since start, or no PIP.
    expected_by_today: int | None = None
    pace_diff: int | None = None
    plan_id: int | None = None
    plan_status: str | None = None
    committed_count: int | None = None
    version: int | None = None
    in_force_count: int | None = None
    in_force_version: int | None = None
    revision_from: int | None = None
    revision_to: int | None = None
    revision_reason: str | None = None
    revision_comment: str | None = None
    return_comment: str | None = None
    is_late: bool = False


class OverviewTrendPoint(BaseModel):
    shamsi_year: int
    shamsi_month: int
    shamsi_month_name: str
    pip: int | None = None
    delivered: int
    hit: bool
    in_progress: bool


class OverviewYearContractor(BaseModel):
    id: int
    name: str | None = None
    #: None when the contractor had no approved plan that month, never 0.
    plan: int | None = None
    delivered: int


class OverviewYearMonth(BaseModel):
    """One row of the History table (``period=year`` only)."""

    shamsi_year: int
    shamsi_month: int
    shamsi_month_name: str
    #: The contractors' in-force plans summed; None when nobody had one.
    plan: int | None = None
    #: None for a month still ahead.
    delivered: int | None = None
    #: The stream's Internal PIP. Staff only: None for a contractor.
    internal: int | None = None
    is_running: bool
    is_future: bool
    contractors: list[OverviewYearContractor]


class OverviewStream(BaseModel):
    stream: PlanStream
    kpis: OverviewKpis
    all_contractors: OverviewAllContractors
    rows: list[OverviewRow]
    trend: list[OverviewTrendPoint]
    #: ``period=year`` only: Farvardin to Esfand of the year asked for.
    months: list[OverviewYearMonth] | None = None


class OverviewAttention(BaseModel):
    contractor_id: int
    name: str
    stream: PlanStream
    #: not_submitted | awaiting_approval | revision_requested | pip_above_assignment
    kind: str
    label: str
    shamsi_year: int
    shamsi_month: int
    plan_id: int | None = None


class OverviewMonth(BaseModel):
    shamsi_year: int
    shamsi_month: int
    shamsi_month_name: str


class PipOverviewOut(BaseModel):
    period: Literal["month", "year", "since_start"]
    shamsi_year: int
    shamsi_month: int
    shamsi_month_name: str
    months: list[OverviewMonth]
    running_year: int
    running_month: int
    #: Today's day in the selected month; None unless it is the running month.
    day_of_month: int | None = None
    days_in_month: int
    revision_window_open: bool
    revisions_close_on: str | None = None
    #: None only for a stream left out with ``?streams=``; every stream is
    #: there when the parameter is not given.
    dt: OverviewStream | None
    acceptance: OverviewStream | None
    ict: OverviewStream | None
    cra: OverviewStream | None
    needs_attention: list[OverviewAttention]


#: A sanity ceiling on an internal target, well above any real programme
#: figure (the cumulative acceptance target counts every village ever
#: accepted), so a typo'd extra digits is refused rather than stored.
MAX_INTERNAL_TARGET = 1_000_000


class InternalTargetPeriod(BaseModel):
    """One version of one stream's MTN internal target.

    ``target_count`` is a monthly amount for every stream -- see
    ``models/acceptance_plan.py``. Shown as "Internal PIP".
    """

    stream: PlanStream
    shamsi_year: int
    shamsi_month: int
    shamsi_month_name: str
    version: int
    target_count: int
    set_by: str | None = None
    set_at: datetime | None = None
    note: str | None = None


class InternalTargetOut(BaseModel):
    stream: PlanStream
    shamsi_year: int
    shamsi_month: int
    shamsi_month_name: str
    current: InternalTargetPeriod | None
    previous: InternalTargetPeriod | None
    history: list[InternalTargetPeriod]


class InternalTargetWrite(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    stream: PlanStream
    shamsi_year: int = Field(alias="year", ge=MIN_SHAMSI_YEAR, le=MAX_SHAMSI_YEAR)
    shamsi_month: int = Field(alias="month", ge=1, le=12)
    target_count: int = Field(ge=0, le=MAX_INTERNAL_TARGET, strict=True)
    note: str | None = Field(default=None, max_length=MAX_RETURN_COMMENT)


class MonthlyPlanWrite(BaseModel):
    """Save or submit this month's plan.

    ``committed_count`` is optional because a draft may legitimately not have
    one yet; the service requires it when ``submit`` is true, which is the only
    moment it becomes a commitment.
    """

    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    shamsi_year: int = Field(alias="year", ge=MIN_SHAMSI_YEAR, le=MAX_SHAMSI_YEAR)
    shamsi_month: int = Field(alias="month", ge=1, le=12)
    #: DT unless said otherwise, so the screen that predates streams keeps
    #: filing the plan it always filed.
    stream: PlanStream = "DT"
    committed_count: int | None = Field(default=None, ge=0, le=MAX_COMMITTED_COUNT)
    submit: bool = False


class MonthlyPlanRevisionRequest(BaseModel):
    """Ask the PM to change an approved plan's number.

    ``committed_count`` is strict: a whole number sent as a JSON integer.
    ``12.5``, ``12.0`` and ``"12"`` are all refused rather than coerced -- a
    commitment is a count, and a value that needed converting is a value
    somebody did not mean to send. The stream is required, unlike on
    ``MonthlyPlanWrite``: there is no older caller to stay compatible with,
    and a revision aimed at the wrong stream is worse than a 422.
    """

    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    shamsi_year: int = Field(alias="year", ge=MIN_SHAMSI_YEAR, le=MAX_SHAMSI_YEAR)
    shamsi_month: int = Field(alias="month", ge=1, le=12)
    stream: PlanStream
    committed_count: int = Field(strict=True, ge=0, le=MAX_COMMITTED_COUNT)
    reason: RevisionReason
    #: Required when ``reason`` is OTHER; the service checks that, because it
    #: depends on another field.
    comment: str | None = Field(default=None, max_length=MAX_REVISION_COMMENT)


class MonthlyPlanReturn(BaseModel):
    """A PM sending a plan back. The comment is the point of the endpoint."""

    model_config = ConfigDict(extra="forbid")

    comment: str = Field(min_length=1, max_length=MAX_RETURN_COMMENT)


class MonthlyPlanApproveAdjusted(BaseModel):
    """A PM approving a different number from the one asked, with the reason."""

    model_config = ConfigDict(extra="forbid")

    committed_count: int = Field(strict=True, ge=0, le=MAX_COMMITTED_COUNT)
    comment: str = Field(min_length=1, max_length=MAX_RETURN_COMMENT)


UserOut.model_rebuild()
SessionResponse.model_rebuild()


# ---------------------------------------------------------------------------
# KPI & Performance
# ---------------------------------------------------------------------------
#
# The summary and contractor payloads are returned as plain dicts rather than
# being pinned to a response_model. They are one nested shape assembled in
# ``services/kpi.py`` and consumed by exactly one screen, and mirroring thirty
# derived fields here would be a second place for the metric definitions to
# live — which is precisely what the service's docstring exists to prevent.
# What is modelled below is what the *client sends*, because that is what has
# to be validated.


class ProvinceMappingOut(ORMModel):
    """One row of province ownership, open or closed."""

    id: int
    province_fa: str
    province_en: str
    cra_region: str
    pso_coordinator: str
    regional_manager: str
    effective_from: date
    effective_to: date | None


class ProvinceMappingWrite(BaseModel):
    """The three owner fields, for a correction (PUT) or reassignment (POST)."""

    cra_region: str = Field(min_length=1, max_length=60)
    pso_coordinator: str = Field(min_length=1, max_length=120)
    regional_manager: str = Field(min_length=1, max_length=120)


class ProvinceMappingReassign(ProvinceMappingWrite):
    """A reassignment also says when the handover takes effect.

    Defaults to today. Backdating is allowed as far as the start of the row
    being replaced; the service refuses anything earlier, because two rows in
    force at once would make every lens count that province twice.
    """

    effective_from: date | None = None


class KpiPersonLink(BaseModel):
    """Which person in the mapping a user account is. None unlinks it."""

    kpi_person_name: str | None = Field(default=None, max_length=120)


class KpiLinkableUser(ORMModel):
    """A Regional Manager or Coordinator account, and who it is linked to."""

    id: int
    username: str
    full_name: str
    role_name: str
    kpi_person_name: str | None


class ReassignRequest(BaseModel):
    """PM-only reassignment of one site (UEP-14 §5.6). A reason is required
    and lands in the audit log and the site's history."""

    contractor_id: int
    reason: str = Field(min_length=1, max_length=500)
