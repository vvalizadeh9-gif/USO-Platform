"""Admin > Contractors (UEP-31): which contractors are offered for each job,
and contractors added by hand.

PM and Admin edit; Viewer reads; every other role gets 403. A contractor who
is hidden for a job is not offered when that job is given out: open work,
history and login stay. Every change is audit-logged.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core import audit_actions
from app.core.access import Feature as F, require_access
from app.core.database import get_db
from app.models.reference import CONTRACTOR_JOBS, Contractor, Province, User
from app.models.workitem import Site, WorkItem
from app.services import contractor_load, kpi
from app.services.action_queues.context import QueueContext
from app.services.audit import record_audit

router = APIRouter(prefix="/admin/contractors", tags=["contractors-admin"])

can_read = require_access(F.CONTRACTORS, "view")
can_edit = require_access(F.CONTRACTORS, "edit")


class JobsIn(BaseModel):
    """Only the switches being changed."""

    model_config = ConfigDict(extra="forbid")

    hc: bool | None = None
    dt: bool | None = None
    acceptance: bool | None = None
    plan: bool | None = None


class ContractorIn(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    jobs: JobsIn = JobsIn()


class VisibilityIn(BaseModel):
    jobs: JobsIn


def _key(name: str) -> str:
    """The CPM import's rule: case- and space-insensitive."""
    return " ".join(name.split()).lower()


def _jobs(c: Contractor) -> dict[str, bool]:
    return {job: getattr(c, column.key) for job, column in CONTRACTOR_JOBS.items()}


def _set_jobs(c: Contractor, jobs: JobsIn) -> None:
    for job, on in jobs.model_dump(exclude_none=True).items():
        setattr(c, CONTRACTOR_JOBS[job].key, on)


def _sites(db: Session) -> dict[int, list[dict]]:
    """Where each contractor works, from the sites CPM gives them: provinces
    by English name, most sites first."""
    counts = db.execute(
        select(WorkItem.dt_sc_contractor_id, Province.name, func.count())
        .join(Site, WorkItem.site_id == Site.id)
        .join(Province, Site.province_id == Province.id)
        .where(WorkItem.dt_sc_contractor_id.is_not(None))
        .group_by(WorkItem.dt_sc_contractor_id, Province.name)
        .order_by(func.count().desc(), Province.name)
    )
    out: dict[int, list[dict]] = {}
    for contractor_id, province, sites in counts:
        out.setdefault(contractor_id, []).append({"province": kpi.province_label(province), "sites": sites})
    return out


def _row(c: Contractor, hc: dict, dt: dict, sites: dict) -> dict:
    load_hc, load_dt = hc.get(c.id, {}), dt.get(c.id, {})
    provinces = []
    for share in load_dt.get("provinces", []) + load_hc.get("provinces", []):
        if share["province"] not in provinces:
            provinces.append(share["province"])
    return {
        "id": c.id,
        "name": c.name,
        "source": c.source,
        "jobs": _jobs(c),
        "created_at": c.created_at,
        "open_hc": load_hc.get("open", 0),
        "open_dt": load_dt.get("open", 0),
        "provinces": provinces,
        "sites": sites.get(c.id, []),
    }


def _loads(db: Session, user: User) -> tuple[dict, dict]:
    ctx = QueueContext(db, user)
    return tuple(
        {r["contractor_id"]: r for r in contractor_load.contractor_load(ctx, p, shown_only=False)}
        for p in ("hc", "dt")
    )


@router.get("")
def list_contractors(db: Session = Depends(get_db), user: User = Depends(can_read)) -> list[dict]:
    """Every drive-test contractor, A to Z, with open work and learned provinces."""
    hc, dt = _loads(db, user)
    found = db.execute(
        select(Contractor).where(Contractor.type == "drive_test", Contractor.active).order_by(Contractor.name)
    ).scalars()
    sites = _sites(db)
    return [_row(c, hc, dt, sites) for c in found]


@router.post("", status_code=201)
def add_contractor(body: ContractorIn, db: Session = Depends(get_db), user: User = Depends(can_edit)) -> dict:
    name = " ".join(body.name.split())
    if not name:
        raise HTTPException(422, "Enter a name.")
    c = next((c for c in db.execute(select(Contractor)).scalars() if _key(c.name) == _key(name)), None)
    if c is not None and c.type == "drive_test" and c.active:
        raise HTTPException(409, "A contractor with this name already exists.")
    if c is None:
        c = Contractor(name=name, source="manual")
    # Known only as a site contractor until now, or put away: offered again.
    c.type, c.active = "drive_test", True
    _set_jobs(c, body.jobs)
    db.add(c)
    db.flush()
    db.refresh(c)
    record_audit(
        db, user_id=user.id, action=audit_actions.CONTRACTOR_CREATED, module="admin",
        entity_type="contractor", entity_id=c.id, new_value={"name": name, "jobs": _jobs(c)},
    )
    db.commit()
    return _row(c, {}, {}, {})


@router.patch("/{contractor_id}")
def set_visibility(
    contractor_id: int, body: VisibilityIn, db: Session = Depends(get_db), user: User = Depends(can_edit)
) -> dict:
    c = db.get(Contractor, contractor_id)
    if c is None or c.type != "drive_test":
        raise HTTPException(404, "Contractor not found.")
    before = _jobs(c)
    _set_jobs(c, body.jobs)
    if before != _jobs(c):
        record_audit(
            db, user_id=user.id, action=audit_actions.CONTRACTOR_VISIBILITY_CHANGED, module="admin",
            entity_type="contractor", entity_id=c.id,
            old_value={"jobs": before}, new_value={"jobs": _jobs(c)},
        )
    db.commit()
    hc, dt = _loads(db, user)
    return _row(c, hc, dt, _sites(db))
