"""Assigning many sites at once: checking a pasted list, and moving sites that
are already with a contractor (UEP-114); and what was assigned (UEP-115). Assigning itself stays where it was,
``POST /hc/assignments`` and ``POST /work-items/assign``.
"""
from __future__ import annotations

from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy.orm import Session

from app.core.access import FORBIDDEN, Feature as F, may_assign, require_access, require_assign
from app.core.database import get_db
from app.models.reference import Contractor, User
from app.schemas import MAX_BULK_IDS, SiteVillage
from app.services import assign_check, assignment_move, dt_assignment_history, repeat_tests

router = APIRouter(prefix="/assignments", tags=["assignments"])

Process = Literal["hc", "dt"]
#: What a person needs to assign in each process.
PAGE = {"hc": F.HC_ASSIGN, "dt": F.DT_ASSIGNMENT}
MOVER = require_assign(F.REASSIGN_WORK, level="edit")


class CheckIn(BaseModel):
    process: Process
    lines: list[Annotated[str, StringConstraints(max_length=200)]] = Field(max_length=MAX_BULK_IDS)


class ListedSite(BaseModel):
    """A site on a list, as every list of the Drive test app shows it."""

    work_item_id: int | None = None
    site_code: str | None = None
    site_type: str | None = None
    province: str | None = None
    days_waiting: int | None = None
    village: str | None = None
    village_count: int = 0
    villages: list[SiteVillage] = []


class CheckedLine(ListedSite):
    text: str
    state: Literal["ready", "blocked", "repeated"]
    reason: str | None = None
    new_villages: int = 0
    previous_contractor_id: int | None = None


class CheckOut(BaseModel):
    rows: list[CheckedLine]


class HeldSite(ListedSite):
    contractor_id: int
    contractor: str


class AssignedSite(BaseModel):
    work_item_id: int
    site_code: str | None = None
    province: str | None = None
    villages: list[SiteVillage] = []
    state: Literal["done", "review", "sent_back", "waiting", "returned", "moved"]
    #: Why we sent it back, or why the contractor handed it back.
    reason: str | None = None


class DriveTestBatch(BaseModel):
    """The sites one contractor got in one go, and what became of them."""

    id: int
    code: str
    contractor_id: int
    contractor: str | None = None
    assigned_by: str
    assigned_at: datetime
    due_at: datetime | None = None
    #: Whole days the contractor has the batch, or had it until the last answer.
    aging_days: int | None = None
    done: int
    review: int
    owed: int
    #: A second drive test, for villages CPM added (UEP-130).
    from_cpm: bool = False
    sites: list[AssignedSite]


class MoveIn(BaseModel):
    process: Process
    work_item_ids: list[int] = Field(min_length=1, max_length=MAX_BULK_IDS)
    contractor_id: int
    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]


@router.post("/check", response_model=CheckOut)
def check_lines(
    body: CheckIn, db: Session = Depends(get_db),
    user: User = Depends(require_assign(F.HC_ASSIGN, F.DT_ASSIGNMENT, level="edit")),
) -> dict:
    """Read a pasted list: which lines can be assigned, and why the rest cannot.
    Nothing is saved."""
    if not may_assign(user, PAGE[body.process], db):
        raise HTTPException(403, FORBIDDEN)
    return {"rows": assign_check.check(db, user, body.process, body.lines)}


@router.get("/with-contractors", response_model=list[HeldSite])
def sites_with_contractors(
    process: Process = Query(...), db: Session = Depends(get_db), user: User = Depends(MOVER),
) -> list[dict]:
    """The sites a contractor holds now, that can go to another one."""
    return assignment_move.with_contractors(db, user, process)


@router.get("/drive-tests", response_model=list[DriveTestBatch])
def drive_test_batches(
    db: Session = Depends(get_db), user: User = Depends(require_assign(F.DT_ASSIGNMENT)),
) -> list[dict]:
    """The drive test assignment history: to whom, by whom, which sites, and
    what became of each. Health checks have ``GET /hc/assignments``."""
    return dt_assignment_history.history(db, user)


@router.get("/drive-tests/mine", response_model=list[DriveTestBatch])
def my_drive_test_batches(
    db: Session = Depends(get_db), user: User = Depends(require_access(F.MY_DRIVE_TESTS)),
) -> list[dict]:
    """A contractor's own batches, with the numbers the PM sees."""
    return dt_assignment_history.mine(db, user)


@router.get("/drive-tests/repeat")
def repeat_drive_tests(
    db: Session = Depends(get_db), user: User = Depends(require_assign(F.DT_ASSIGNMENT)),
) -> dict:
    """The sites drive tested again because CPM added villages (UEP-130)."""
    return repeat_tests.report(db, user)


@router.post("/drive-tests/repeat/missed")
def send_missed_repeats(
    db: Session = Depends(get_db), user: User = Depends(require_assign(F.DT_ASSIGNMENT, level="edit")),
) -> dict:
    """Put the finished sites whose later villages were never tested on the
    Assign list, each for those villages only."""
    sites = repeat_tests.send_missed(db, user)
    db.commit()
    return {"sites": sites}


@router.post("/move")
def move_sites(body: MoveIn, db: Session = Depends(get_db), user: User = Depends(MOVER)) -> dict:
    """Give sites to another contractor: all of them, or none."""
    if db.get(Contractor, body.contractor_id) is None:
        raise HTTPException(404, "Contractor not found")
    try:
        moved = assignment_move.move(db, user, body.process, body.work_item_ids, body.contractor_id, body.reason)
    except assignment_move.MoveRefused as exc:
        db.rollback()
        raise HTTPException(409, str(exc)) from None
    db.commit()
    return {"moved": moved}
