"""The PM's answers to the changes of a CPM file, and bringing a removed site
back. Nothing here commits: several answers are kept together, or none."""
from __future__ import annotations

import json
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import audit_actions
from app.models.acceptance import CpmChangeRequest
from app.models.cpm_comparison import CpmComparison, CpmComparisonSite
from app.models.reference import User
from app.models.workitem import WorkItem
from app.services import cpm_apply
from app.services.audit import record_audit
from app.services.cpm_comparison import report, sites, store

ACCEPTED, IGNORED = "Accepted", "Ignored"
_CHANGED = "The list has changed. Refresh and try again."
_RETESTED = {"icon": "car", "tone": "wait", "text": "Back to drive test"}
_STAYS_DONE = {"icon": "car", "tone": "", "text": "The drive test stays done"}


@dataclass(frozen=True, slots=True)
class Answer:
    """One site: the requests it is about, and what the PM said."""

    requests: Sequence[int]
    take: bool
    retest: bool


def _locked(db: Session, request_id: int) -> CpmChangeRequest:
    """Locked, not just read: two people deciding the same request at the same
    time must not both pass the check and both apply it. SQLite ignores the row
    lock and does not need it."""
    request = db.execute(
        select(CpmChangeRequest).where(CpmChangeRequest.id == request_id).with_for_update()
        .execution_options(populate_existing=True)
    ).scalar_one_or_none()
    if request is None:
        raise HTTPException(404, "Change request not found")
    return request


def _close(db: Session, request: CpmChangeRequest, decision: str, user: User) -> None:
    request.status, request.decided_by, request.decided_at = decision, user.id, datetime.now(timezone.utc)
    db.flush()


def decide(db: Session, request_id: int, decision: str, user: User, retest: bool | None = None) -> None:
    """Accept applies the new value to the site; the others just close it."""
    request = _locked(db, request_id)
    if request.status != "Pending":
        raise HTTPException(400, "Change request already decided")
    if decision == ACCEPTED:
        cpm_apply.apply_change_request(db, request, user_id=user.id, retest=retest)
    _close(db, request, decision, user)
    store.answered(db, request)
    new_value: dict = {"decision": decision}
    if retest is not None:
        new_value["back_to_drive_test"] = retest
    record_audit(
        db, user_id=user.id, action=audit_actions.APPROVED if decision == ACCEPTED else audit_actions.REJECTED,
        module="CPM", entity_type="CpmChangeRequest", entity_id=request.id, new_value=new_value,
    )


def _keep_meaning(db: Session, comparison: CpmComparison, site: dict, retest: bool) -> None:
    """What the answer meant that day; the site moves on."""
    effects = [*site["effects"], *([_RETESTED if retest else _STAYS_DONE] if site["can_retest"] else [])]
    meaning = json.dumps({"short": site["short"], "effects": effects})
    s = CpmComparisonSite
    kept = db.scalar(select(s).where(s.comparison_id == comparison.id, s.site_code == site["site_code"],
                                     s.site_type == site["site_type"]))
    if kept is None:
        kept = s(comparison_id=comparison.id, site_code=site["site_code"], site_type=site["site_type"], stage=site["stage"])
        db.add(kept)
    kept.meaning = meaning


def answer_sites(db: Session, user: User, provinces: Sequence[str] | None, answers: Iterable[Answer]) -> None:
    """The answers of the page. A site is answered whole, as it was shown."""
    newest = report.newest(db)
    waiting = {frozenset(s["requests"]): s
               for s in (sites.of_comparison(db, newest, provinces, True) if newest else ()) if s["requests"]}
    for answer in answers:
        site = waiting.pop(frozenset(answer.requests), None)
        if site is None:
            raise HTTPException(409, _CHANGED)
        retest = answer.retest and site["can_retest"]
        for request_id in site["requests"]:
            decide(db, request_id, ACCEPTED if answer.take else IGNORED, user,
                   retest if answer.take and site["can_retest"] else None)
        if answer.take:
            _keep_meaning(db, newest, site, retest)


def bring_back(db: Session, user: User, provinces: Sequence[str] | None, request_id: int) -> None:
    """A site UEP removed because the CPM did not have it any more."""
    request = _locked(db, request_id)
    wi = db.get(WorkItem, request.work_item_id) if request.work_item_id else None
    province = wi.site.province.name if wi is not None and wi.site.province else None
    if request.change_type != cpm_apply.SITE_REMOVED or (provinces is not None and province not in provinces):
        raise HTTPException(404, "UEP has no such removed site")
    if request.status != ACCEPTED or not cpm_apply.restore_site(db, request):
        raise HTTPException(409, _CHANGED)
    _close(db, request, IGNORED, user)
    store.brought_back(db, request)
    record_audit(
        db, user_id=user.id, action=audit_actions.UNDONE, module="CPM", entity_type="WorkItem", entity_id=wi.id,
        new_value={"site_code": request.site_code, "cpm_change_request_id": request.id}, reason="Removed site brought back",
    )
