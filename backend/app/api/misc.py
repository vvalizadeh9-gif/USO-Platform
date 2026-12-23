"""Notification and reference data endpoints."""
from typing import Literal

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.services import cpm_columns
from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.acceptance import Notification
from app.models.reference import (
    CONTRACTOR_JOBS,
    Contractor,
    ProblemCategory,
    Province,
    Role,
    User,
)
from app.schemas import (
    ContractorOut,
    ProblemCategoryOut,
    ProvinceOut,
    RoleOut,
    UserOptionOut,
)

router = APIRouter(tags=["misc"])


@router.post("/notifications/{notification_id}/read")
def mark_read(
    notification_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    notif = db.get(Notification, notification_id)
    if notif and notif.user_id == user.id:
        notif.is_read = True
        db.commit()
    return {"status": "ok"}


# ---------------- Reference data (for dropdowns) ----------------
@router.get("/reference/provinces", response_model=list[ProvinceOut])
def list_provinces(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    """Return only the 31 canonical Iranian provinces.

    Older databases may still contain stray province rows created before
    canonical mapping existed (site codes / work-item strings that leaked into
    the استان column). We filter to the canonical set here so "Grant province
    access" always shows exactly the 31 real provinces, never junk.
    """
    from app.services.cpm_columns import CANONICAL_PROVINCE_BY_NORM, normalize_persian

    provinces = db.query(Province).order_by(Province.name).all()
    return [
        p for p in provinces
        if normalize_persian(p.name) in CANONICAL_PROVINCE_BY_NORM
    ]


@router.get("/reference/roles", response_model=list[RoleOut])
def list_roles(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    return db.query(Role).order_by(Role.id).all()


@router.get("/reference/contractors", response_model=list[ContractorOut])
def list_contractors(
    job: Literal["hc", "dt", "acceptance", "plan"] | None = None,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    """``job``: only those offered for it (Admin > Contractors)."""
    # A status word (Done, Ongoing, ...) is never a company, even if an old
    # import left a row for it.
    query = db.query(Contractor).filter(Contractor.active.is_(True))
    if job is not None:
        query = query.filter(CONTRACTOR_JOBS[job].is_(True))
    rows = query.all()
    return [c for c in rows if not cpm_columns.is_status_word(c.name)]


@router.get("/reference/problem-categories", response_model=list[ProblemCategoryOut])
def list_problem_categories(
    db: Session = Depends(get_db), _: User = Depends(get_current_user)
):
    return db.query(ProblemCategory).filter(ProblemCategory.active.is_(True)).all()


@router.get("/reference/coordinators", response_model=list[UserOptionOut])
def list_coordinators(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    """Coordinators currently assigned to at least one province in Admin's
    Province Assignments screen — the options for a Coordinator filter."""
    assigned = select(Province.coordinator_user_id).where(
        Province.coordinator_user_id.is_not(None)
    )
    return db.query(User).filter(User.id.in_(assigned)).order_by(User.full_name).all()


@router.get("/reference/regional-managers", response_model=list[UserOptionOut])
def list_regional_managers(
    db: Session = Depends(get_db), _: User = Depends(get_current_user)
):
    """Regional Managers currently assigned to at least one province."""
    assigned = select(Province.regional_manager_user_id).where(
        Province.regional_manager_user_id.is_not(None)
    )
    return db.query(User).filter(User.id.in_(assigned)).order_by(User.full_name).all()
