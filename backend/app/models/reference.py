"""Reference / master data and RBAC models."""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, String, Table, Column, Integer, false, func, true
from sqlalchemy.ext.hybrid import hybrid_property
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core import user_status
from app.core.database import Base


class Province(Base):
    __tablename__ = "provinces"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)

    # Which Coordinator and Regional Manager own this province, so a report
    # can offer "filter by coordinator/RM" without needing a village-level
    # attribution neither role actually carries (unlike a contractor, who is
    # attached to a work item directly). The coordinator is written only by
    # ``services/province_assignment`` (UEP-17), together with
    # ``province_mapping.pso_coordinator`` and the grants. Read
    # everywhere such a filter appears. Nullable:
    # a province can go unassigned, and a report filtering on it then simply
    # finds nothing there yet, rather than being blocked from loading.
    coordinator_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id"), nullable=True
    )
    regional_manager_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id"), nullable=True
    )

    coordinator: Mapped[User | None] = relationship(foreign_keys=[coordinator_user_id])
    regional_manager: Mapped[User | None] = relationship(
        foreign_keys=[regional_manager_user_id]
    )


class Region(Base):
    __tablename__ = "regions"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)


class Contractor(Base):
    __tablename__ = "contractors"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    # 'site' = execution contractor, 'drive_test' = DT contractor
    type: Mapped[str] = mapped_column(String(20), nullable=False, default="drive_test")
    active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    # UEP-84 (one switch until then): offered when that job is given out.
    # Hiding keeps every open site, history and login; ``active`` is a
    # different switch.
    show_in_hc: Mapped[bool] = mapped_column(Boolean, default=True, server_default=true(), nullable=False)
    show_in_dt: Mapped[bool] = mapped_column(Boolean, default=True, server_default=true(), nullable=False)
    show_in_acceptance: Mapped[bool] = mapped_column(Boolean, default=True, server_default=true(), nullable=False)
    show_in_plan: Mapped[bool] = mapped_column(Boolean, default=True, server_default=true(), nullable=False)
    # 'cpm' (created by the CPM import) | 'manual' (Admin · Contractors).
    source: Mapped[str] = mapped_column(String(10), default="cpm", server_default="cpm", nullable=False)


#: A job a contractor can be offered for -> its switch on ``Contractor``.
CONTRACTOR_JOBS = {
    "hc": Contractor.show_in_hc,
    "dt": Contractor.show_in_dt,
    "acceptance": Contractor.show_in_acceptance,
    "plan": Contractor.show_in_plan,
}


class ProblemCategory(Base):
    """Health-check problem categories. Admin-extendable without code changes.

    ``owner_role_id`` is the routing table for the health-check remediation
    loop: when a PM tags a Not-Ready site with a category, the fix is opened
    against that category's owning role. Because it is data rather than code,
    a new category needs no release — Admin adds the category row, points it
    at a role, and the queue appears for that role.
    """

    __tablename__ = "problem_categories"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), unique=True, nullable=False)
    active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    # Which role owns fixing this category, and how long they have.
    owner_role_id: Mapped[int | None] = mapped_column(ForeignKey("roles.id"))
    sla_days: Mapped[int] = mapped_column(Integer, default=7, nullable=False)

    owner_role: Mapped[Role | None] = relationship()

    @property
    def owner_role_name(self) -> str | None:
        return self.owner_role.name if self.owner_role else None


class Role(Base):
    __tablename__ = "roles"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    # True for the roles that own a health-check problem category (CPG Power,
    # CPG Rollout PM, Managed Service, NWG Planning). Guards ask "is this an
    # owner?" through this flag rather than comparing against a hardcoded list
    # of role names, so adding a fifth category-owner role stays a data change.
    is_category_owner: Mapped[bool] = mapped_column(
        Boolean, default=False, nullable=False
    )
    # UEP-25: roles are managed in Admin > Access. A role is a ready-made set
    # of features (role_feature_grants); these say what it is for.
    description: Mapped[str | None] = mapped_column(String(255))
    #: 'standard' | 'region' | 'work', or an app route such as '/explorer'.
    landing: Mapped[str] = mapped_column(
        String(80), default="standard", server_default="standard", nullable=False
    )
    #: Which data-area field the user form asks for: 'all', 'provinces',
    #: 'cra_regions', 'contractor', 'team_basket' or 'none'. Row scope itself is
    #: still decided by services/visibility.py; this never widens it.
    data_scope_type: Mapped[str] = mapped_column(
        String(20), default="all", server_default="all", nullable=False
    )
    #: The built-in roles. They cannot be deleted.
    is_system: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=false(), nullable=False
    )

    users: Mapped[list[User]] = relationship(back_populates="role")


# Association table: which provinces a user may see (row-level security).
user_province_access = Table(
    "user_province_access",
    Base.metadata,
    Column("user_id", Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
    Column("province_id", Integer, ForeignKey("provinces.id", ondelete="CASCADE"), primary_key=True),
)


class User(Base):
    """A person who signs in to the platform.

    Rows are never deleted. ``audit_logs.user_id``, ``hc_tasks.reviewed_by`` and
    both reviewer columns on ``work_items`` point here, so removing a user turns
    every health check they signed off into one reviewed by nobody -- the
    accountability trail goes anonymous exactly where it matters most. Ending
    someone's access is a :attr:`status` change; see ``core/user_status.py``.
    """

    __tablename__ = "users"

    #: Not a column. Set for one request by ``core.access.require_assign``: the
    #: assignment owner reads every province there, and nowhere else (UEP-114).
    assigns_everywhere = False

    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(80), unique=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)

    # Stored as two fields rather than one "full name", because they are two
    # facts. Letters address a person by family name, the operational reports
    # sort by it, and a single string forces every one of those to guess where
    # the boundary is -- a guess that is wrong for a good share of Persian
    # names. ``full_name`` below is derived, so nothing that reads it changed.
    first_name: Mapped[str] = mapped_column(String(80), nullable=False)
    family_name: Mapped[str] = mapped_column(String(80), nullable=False)

    # How an administrator reaches this person outside the platform -- to hand
    # over a temporary password, or to ask about an account they are about to
    # suspend. Optional, because the deployment has users who genuinely have no
    # work address, and unique when present, so two accounts cannot claim the
    # same mailbox. Not a login identifier: ``username`` remains the only one.
    email: Mapped[str | None] = mapped_column(String(255), unique=True)
    # Optional, and only shown to administrators: how to reach the person.
    phone: Mapped[str | None] = mapped_column(String(40))

    role_id: Mapped[int] = mapped_column(ForeignKey("roles.id"), nullable=False)
    role: Mapped[Role] = relationship(back_populates="users")

    # Contractor users are scoped to their own assigned work items.
    contractor_id: Mapped[int | None] = mapped_column(
        ForeignKey("contractors.id"), nullable=True
    )
    contractor: Mapped[Contractor | None] = relationship()

    # Admin / PM bypass province filtering entirely.
    sees_all_provinces: Mapped[bool] = mapped_column(
        Boolean, default=False, nullable=False
    )

    # Which person in ``province_mapping`` this account is, for the KPI &
    # Performance page. Read as a regional manager name for a RegionalManager
    # account and as a PSO coordinator name for a Coordinator account -- the
    # role decides which column it is matched against, so one column covers
    # both. Contractors need nothing here: ``contractor_id`` above already
    # names them, and it is the same value CPM carries in DT SC.
    #
    # A name rather than a foreign key, because the mapping deliberately
    # records people who may have no account at all, and a KPI lens has to keep
    # working for them. Nullable: an account that has not been linked yet is
    # refused the KPI page with a message saying so, rather than being shown
    # somebody else's provinces.
    kpi_person_name: Mapped[str | None] = mapped_column(String(120))

    # Active / Inactive / Suspended. See ``core/user_status.py`` for what each
    # means and why this replaced a boolean.
    status: Mapped[str] = mapped_column(
        String(20), default=user_status.ACTIVE, nullable=False, index=True
    )

    # UEP-41: "Mark all as read" in the notification center -- every feed item
    # at or before this moment is read (models/notification_read.py).
    notifications_read_all_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True)
    )

    # Who last moved this account between statuses, and when. Cleared on the
    # way back to Active, so a live account never carries a stale "suspended by
    # X on Y" -- the audit log is where the history of those moves lives.
    status_changed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True)
    )
    status_changed_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))

    # Set when an administrator resets the password to a temporary value. While
    # it is true the account can do exactly two things -- read its own profile
    # and set a new password -- so the credential the administrator saw is
    # never the one that stays on the account. Cleared by that password change.
    must_change_password: Mapped[bool] = mapped_column(
        Boolean, default=False, nullable=False
    )

    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    # Whether this person gets the Action Center's daily email digest. On by
    # default; each user may turn it off for themselves (PUT /me/notifications).
    email_digest_enabled: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default=true(), nullable=False
    )

    # Bumped whenever this account's credentials change. Access tokens carry
    # the value they were minted with, and a token whose value no longer
    # matches is refused -- which is what makes "reset the password" actually
    # end the sessions an attacker already holds. Without it a stolen token
    # stayed valid for its full eight hours after the password was changed,
    # and the only way to end it was rotating JWT_SECRET_KEY, which signs out
    # every user in the platform.
    token_version: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    @property
    def kpi_linked(self) -> bool:
        """Linked to a name in the province mapping (UEP-24 F11)."""
        return bool(self.kpi_person_name)

    @hybrid_property
    def full_name(self) -> str:
        """The person's name as one string, for display and for letters.

        Derived rather than stored. It used to be the only name column, and
        roughly twenty places read it -- the sidebar, the audit log, the CPM
        import summary, the acceptance letters. Keeping it as a property means
        splitting the column underneath changed none of them, and there is no
        second copy of the name to drift out of step with the first.
        """
        return f"{self.first_name} {self.family_name}".strip()

    @full_name.inplace.expression
    @classmethod
    def _full_name_expression(cls):
        """The same value in SQL, so it can still be selected and ordered by.

        ``+`` on two String columns compiles to the dialect's concatenation
        operator, which is ``||`` on both PostgreSQL and SQLite.
        """
        return func.trim(cls.first_name + " " + cls.family_name)

    @hybrid_property
    def active(self) -> bool:
        """Whether this account may sign in.

        The boolean this replaced was a column; it is now a reading of
        :attr:`status`. Kept because "is this user active" is genuinely the
        question most callers are asking, and spelling it out at each of them
        would put the definition of Active in a dozen places.
        """
        return user_status.may_sign_in(self.status)

    @active.inplace.expression
    @classmethod
    def _active_expression(cls):
        return cls.status.in_(user_status.SIGN_IN_STATUSES)

    provinces: Mapped[list[Province]] = relationship(
        secondary=user_province_access, lazy="selectin"
    )
