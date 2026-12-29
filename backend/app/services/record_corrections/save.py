"""One save of Correct record: every change of it, or none.

The order matters. The site's values come first, because the technology says
what ICT and CRA are asked for; then the drive test, which opens or stops ICT
and CRA; then the reports, the results and their files.
"""
from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.core import audit_actions
from app.models.record_correction import ENTITY_SITE, ENTITY_VILLAGE, ENTITY_WORK_ITEM, RecordCorrection
from app.models.reference import User
from app.models.workitem import Village, WorkItem
from app.services import acceptance_workflow as flow
from app.services import dt_workflow
from app.services.acceptance_cases import sync
from app.services.audit import record_audit
from app.services.cpm_kept import KeptValues
from app.services.workflow import refresh_stage

from . import answers, drive_test, reports, scope
from .answers import AnswerValues, FileEdits
from .changes import Change
from .errors import CorrectionError
from .fields import SITE_BY_KEY, TECHNOLOGY, VILLAGE_BY_KEY, Lookups, PlainField, shown
from .read import AUTHORITIES, target_villages
from .reports import ReportEdit

AUDIT_MODULE = "Explorer"


@dataclass
class SiteEdits:
    """What is asked for one site, by part."""

    site: dict[str, str] = field(default_factory=dict)
    villages: dict[int, dict[str, str]] = field(default_factory=lambda: defaultdict(dict))
    drive_test: dict[str, str] = field(default_factory=dict)
    reports: dict[int, ReportEdit] = field(default_factory=dict)
    #: (authority, village id) -> the answer and its files
    answers: dict[tuple[str, int], tuple[AnswerValues, FileEdits]] = field(default_factory=dict)

    @property
    def village_ids(self) -> set[int]:
        return {*self.villages, *self.reports, *(village_id for _a, village_id in self.answers)}


@dataclass
class _Save:
    db: Session
    user: User
    reason: str
    look: Lookups
    kept: dict[str, KeptValues]
    changes: dict[int, list[Change]] = field(default_factory=lambda: defaultdict(list))


def _kept(db: Session, sites: list[WorkItem]) -> dict[str, KeptValues]:
    return {
        ENTITY_SITE: KeptValues.of(db, ENTITY_SITE, [wi.site_id for wi in sites]),
        ENTITY_WORK_ITEM: KeptValues.of(db, ENTITY_WORK_ITEM, [wi.id for wi in sites]),
        ENTITY_VILLAGE: KeptValues.of(db, ENTITY_VILLAGE, [v.id for wi in sites for v in wi.villages]),
    }


def _write_plain(job: _Save, f: PlainField, record, text: str) -> tuple[str, str] | None:
    was = f.read(record)
    if was == text:
        return None
    f.write(record, text, job.look)
    job.db.flush()
    job.db.refresh(record)
    now = f.read(record)
    if now == was:
        return None
    job.kept[f.entity].correct(job.db, f.entity, record.id, f.key, was=was, now=now, from_cpm=True)
    return shown(f.key, was), shown(f.key, now)


def _site_values(job: _Save, wi: WorkItem, asked: dict[str, str]) -> None:
    for key, text in asked.items():
        f = SITE_BY_KEY[key]
        done = _write_plain(job, f, wi.site if f.entity == ENTITY_SITE else wi, text)
        if done:
            job.changes[wi.id].append(Change(f.label, *done))
            if key == TECHNOLOGY:
                answers.realign_cases(job.db, job.user, [wi], job.reason)


def _village_values(job: _Save, wi: WorkItem, villages: dict[int, Village], asked: dict[int, dict[str, str]]) -> None:
    for village_id, values in asked.items():
        village = villages[village_id]
        for key, text in values.items():
            f = VILLAGE_BY_KEY[key]
            done = _write_plain(job, f, village, text)
            if done:
                job.changes[wi.id].append(Change(f"{f.label}, {village.village_code}", *done, village_id))


def _drive_test(job: _Save, wi: WorkItem, asked: dict[str, str]) -> None:
    from_cpm = drive_test.from_cpm(wi)
    was, now = drive_test.apply(job.db, job.user, wi, asked, job.look)
    for key, label in drive_test.LABELS.items():
        before, after = getattr(was, key), getattr(now, key)
        if before == after:
            continue
        job.changes[wi.id].append(Change(label, before, after))
        job.kept[ENTITY_WORK_ITEM].correct(
            job.db, ENTITY_WORK_ITEM, wi.id, f"dt_{key}", was=before, now=after, from_cpm=from_cpm[key])


def _answers(job: _Save, edits: dict[int, SiteEdits], villages: dict[int, dict[int, Village]]) -> None:
    for authority in AUTHORITIES:
        asked = {(wid, vid): e for wid, edit in edits.items() for (a, vid), e in edit.answers.items() if a == authority}
        sides = answers.load(job.db, authority, [villages[wid][vid] for wid, vid in asked])
        for (wid, vid), (values, files) in asked.items():
            job.changes[wid] += answers.apply(job.db, job.user, sides[vid], values, files, job.reason)


def _record(job: _Save, wi: WorkItem, changes: list[Change]) -> None:
    out = [c.out() for c in changes]
    job.db.add(RecordCorrection(
        work_item_id=wi.id, corrected_by=job.user.id, corrected_at=datetime.now(timezone.utc), reason=job.reason,
        changes=out, village_ids=sorted({c.village_id for c in changes if c.village_id is not None})
        if all(c.village_id is not None for c in changes) else [],
    ))
    record_audit(
        job.db, user_id=job.user.id, action=audit_actions.UPDATED, module=AUDIT_MODULE, entity_type="WorkItem",
        entity_id=wi.id, old_value={c["name"]: c["from"] for c in out}, new_value={c["name"]: c["to"] for c in out},
        reason=job.reason,
    )


def _own_villages(wi: WorkItem, edit: SiteEdits) -> dict[int, Village]:
    found = {v.id: v for v in target_villages(wi)}
    if not edit.village_ids <= found.keys():
        raise CorrectionError(f"{wi.site.site_code}: a village is no longer on this site. Open the record again.", 409)
    return found


def _named(sites: list[WorkItem], wi: WorkItem, exc: CorrectionError) -> CorrectionError:
    return exc if len(sites) == 1 else CorrectionError(f"{wi.site.site_code}: {exc}", exc.status)


def save(db: Session, user: User, edits: dict[int, SiteEdits], reason: str) -> int:
    """Apply the edits, by work item id. Returns how many sites changed.
    Caller commits, or rolls back on a ``CorrectionError``."""
    reason = reason.strip()
    if not reason:
        raise CorrectionError("Write why it is corrected.")
    ids = scope.require(db, user, edits)
    dt_workflow.lock_sites(db, ids)
    sites = scope.load(db, ids)
    villages = {wi.id: _own_villages(wi, edits[wi.id]) for wi in sites}
    flow.lock_villages(db, [vid for e in edits.values() for vid in e.village_ids])
    job = _Save(db, user, reason, Lookups.load(db), _kept(db, sites))
    for wi in sites:
        edit = edits[wi.id]
        try:
            _site_values(job, wi, edit.site)
            _village_values(job, wi, villages[wi.id], edit.villages)
            _drive_test(job, wi, edit.drive_test)
            job.changes[wi.id] += reports.apply(db, user, wi, villages[wi.id], edit.reports)
        except CorrectionError as exc:
            raise _named(sites, wi, exc) from None
    sync.ensure_cases(db, work_item_ids=ids)
    _answers(job, edits, villages)
    return _finish(job, sites)


def _finish(job: _Save, sites: Iterable[WorkItem]) -> int:
    corrected = [wi for wi in sites if job.changes[wi.id]]
    if not corrected:
        raise CorrectionError("Nothing is changed yet.")
    for wi in corrected:
        refresh_stage(wi)
        _record(job, wi, job.changes[wi.id])
    job.db.flush()
    return len(corrected)
