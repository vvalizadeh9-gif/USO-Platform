"""Core domain models: Site, WorkItem, Village and workflow entities."""
from __future__ import annotations

from datetime import date, datetime, timezone
from typing import TYPE_CHECKING

from sqlalchemy import (
    JSON,
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    false,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

if TYPE_CHECKING:
    # Only for the annotation on Village.acceptances below. Importing it at
    # runtime would be circular. It resolved anyway, because
    # `from __future__ import annotations` makes the annotation a string and
    # SQLAlchemy looks the name up in its own registry -- but nothing said so,
    # and a reader (or a linter) had no way to tell the name was defined.
    from app.models.acceptance import Acceptance


class Site(Base):
    __tablename__ = "sites"

    id: Mapped[int] = mapped_column(primary_key=True)
    site_code: Mapped[str] = mapped_column(String(50), index=True, nullable=False)
    temp_site_code: Mapped[str | None] = mapped_column(String(50), nullable=True)

    province_id: Mapped[int | None] = mapped_column(ForeignKey("provinces.id"), index=True)
    region_id: Mapped[int | None] = mapped_column(ForeignKey("regions.id"), index=True)

    county: Mapped[str | None] = mapped_column(String(120))
    district: Mapped[str | None] = mapped_column(String(120))
    rural_district: Mapped[str | None] = mapped_column(String(120))

    latitude: Mapped[float | None] = mapped_column(Float)
    longitude: Mapped[float | None] = mapped_column(Float)

    province = relationship("Province")
    region = relationship("Region")
    work_items: Mapped[list[WorkItem]] = relationship(back_populates="site")


class WorkItem(Base):
    """Aggregate root. Unique per (site, site_type)."""

    __tablename__ = "work_items"
    __table_args__ = (
        UniqueConstraint("site_id", "site_type", name="uq_site_type"),
        Index("ix_work_items_lifecycle_stage", "lifecycle_stage", "lifecycle_stage_since"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    site_id: Mapped[int] = mapped_column(ForeignKey("sites.id"), nullable=False, index=True)

    site_type: Mapped[str] = mapped_column(String(50), nullable=False)
    requested_technology: Mapped[str | None] = mapped_column(String(50))
    deployed_technology: Mapped[str | None] = mapped_column(String(50))

    project_name: Mapped[str | None] = mapped_column(String(150))
    overall_project: Mapped[str | None] = mapped_column(String(150))
    pm_name: Mapped[str | None] = mapped_column(String(150))
    equipment_type: Mapped[str | None] = mapped_column(String(120))
    operator: Mapped[str | None] = mapped_column(String(120))
    power_status: Mapped[str | None] = mapped_column(String(120))
    monthly_plan: Mapped[str | None] = mapped_column(String(120))

    referral_letter_number: Mapped[str | None] = mapped_column(String(120))
    referral_date_shamsi: Mapped[str | None] = mapped_column(String(30))
    referral_date_gregorian: Mapped[date | None] = mapped_column(Date)
    launch_date_shamsi: Mapped[str | None] = mapped_column(String(30))
    launch_date_gregorian: Mapped[date | None] = mapped_column(Date)

    # Last completed stage from CPM column X (آخرین مرحله انجام شده).
    # Master field (A..AU) — refreshed on every monthly import. Drives the
    # "on-air" KPIs. Stored normalised (underscores), e.g. راه_اندازی_دائم.
    last_stage: Mapped[str | None] = mapped_column(String(60))

    # Derived lifecycle stage (see workflow service).
    current_stage: Mapped[str] = mapped_column(
        String(50), default="New", nullable=False
    )

    # ----- Drive Test Project fields (CPM cols AV..AZ) -----
    # Seeded ONCE from the first CPM import, then maintained inside the app.
    # These power the Drive Test Project dashboard, independent of the
    # workflow-driven drive_tests table.
    dt_sc_contractor_id: Mapped[int | None] = mapped_column(
        ForeignKey("contractors.id"), index=True
    )
    dt_status: Mapped[str | None] = mapped_column(String(20))  # Done|Problematic|None
    dt_problem_category: Mapped[str | None] = mapped_column(String(120))
    dt_date_gregorian: Mapped[date | None] = mapped_column(Date)

    # The site's execution contractor, CPM column 31 (پیمانکار اجرایی سایت).
    # A master field: refreshed on every import, unlike the DT block above.
    site_contractor_id: Mapped[int | None] = mapped_column(
        ForeignKey("contractors.id"), index=True
    )

    # UEP-28: the open journey step (index in explorer_journey.STEP_ORDER,
    # 6 = acceptance done) and the day its clock started. A cache of the
    # record page's step facts, kept by services.lifecycle_stage so the
    # Explorer list can sort every site by stage in SQL.
    lifecycle_stage: Mapped[int | None] = mapped_column(SmallInteger)
    lifecycle_stage_since: Mapped[date | None] = mapped_column(Date)

    # UEP-130: villages CPM added after the drive test are being tested. The site
    # stays DT done with its first date; the second test is a RepeatDriveTest.
    repeat_test_open: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false(), nullable=False)

    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    site: Mapped[Site] = relationship(back_populates="work_items")
    dt_sc_contractor = relationship("Contractor", foreign_keys=[dt_sc_contractor_id])
    site_contractor = relationship("Contractor", foreign_keys=[site_contractor_id])
    # NOTE: no default eager loading here (deliberately). Loading the full
    # villages+acceptances graph is expensive and most endpoints (work item
    # list, work item detail, CPM admin, etc.) never touch it. The acceptance
    # screens that DO need it request it explicitly via selectinload().
    # A village the CPM took off the site keeps its row, and its history, but is
    # not one of the site's villages any more (UEP-117).
    villages: Mapped[list[Village]] = relationship(
        back_populates="work_item",
        primaryjoin="and_(WorkItem.id == Village.work_item_id, Village.deleted_at.is_(None))",
    )
    health_checks: Mapped[list[HealthCheck]] = relationship(back_populates="work_item")
    hc_tasks = relationship(
        "HcTask", back_populates="work_item", viewonly=False
    )
    assignments: Mapped[list[Assignment]] = relationship(back_populates="work_item")
    drive_tests: Mapped[list[DriveTest]] = relationship(back_populates="work_item")


class Village(Base):
    """Only pure هدف villages get a row here; every other classification is
    dropped on import (see cpm_columns.is_pure_target)."""

    __tablename__ = "villages"

    id: Mapped[int] = mapped_column(primary_key=True)
    work_item_id: Mapped[int] = mapped_column(
        ForeignKey("work_items.id"), nullable=False, index=True
    )
    village_code: Mapped[str | None] = mapped_column(String(50))
    village_name: Mapped[str | None] = mapped_column(String(150))
    # Raw هدف/اقماری classification from CPM column AD (target_flag). Imports
    # now store only the exact هدف value, so on fresh data this column is
    # effectively constant; it is kept because rows written by earlier, laxer
    # imports may still hold a sub-flag ("هدف (Verbally)" and friends), and the
    # Acceptance dashboard filters on it (see cpm_columns.is_pure_target).
    target_classification: Mapped[str | None] = mapped_column(String(60))
    households: Mapped[int | None] = mapped_column(Integer)
    population: Mapped[int | None] = mapped_column(Integer)
    # The village's own شهرستان / بخش / دهستان (UEP-21). Sites carry the first
    # row's values, but one site's villages can sit in different counties, and
    # the ICT submission list names each village's own. Refreshed by every CPM
    # import; NULL until then, and readers fall back to the site's.
    county: Mapped[str | None] = mapped_column(String(120))
    district: Mapped[str | None] = mapped_column(String(120))
    rural_district: Mapped[str | None] = mapped_column(String(120))
    latitude: Mapped[float | None] = mapped_column(Float)
    longitude: Mapped[float | None] = mapped_column(Float)
    # UEP-63: the Mojri import run that lists this DT-done village as sent to
    # ICT. Counted as already sent: no SubmissionItem, no sent date.
    counted_as_sent_import_id: Mapped[int | None] = mapped_column(
        ForeignKey("mojri_import_runs.id")
    )

    # UEP-64: CPM's ICT Status / CRA Status cells (BA, BI) as typed: Reject,
    # Pending, Remain, WF Letter... Not a verdict (that is ``acceptances``):
    # Status shows it as the reason a village is not approved yet when UEP
    # has no category. Refreshed by every CPM import; a blank cell keeps it.
    cpm_ict_status: Mapped[str | None] = mapped_column(String(60))
    cpm_cra_status: Mapped[str | None] = mapped_column(String(60))

    # Where this village stands with each authority, as the acceptance queue
    # reads it: Approved | Rejected | Returned | Pending | NotFiled.
    #
    # A cache, not a fact. The truth is derived from ``acceptances`` and
    # ``acceptance_submissions`` by acceptance_workflow.authority_status(), and
    # these two columns are written through in the same transaction as every
    # state change that could alter them. They exist because the My Work queue
    # groups, filters, sorts and counts four hundred villages per contractor,
    # and doing that in Python means loading the whole acceptance graph to
    # answer "how many need attention".
    #
    # If they are ever suspected of drift, the fix is to recompute them from
    # the submissions — never to treat them as the record.
    ict_status: Mapped[str] = mapped_column(
        String(20), default="NotFiled", server_default="NotFiled",
        nullable=False, index=True,
    )
    cra_status: Mapped[str] = mapped_column(
        String(20), default="NotFiled", server_default="NotFiled",
        nullable=False, index=True,
    )

    # UEP-130: waits for its site's repeat drive test, so it is not
    # drive-tested yet although the site is.
    awaiting_test: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false(), nullable=False)

    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # When the CPM import first stored this village (UEP-14 §4). A village
    # seen after its site was assigned or DT done is "new" to that site.
    # Set on insert: the CPM import (and an accepted CPM village change) are
    # what create villages.
    first_seen_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )

    work_item: Mapped[WorkItem] = relationship(back_populates="villages")
    # See note above — no default eager load; opt in explicitly per query.
    acceptances: Mapped[list[Acceptance]] = relationship(back_populates="village")


class HealthCheck(Base):
    __tablename__ = "health_checks"

    id: Mapped[int] = mapped_column(primary_key=True)
    work_item_id: Mapped[int] = mapped_column(
        ForeignKey("work_items.id"), nullable=False, index=True
    )
    status: Mapped[str] = mapped_column(String(20), nullable=False)  # Ready|Problematic
    problem_category_id: Mapped[int | None] = mapped_column(
        ForeignKey("problem_categories.id")
    )
    comment: Mapped[str | None] = mapped_column(Text)
    checked_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    checked_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    work_item: Mapped[WorkItem] = relationship(back_populates="health_checks")
    problem_category = relationship("ProblemCategory")


class Assignment(Base):
    __tablename__ = "assignments"
    __table_args__ = (
        # One contractor holds a site at a time (UEP-94).
        Index(
            "uq_assignments_one_active",
            "work_item_id",
            unique=True,
            postgresql_where=text("is_active"),
            sqlite_where=text("is_active"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    work_item_id: Mapped[int] = mapped_column(
        ForeignKey("work_items.id"), nullable=False, index=True
    )
    assignment_type: Mapped[str] = mapped_column(String(20), nullable=False)  # first|official
    contractor_id: Mapped[int] = mapped_column(
        ForeignKey("contractors.id"), nullable=False, index=True
    )
    assigned_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    assigned_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    remarks: Mapped[str | None] = mapped_column(Text)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    # 1 for the first assignment of a site's drive test; a send back opens
    # the next round with the same contractor and a new clock (UEP-14 §3.5).
    round_no: Mapped[int] = mapped_column(Integer, default=1, server_default="1", nullable=False)

    # A contractor hands the site back before attempting DT (road blocked,
    # site down, access denied, etc). The assignment stays active/visible to
    # the coordinator/PM queue but is flagged so it surfaces distinctly from
    # a normal in-progress assignment — see workflow.STAGE_RETURNED. Cleared
    # implicitly whenever a new assignment supersedes this one.
    returned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    return_reason: Mapped[str | None] = mapped_column(Text)
    # UEP-29: written by Admin > Data import ("import") or in the app ("app").
    source: Mapped[str] = mapped_column(
        String(10), server_default="app", nullable=False
    )
    import_batch_id: Mapped[int | None] = mapped_column(
        ForeignKey("import_batches.id"), index=True
    )

    work_item: Mapped[WorkItem] = relationship(back_populates="assignments")
    contractor = relationship("Contractor")


class AssignmentVillage(Base):
    """The villages a DT assignment covered when it was made (UEP-14 §4)."""

    __tablename__ = "assignment_villages"

    assignment_id: Mapped[int] = mapped_column(ForeignKey("assignments.id"), primary_key=True)
    village_id: Mapped[int] = mapped_column(ForeignKey("villages.id"), primary_key=True)



class DriveTest(Base):
    __tablename__ = "drive_tests"
    __table_args__ = (
        # One drive test waiting for review per site (UEP-24 F2).
        Index(
            "uq_drive_tests_one_submitted",
            "work_item_id",
            unique=True,
            postgresql_where=text("status = 'Submitted'"),
            sqlite_where=text("status = 'Submitted'"),
        ),
        # UEP-43b: Daybook reads confirmations by when they were recorded.
        Index("ix_drive_tests_reviewed_at", "coordinator_reviewed_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    work_item_id: Mapped[int] = mapped_column(
        ForeignKey("work_items.id"), nullable=False, index=True
    )
    execution_date: Mapped[date | None] = mapped_column(Date)
    # When the contractor handed it in, which is not the same fact as
    # ``execution_date`` -- a drive test driven three weeks ago can be
    # submitted today, and the review queue ages on the submission.
    #
    # Set explicitly rather than read off ``created_at``: that column's server
    # default is truncated to the second by both PostgreSQL and SQLite, so two
    # events a fraction of a second apart could order backwards in the site
    # timeline, which is the one place order is the whole point.
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    report_link: Mapped[str | None] = mapped_column(String(500))
    status: Mapped[str] = mapped_column(
        String(20), default="Submitted", nullable=False
    )  # Submitted|Approved|Rejected|Returned|Superseded
    # Superseded (UEP-24 F2): a duplicate submission replaced by a later one.
    # Counted nowhere, shown in history. At most one Submitted row per work
    # item, held by the partial unique index ``uq_drive_tests_one_submitted``.

    coordinator_reviewed_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    coordinator_reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    coordinator_comment: Mapped[str | None] = mapped_column(Text)
    # UEP-40: what the contractor changed, required when resending a drive
    # test that was sent back; empty on a first submission.
    contractor_comment: Mapped[str | None] = mapped_column(Text)

    pm_reviewed_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    pm_reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    pm_comment: Mapped[str | None] = mapped_column(Text)

    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    # UEP-29: written by Admin > Data import ("import") or in the app ("app").
    source: Mapped[str] = mapped_column(
        String(10), server_default="app", nullable=False
    )
    import_batch_id: Mapped[int | None] = mapped_column(
        ForeignKey("import_batches.id"), index=True
    )

    work_item: Mapped[WorkItem] = relationship(back_populates="drive_tests")
    evidence: Mapped[list[DriveTestEvidence]] = relationship(
        back_populates="drive_test", lazy="selectin",
        cascade="all, delete-orphan",
    )


class DriveTestEvidence(Base):
    """One file attached to a drive-test submission.

    The same shape as ``acceptance_evidence`` and sharing its store, because it
    is the same problem: a reviewer has to approve something, and a date on its
    own is not something anyone can check. ``report_link`` -- a free-text URL
    nobody ever filled in -- was all a drive test carried before this.

    The bytes live in ``stored_files``; only metadata is here. ``sha256`` makes a
    stored file checkable against what was received, and makes the same report
    uploaded twice recognisable as one thing.
    """

    __tablename__ = "drive_test_evidence"

    id: Mapped[int] = mapped_column(primary_key=True)
    drive_test_id: Mapped[int] = mapped_column(
        ForeignKey("drive_tests.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    stored_path: Mapped[str] = mapped_column(String(500), nullable=False)
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    content_type: Mapped[str | None] = mapped_column(String(100))
    size_bytes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    uploaded_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    uploaded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    # UEP-52: the village this SSV report is for. Null on files stored before
    # UEP-52, which were never tied to a village.
    village_id: Mapped[int | None] = mapped_column(
        ForeignKey("villages.id", ondelete="SET NULL", name="fk_drive_test_evidence_village_id"), index=True
    )
    # UEP-85: the Resolution 283 result (services/dt_report_check). Null on
    # reports sent before every report was checked.
    report_check: Mapped[dict | None] = mapped_column(JSON)

    drive_test: Mapped[DriveTest] = relationship(back_populates="evidence")


class RepeatDriveTest(Base):
    """A second drive test of a finished site, for the villages CPM added after
    the first (UEP-130). The site stays drive tested and counts once; this row
    is the record of the second one. At most one is open per site."""

    __tablename__ = "repeat_drive_tests"
    __table_args__ = (
        Index("uq_repeat_drive_test_open", "work_item_id", unique=True,
              postgresql_where=text("closed_at IS NULL"), sqlite_where=text("closed_at IS NULL")),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    work_item_id: Mapped[int] = mapped_column(
        ForeignKey("work_items.id", ondelete="CASCADE"), nullable=False, index=True)
    opened_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    villages_before: Mapped[int] = mapped_column(Integer, nullable=False)
    #: The first drive test: its day and who did it. They decide the PO.
    first_test_on: Mapped[date | None] = mapped_column(Date)
    first_contractor_id: Mapped[int | None] = mapped_column(ForeignKey("contractors.id"))
    #: Closed with ``drive_test_id`` once approved; without one when it was
    #: called off, because CPM took the villages back.
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    second_test_on: Mapped[date | None] = mapped_column(Date)
    contractor_id: Mapped[int | None] = mapped_column(ForeignKey("contractors.id"))
    drive_test_id: Mapped[int | None] = mapped_column(ForeignKey("drive_tests.id"))

    villages: Mapped[list[RepeatDriveTestVillage]] = relationship(
        lazy="selectin", cascade="all, delete-orphan")


class RepeatDriveTestVillage(Base):
    """One village of a repeat drive test."""

    __tablename__ = "repeat_drive_test_villages"

    repeat_id: Mapped[int] = mapped_column(
        ForeignKey("repeat_drive_tests.id", ondelete="CASCADE"), primary_key=True)
    village_id: Mapped[int] = mapped_column(
        ForeignKey("villages.id", ondelete="CASCADE"), primary_key=True)
    #: CPM listed it as Aghmari before: part of the first job, so no new PO.
    was_aghmari: Mapped[bool] = mapped_column(Boolean, nullable=False)


class DriveTestReport(Base):
    """A village's checked report that waits for its drive test to be sent (UEP-85).

    Reports are uploaded and checked one by one, before the drive test is sent;
    sending turns the row into a ``DriveTestEvidence`` and removes it. Only a
    report that passed Resolution 283 is kept, one for each village.
    """

    __tablename__ = "drive_test_reports"

    id: Mapped[int] = mapped_column(primary_key=True)
    work_item_id: Mapped[int] = mapped_column(
        ForeignKey("work_items.id", ondelete="CASCADE"), nullable=False, index=True)
    village_id: Mapped[int] = mapped_column(
        ForeignKey("villages.id", ondelete="CASCADE"), nullable=False, unique=True)
    sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    stored_path: Mapped[str] = mapped_column(String(500), nullable=False)
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    content_type: Mapped[str | None] = mapped_column(String(100))
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    uploaded_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    uploaded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    report_check: Mapped[dict] = mapped_column(JSON, nullable=False)
