"""Insights, Ranking: places by quantity, percentage and grade (UEP-79).

Holds no rules: see ``services/performance/ranking_grade`` and
``ranking_board``. Everyone who may open the page sees every league.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.api.kpi import EXPORTER, _xlsx
from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.reference import User
from app.services import kpi
from app.services.performance import ranking_board as B
from app.services.performance import ranking_export as export

router = APIRouter(prefix="/kpi/ranking/grade", tags=["kpi"])


def _board(
    work: str = Query("dt", description="dt | ict | cra | both"),
    span: str = Query("all", description="month | year | all"),
    year: int | None = Query(None, description="Shamsi year (default: the open month)"),
    month: int | None = Query(None, description="Shamsi month (default: the open month)"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> B.Board:
    kpi.require_kpi_access(user)
    return B.build(db, work, B.parse_period(span, year, month))


@router.get("")
def ranking_grade(board: B.Board = Depends(_board)) -> dict:
    """The three leagues, every person with a grade and three places."""
    return B.payload(board)


@router.get("/person")
def ranking_grade_person(group: str, person: str, board: B.Board = Depends(_board)) -> dict:
    """One person by province."""
    return B.person_payload(board, group, person)


@router.get(".xlsx", dependencies=[EXPORTER])
def ranking_grade_xlsx(board: B.Board = Depends(_board), db: Session = Depends(get_db)) -> Response:
    """A sheet per league, then every village."""
    return _xlsx(export.page(db, board), export.filename(board))


@router.get("/person.xlsx", dependencies=[EXPORTER])
def ranking_grade_person_xlsx(group: str, person: str, board: B.Board = Depends(_board),
                              db: Session = Depends(get_db)) -> Response:
    """One person's villages."""
    return _xlsx(export.person(db, board, group, person), export.filename(board, person))
