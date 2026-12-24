"""Lifecycle Gaps endpoints.

All read-only. Permission and scope are the KPI page's, called rather
than copied: Admin is refused, a non-PM is confined to their own lens and their
own key, and asking for somebody else's is a 403 rather than an empty list.
See ``services/gaps.py`` and ``services/kpi.py``.
"""
from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response, StreamingResponse
from sqlalchemy.orm import Session

from app.api.exports import recorded
from app.core.access import Feature as F, require_access
from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.reference import User
from app.services import gap_export, gap_page_export, gaps, map_export

_XLSX_MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

router = APIRouter(prefix="/gaps", tags=["gaps"])

#: UEP-25: every export also needs the "Export to Excel" feature.
EXPORTER = Depends(require_access(F.EXPORTS))


def _workbook(built: gap_export.BuiltWorkbook, filename: str) -> Response:
    """The file, whole when it is small and in chunks when it is not."""
    headers = {
        "Content-Disposition": f'attachment; filename="{filename}"',
        "X-Village-Count": str(built.rows),
    }
    if built.rows > gap_export.STREAM_THRESHOLD_ROWS:
        return StreamingResponse(built.chunks(), media_type=_XLSX_MEDIA_TYPE, headers=headers)
    try:
        return Response(content=built.read(), media_type=_XLSX_MEDIA_TYPE, headers=headers)
    finally:
        built.file.close()


@router.get("/overview")
def gap_overview(
    lens: str | None = Query(
        None,
        description="province | rm | coordinator | contractor | region. "
        "PM may ask for any (default province); every other role gets their "
        "own, and asking for another is a 403.",
    ),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """The Gaps tab: six gap figures over the eligible (هدف, drive-test-done,
    on-air) villages, and who is behind each one under one lens."""
    return gaps.overview(db, user, lens)


@router.get("/map")
def gap_map(
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.INSIGHTS_MAP)),
) -> dict:
    """The five layers' figures for every province (by its CPM province) and every
    CRA region, for the coverage map. PM sees the country; every other role
    sees only the villages that roll up to their own key."""
    return gaps.coverage_map(db, user)


@router.get("/map/export.xlsx", dependencies=[EXPORTER, recorded("Map")])
def gap_map_export(
    province: str | None = Query(None, description="Persian name: only this province's villages"),
    region: str | None = Query(None, description="CRA region: only this region's villages"),
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.INSIGHTS_MAP)),
):
    """The map as Excel (UEP-77): every province and CRA region step by step,
    then one row per village, of the whole scope or of the chosen place. Same
    figures and same scope as ``/gaps/map``."""
    export = map_export.build(db, user, province=province, region=region)
    return Response(
        content=export.content,
        media_type=_XLSX_MEDIA_TYPE,
        headers={"Content-Disposition": f'attachment; filename="{export.filename}"'},
    )


@router.get("/villages.xlsx", dependencies=[EXPORTER, recorded("Lifecycle gaps villages")])
def gap_villages_export(
    gap: str = Query(
        ...,
        description="pending_ict | pending_cra | ict_remained | cra_remained | "
        "ict_missing_in_mojri | cra_missing_in_mojri | ict_approved | cra_approved | "
        "ict_approved_all | cra_approved_all",
    ),
    lens: str | None = Query(
        None, description="With key: only the villages that roll up to this owner."
    ),
    key: str | None = Query(None, description="The owner's name, as the row shows it."),
    scope: str | None = Query(
        None, description="province:<Persian name> or region:<CRA region>, from the map."
    ),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """The villages behind one figure, as an Excel file.

    The same villages the overview counts, the same gap condition and
    the same owner attribution, so the file has exactly the clicked figure's
    row count. Access is the overview's: Admin is a 403, and a non-PM naming
    somebody else's villages is a 403, never an empty file.

    Small files are sent whole; above ``gap_export.STREAM_THRESHOLD_ROWS``
    villages the file is streamed in chunks.
    """
    export = gaps.export_villages(db, user, gap=gap, lens=lens, key=key, scope=scope)
    built = gap_export.build(
        export.rows,
        gap_export.ExportMeta(
            title=export.title,
            filter_text=export.filter_text,
            exported_by=f"{user.full_name} ({user.username})",
            exported_at=datetime.now(timezone.utc),
            omit=export.omit,
        ),
    )
    return _workbook(built, gap_export.filename(export.gap, export.file_key))


@router.get("/villages")
def gap_villages(
    gap: str = Query(..., description="One of the page's six gaps; see /gaps/villages.xlsx"),
    lens: str | None = Query(None, description="With key: only this owner's villages."),
    key: str | None = Query(None, description="The owner's name, as the row shows it."),
    limit: int = Query(100, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """The villages behind one figure, a page at a time: ``{rows, total}``.
    The same villages, order, access and refusals as ``/gaps/villages.xlsx``."""
    return gaps.list_villages(db, user, gap=gap, lens=lens, key=key, limit=limit, offset=offset)


@router.get("/export.xlsx", dependencies=[EXPORTER, recorded("Lifecycle gaps")])
def gap_page_as_excel(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """The page as Excel (UEP-80): every gap by province, coordinator, CRA
    region and regional manager, then every village in one of them."""
    built = gap_page_export.build(db, user)
    return _workbook(built, gap_page_export.filename())
