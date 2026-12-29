"""What the Correct record panel shows: every value with where it comes from,
and the lists its fields offer."""
from __future__ import annotations

from collections.abc import Callable, Iterable

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.record_correction import ENTITY_SITE, ENTITY_VILLAGE, ENTITY_WORK_ITEM
from app.models.reference import Contractor, ProblemCategory, Province, User
from app.models.workitem import DriveTestEvidence, Village, WorkItem
from app.services import cpm_columns as C
from app.services.acceptance_cases import reasons
from app.services.acceptance_cases.owners import owner_options
from app.services.cpm_kept import KeptValues
from app.services.data_import.current import dt_contractor_names

from . import answers, drive_test, reports, scope
from .answers import Side
from .fields import SITE_FIELDS, VILLAGE_FIELDS, PlainField, stage_text, to_wire

SOURCE_CPM, SOURCE_UEP, SOURCE_CORRECTED = "cpm", "uep", "corrected"
AUTHORITIES = ("ICT", "CRA")


def target_villages(wi: WorkItem) -> list[Village]:
    """The site's live هدف villages, the ones every page of UEP counts."""
    found = [v for v in wi.villages if v.deleted_at is None and C.is_pure_target(v.target_classification)]
    return sorted(found, key=lambda v: (v.village_code or "", v.id))


def _value(kept: KeptValues, entity: str, entity_id: int, field: str, key: str, text: str, *,
           from_cpm: bool = True) -> dict:
    row = kept.get(entity, entity_id, field)
    if row is not None:
        return {"value": to_wire(key, text), "source": SOURCE_CORRECTED, "cpm": to_wire(key, row.cpm_value)}
    return {"value": to_wire(key, text), "source": SOURCE_CPM if from_cpm else SOURCE_UEP}


def _plain(kept: KeptValues, fields: Iterable[PlainField], record_of: Callable[[PlainField], object]) -> dict:
    out = {}
    for f in fields:
        record = record_of(f)
        out[f.key] = _value(kept, f.entity, record.id, f.key, f.key, f.read(record))
    return out


def _drive_test(kept: KeptValues, wi: WorkItem) -> dict:
    now, from_cpm = drive_test.values(wi), drive_test.from_cpm(wi)
    return {key: _value(kept, ENTITY_WORK_ITEM, wi.id, f"dt_{key}", key, getattr(now, key), from_cpm=from_cpm[key])
            for key in drive_test.LABELS}


def _report(evidence: DriveTestEvidence | None) -> dict | None:
    if evidence is None:
        return None
    return {"id": evidence.id, "name": evidence.original_filename, "size": evidence.size_bytes}


def _side(side: Side) -> dict:
    now = side.now
    return {
        "techs": now.techs, "no": now.no, "date": now.date, "category": now.category, "owner": now.owner,
        "comment": now.comment,
        "files": [{"id": e.id, "key": e.sha256, "name": e.original_filename, "size": e.size_bytes} for e in side.files],
    }


# --------------------------------------------------------------------------
# The lists
# --------------------------------------------------------------------------
def _options(names: Iterable[str | None]) -> list[dict]:
    return [{"value": n, "label": n} for n in dict.fromkeys(names) if n]


def _used(db: Session, column) -> list[str]:
    return sorted(v for v in db.scalars(select(column).distinct()) if v)


def _lists(db: Session, sites: list[WorkItem]) -> dict:
    dt_now = [drive_test.values(wi).contractor for wi in sites]
    site_contractors = db.scalars(
        select(Contractor.name).where(Contractor.active, Contractor.type == "site").order_by(Contractor.name))
    problems = db.scalars(select(ProblemCategory.name).where(ProblemCategory.active).order_by(ProblemCategory.name))
    return {
        "provinces": _options(db.scalars(select(Province.name).order_by(Province.name))),
        "dt_contractors": _options([*dt_contractor_names(db), *dt_now]),
        "site_contractors": _options([*site_contractors, *(w.site_contractor.name for w in sites if w.site_contractor)]),
        "problems": _options([*problems, *(w.dt_problem_category for w in sites)]),
        "stages": _options(sorted({stage_text(s) for s in (*C.ONAIR_STAGES, *_used(db, WorkItem.last_stage))})),
        "power": _options(_used(db, WorkItem.power_status)),
        "owners": [{"value": o["role"], "label": o["name"]} for o in owner_options()],
        "reasons": {a.lower(): [{"label": r.label, "owner": r.basket_role} for r in reasons.list_active(db, a)]
                    for a in AUTHORITIES},
    }


# --------------------------------------------------------------------------
# The panel
# --------------------------------------------------------------------------
def panel(db: Session, user: User, ids: list[int]) -> dict:
    """Raises ``CorrectionError`` when one of the sites may not be corrected."""
    sites = scope.load(db, scope.require(db, user, ids))
    villages = {wi.id: target_villages(wi) for wi in sites}
    every = [v for found in villages.values() for v in found]
    sides = {a: answers.load(db, a, every) for a in AUTHORITIES}
    of_site = KeptValues.of(db, ENTITY_SITE, [wi.site_id for wi in sites])
    of_work = KeptValues.of(db, ENTITY_WORK_ITEM, [wi.id for wi in sites])
    of_village = KeptValues.of(db, ENTITY_VILLAGE, [v.id for v in every])

    def village_out(v: Village, shown: dict[int, DriveTestEvidence]) -> dict:
        return {
            "id": v.id, "code": v.village_code or "", "info": _plain(of_village, VILLAGE_FIELDS, lambda _f: v),
            "report": _report(shown.get(v.id)), **{a.lower(): _side(sides[a][v.id]) for a in AUTHORITIES},
        }

    def site_out(wi: WorkItem) -> dict:
        shown = reports.shown(wi)
        on_site = _plain(of_site, [f for f in SITE_FIELDS if f.entity == ENTITY_SITE], lambda _f: wi.site)
        on_work = _plain(of_work, [f for f in SITE_FIELDS if f.entity == ENTITY_WORK_ITEM], lambda _f: wi)
        return {
            "id": wi.id, "code": wi.site.site_code, "type": wi.site_type, "dt": _drive_test(of_work, wi),
            "site": on_site | on_work, "villages": [village_out(v, shown) for v in villages[wi.id]],
        }

    return {"sites": [site_out(wi) for wi in sites], "lists": _lists(db, sites)}
