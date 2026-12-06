"""Roles Performance, Daybook: who did what (UEP-43b).

Holds no rules: the events are ``services/activity/feed.py``, the figures
``services/activity/summary.py``, and the scope is the one every Roles
Performance tab uses (a 403 for anything outside it).
"""
from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.api.kpi import EXPORTER, _xlsx
from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.reference import User
from app.services.activity import periods as P
from app.services.activity import query as Q
from app.services.activity import summary as S
from app.services.performance import export as perf_export

router = APIRouter(prefix="/kpi/daybook", tags=["kpi"])


def _query(
    period: str = Query("day", description="day | week | month | year | custom"),
    from_: date | None = Query(None, alias="from", description="A day in the period; custom: its first day"),
    to: date | None = Query(None, description="custom: the last day"),
    lens: str | None = Query(None, description="contractor | coordinator | province | region"),
    contractor: str | None = None,
    coordinator: str | None = None,
    province: str | None = None,
    region: str | None = None,
    type: str | None = Query(None, description="dt | filed | ict | cra"),
) -> Q.Query:
    filters = {"contractor": contractor, "coordinator": coordinator, "province": province, "region": region}
    return Q.parse(period, from_, to, lens, filters, type, P.tehran_now().date())


@router.get("/summary")
def daybook_summary(query: Q.Query = Depends(_query), db: Session = Depends(get_db),
                    user: User = Depends(get_current_user)) -> dict:
    """The gauge, four tiles, "who is moving" for the lens, and quiet rows."""
    return S.summary(db, user, query)


@router.get("/feed")
def daybook_feed(query: Q.Query = Depends(_query), before: str | None = None,
                 db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
    """The newest 30 activities, and the newest key."""
    return S.activity(db, user, query, before)


@router.get("/feed/new")
def daybook_feed_new(since: str, query: Q.Query = Depends(_query), db: Session = Depends(get_db),
                     user: User = Depends(get_current_user)) -> dict:
    """How many activities are newer than ``since`` (the live button)."""
    return S.newer(db, user, query, since)


@router.get("/drill")
def daybook_drill(metric: str = Query(..., description="dt | filed | approved | rejected"),
                  authority: str | None = Query(None, description="ICT | CRA"),
                  query: Q.Query = Depends(_query), db: Session = Depends(get_db),
                  user: User = Depends(get_current_user)) -> dict:
    """The sites or villages behind one number."""
    return S.drill(db, user, query, metric, authority, limit=500)


@router.get("/drill.xlsx", dependencies=[EXPORTER])
def daybook_drill_xlsx(metric: str = Query(...), authority: str | None = Query(None),
                       query: Q.Query = Depends(_query), db: Session = Depends(get_db),
                       user: User = Depends(get_current_user)) -> Response:
    payload = S.drill(db, user, query, metric, authority)
    return _xlsx(perf_export.daybook_drill(payload), perf_export.filename("daybook", metric))


@router.get("/export.xlsx", dependencies=[EXPORTER])
def daybook_export(query: Q.Query = Depends(_query), db: Session = Depends(get_db),
                   user: User = Depends(get_current_user)) -> Response:
    payload = S.summary(db, user, query)
    built = perf_export.daybook(payload, S.activity_all(db, user, query))
    return _xlsx(built, perf_export.filename("daybook", f"{query.period.key}-{query.period.start}"))
