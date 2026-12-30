"""Admin > Data > What changed: a CPM file against the one before it (UEP-113),
and the answers to it (UEP-117)."""
from __future__ import annotations

from pathlib import PurePath
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.orm import Session

from app.core.access import Feature as F, require_access
from app.core.database import get_db
from app.models.cpm_comparison import CpmComparison
from app.models.reference import User
from app.schemas.cpm_comparison import CpmChangeOut, CpmComparisonOut, CpmPlaceStoryOut, CpmSiteAnswersRequest, CpmSiteOut
from app.services import cpm_decisions, evidence_store
from app.services.cpm_comparison import report, sites

_READER = require_access(F.CPM_CHANGES, "view")
_DECIDER = require_access(F.CPM_CHANGE_REQUESTS, "edit")
router = APIRouter(prefix="/admin/cpm", tags=["admin"], dependencies=[Depends(_READER)])
_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _province(province: str | None = Query(None, max_length=100), db: Session = Depends(get_db),
              user: User = Depends(_READER)) -> list[str] | None:
    """The provinces the answer is about: the chosen one, within the person's own."""
    return report.scope(db, user, province)


def _file(comparison_id: int, db: Session = Depends(get_db)) -> CpmComparison:
    row = db.get(CpmComparison, comparison_id)
    if row is None:
        raise HTTPException(404, "UEP has no such CPM file")
    return row


@router.get("/comparisons", response_model=list[CpmComparisonOut])
def list_comparisons(db: Session = Depends(get_db), provinces: list[str] | None = Depends(_province)) -> list[dict]:
    """Every CPM file, the newest first, with what it changed in total."""
    return report.comparisons(db, provinces)


@router.get("/comparisons/provinces", response_model=list[str])
def comparison_provinces(db: Session = Depends(get_db), user: User = Depends(_READER)) -> list[str]:
    return report.provinces_of(db, user)


@router.get("/comparisons/{comparison_id}/changes", response_model=list[CpmChangeOut])
def comparison_changes(
    file: CpmComparison = Depends(_file), db: Session = Depends(get_db),
    provinces: list[str] | None = Depends(_province),
) -> list:
    """Every site and village one file changed."""
    return report.changes(db, file.id, provinces)


@router.get("/comparisons/{comparison_id}/sites", response_model=list[CpmSiteOut])
def comparison_sites(
    file: CpmComparison = Depends(_file), db: Session = Depends(get_db),
    provinces: list[str] | None = Depends(_province),
) -> list[dict]:
    """The sites one file changed, by how far each has come."""
    newest = report.newest(db)
    return sites.of_comparison(db, file, provinces, newest is not None and newest.id == file.id)


@router.post("/comparisons/answers", status_code=204)
def answer_sites(payload: CpmSiteAnswersRequest, db: Session = Depends(get_db), user: User = Depends(_DECIDER)) -> None:
    """The PM's answers for the sites on air: all of them are kept, or none."""
    cpm_decisions.answer_sites(db, user, report.scope(db, user, None), [
        cpm_decisions.Answer(a.requests, a.take, a.retest) for a in payload.answers])
    db.commit()


@router.post("/removed-sites/{request_id}/restore", status_code=204)
def restore_site(request_id: int, db: Session = Depends(get_db), user: User = Depends(_DECIDER)) -> None:
    """Bring back a site that left UEP with the CPM."""
    cpm_decisions.bring_back(db, user, report.scope(db, user, None), request_id)
    db.commit()


@router.get("/comparisons/{comparison_id}/changes.xlsx")
def comparison_workbook(
    entity: Literal["site", "village"] | None = None,
    kind: Literal["added", "removed", "type", "moved", "value"] | None = None,
    type_: str | None = Query(None, alias="type", max_length=80),
    field: str | None = Query(None, max_length=30),
    find: str | None = Query(None, max_length=100),
    file: CpmComparison = Depends(_file), db: Session = Depends(get_db),
    provinces: list[str] | None = Depends(_province),
) -> Response:
    """The same list, narrowed as on the page."""
    wanted = report.Filter(entity=entity, kind=kind, type=type_, field=field, find=find)
    stem = PurePath(evidence_store.safe_filename(file.filename)).stem
    name = f"{stem if stem.isascii() else 'CPM'}_changes.xlsx"
    return Response(
        content=report.workbook(report.changes(db, file.id, provinces), wanted), media_type=_XLSX,
        headers={"Content-Disposition": f'attachment; filename="{name}"'},
    )


@router.get("/changes", response_model=list[CpmPlaceStoryOut])
def place_story(
    site_code: str = Query(max_length=80), site_type: str = Query(max_length=80),
    village_code: str | None = Query(None, max_length=50),
    db: Session = Depends(get_db), provinces: list[str] | None = Depends(_province),
) -> list[dict]:
    """One site or village through every CPM file."""
    return report.story(db, provinces, site_code, site_type, village_code)
