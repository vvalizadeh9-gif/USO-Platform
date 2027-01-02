"""UEP-83: the Drive test app's lists as Excel files.

``POST /drive-test/lists/{key}/export`` takes the sites the page shows (they
can be thousands, so not in the address); ``GET /drive-test/lists/history/
export.xlsx`` takes the page's filter, because that list is loaded in parts.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core import audit_actions
from app.core.access import FORBIDDEN, Feature as F, has, is_assignment_owner, moves_problem_sites, require_access, require_assign
from app.core.database import get_db
from app.models.reference import User
from app.services import dt_app_export
from app.services.audit import record_audit
from app.services.home_export import XLSX_MEDIA_TYPE

router = APIRouter(prefix="/drive-test/lists", tags=["drive-test-app"])

#: UEP-25: every export also needs the "Export to Excel" feature.
EXPORTER = Depends(require_access(F.EXPORTS))
MAX_SITES = 20_000

#: Each list needs what its page needs.
_FEATURES = {
    "hc-assign": F.HC_ASSIGN, "dt-assign": F.DT_ASSIGNMENT,
    "dt-review": F.DT_REVIEW, "dt-with": F.DT_REVIEW, "dt-reviewed": F.DT_REVIEW,
}

_ASSIGN_LISTS = frozenset({"hc-assign", "dt-assign", "problematic"})


class ListExportRequest(BaseModel):
    work_item_ids: list[int] = Field(min_length=1, max_length=MAX_SITES)


def _send(db: Session, user: User, title: str, file, detail: dict) -> Response:
    record_audit(
        db, user_id=user.id, action=audit_actions.DT_APP_EXPORT, module="drive_test",
        entity_type="list", entity_id=None, new_value={**detail, "rows": file.rows},
    )
    db.commit()
    try:
        return Response(
            content=file.read(), media_type=XLSX_MEDIA_TYPE,
            headers={"Content-Disposition": f'attachment; filename="{dt_app_export.filename(title)}"'},
        )
    finally:
        file.file.close()


@router.get("/history/export.xlsx", dependencies=[EXPORTER])
def export_history(
    q: str | None = Query(None, max_length=100),
    rejected: bool = False,
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.DT_HISTORY)),
) -> Response:
    file = dt_app_export.build_history(db, user, q=q, rejected=rejected)
    return _send(db, user, "Site history", file, {"list": "history", "rejected": rejected})


@router.get("/repeat/export.xlsx", dependencies=[EXPORTER])
def export_repeats(db: Session = Depends(get_db), user: User = Depends(require_assign(F.DT_ASSIGNMENT))) -> Response:
    """UEP-130: every site drive tested a second time."""
    file = dt_app_export.build_repeats(db, user)
    return _send(db, user, dt_app_export.REPEAT_TITLE, file, {"list": "repeat"})


@router.post("/{key}/export", dependencies=[EXPORTER])
def export_list(
    key: str,
    payload: ListExportRequest,
    db: Session = Depends(get_db),
    user: User = Depends(require_access(F.EXPORTS)),
) -> Response:
    """One row per village of the chosen sites."""
    if key not in dt_app_export.LISTS:
        raise HTTPException(404, "There is no such list.")
    may_read = moves_problem_sites(user, db) if key == "problematic" else has(user, _FEATURES[key], db=db)
    if not may_read:
        raise HTTPException(403, FORBIDDEN)
    # The assignment owner's Assign lists hold every province; the others do not.
    user.assigns_everywhere = key in _ASSIGN_LISTS and is_assignment_owner(user, db)
    file = dt_app_export.build(db, user, key, set(payload.work_item_ids))
    return _send(db, user, dt_app_export.LISTS[key].title, file, {"list": key})
