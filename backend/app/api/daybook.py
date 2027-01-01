"""Insights, Activity: who did what (UEP-43b as Daybook, UEP-78). The paths
keep the old name.

Holds no rules: see ``services/activity``. The scope is the one every Roles
Performance tab uses (a 403 for anything outside it).
"""
from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.api.exports import recorded
from app.api.kpi import EXPORTER, _xlsx
from app.core.access import Feature as F, require_access
from app.core.database import get_db
from app.models.reference import User
from app.services.activity import export, listing
from app.services.activity import periods as P
from app.services.activity import query as Q
from app.services.activity import summary as S
from app.services.activity import table as T

router = APIRouter(prefix="/kpi/daybook", tags=["kpi"])


def _query(
    period: str = Query("day", description="day | last7 | week | month | custom"),
    from_: date | None = Query(None, alias="from", description="A day in the period (default today); last7: its "
                         "last day; custom: the first"),
    to: date | None = Query(None, description="custom: the last day"),
    lens: str | None = Query(None, description="contractor | coordinator | rm | province"),
    contractor: str | None = None,
    coordinator: str | None = None,
    rm: str | None = None,
    province: str | None = None,
    type: str | None = Query(None, description="dt | filed | ict | cra"),
    work: str = Query("all", description="all | dt | ict | cra: only this work"),
    step: str | None = Query(None, description="dt | filed | ict | cra | rejected: only this step"),
) -> Q.Query:
    filters = {"contractor": contractor, "coordinator": coordinator, "rm": rm, "province": province}
    return Q.parse(period, from_, lens, filters, type, P.tehran_now().date(), to, work, step)


@router.get("/summary")
def daybook_summary(query: Q.Query = Depends(_query), db: Session = Depends(get_db),
                    user: User = Depends(require_access(F.INSIGHTS_ACTIVITY))) -> dict:
    """The four totals, and one row per member of the lens."""
    return S.summary(db, user, query)


@router.get("/table")
def daybook_table(query: Q.Query = Depends(_query), db: Session = Depends(get_db),
                  user: User = Depends(require_access(F.INSIGHTS_ACTIVITY))) -> dict:
    """What each one did, step by step, with their last 14 days (UEP-124)."""
    return T.table(db, user, query)


@router.get("/feed")
def daybook_feed(query: Q.Query = Depends(_query), before: str | None = None,
                 db: Session = Depends(get_db), user: User = Depends(require_access(F.INSIGHTS_ACTIVITY))) -> dict:
    """The newest 30 activities, and the newest key."""
    return listing.activity(db, user, query, before)


@router.get("/feed/new")
def daybook_feed_new(since: str, query: Q.Query = Depends(_query), db: Session = Depends(get_db),
                     user: User = Depends(require_access(F.INSIGHTS_ACTIVITY))) -> dict:
    """How many activities are newer than ``since`` ("N new")."""
    return listing.newer(db, user, query, since)


@router.get("/feed.xlsx", dependencies=[EXPORTER, recorded("Activity list")])
def daybook_feed_xlsx(query: Q.Query = Depends(_query), db: Session = Depends(get_db),
                      user: User = Depends(require_access(F.INSIGHTS_ACTIVITY))) -> Response:
    """The list as it is filtered, one row per village and activity."""
    return _xlsx(export.filtered(db, user, query), export.filename(query, with_filter=True))


@router.get("/export.xlsx", dependencies=[EXPORTER, recorded("Activity")])
def daybook_export(query: Q.Query = Depends(_query), db: Session = Depends(get_db),
                   user: User = Depends(require_access(F.INSIGHTS_ACTIVITY))) -> Response:
    """The whole page: a sheet per grouping, then every village."""
    return _xlsx(export.page(db, user, query), export.filename(query))
