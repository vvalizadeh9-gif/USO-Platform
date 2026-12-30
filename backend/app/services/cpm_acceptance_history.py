"""The CPM history of ICT and CRA: what every file said, kept (UEP-104).

UEP holds one current result per village; the CPM file gives a new one every
month. Each import hands what its rows say (:class:`Statement`) to
:func:`record`, which adds a :class:`CpmAcceptanceRecord` only where a file
says something else than the file before it.

Files imported before this history existed are kept in ``stored_files``, so
:func:`read_kept_files` reads them too, one after the other, from the hourly
job. The order does not matter: a file is compared with the ones around it.
"""
from __future__ import annotations

import hashlib
import io
import json
import logging
from bisect import bisect_right
from collections import defaultdict
from collections.abc import Callable, Mapping
from dataclasses import asdict, dataclass
from datetime import date, datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.acceptance import CpmImportBatch
from app.models.acceptance_workflow import AUTHORITIES
from app.models.cpm_acceptance import CpmAcceptanceRecord
from app.models.workitem import Site, Village, WorkItem
from app.services import cpm_acceptance, evidence_store
from app.services import cpm_columns as C
from app.services.tech_parser import parse_technologies
from app.services import cpm_workbook

log = logging.getLogger("uep.cpm_history")

#: The technologies CPM has a result column for.
TECHNOLOGIES = ("2G", "3G", "4G")
#: ``(village id, authority)``
Key = tuple[int, str]


@dataclass(frozen=True)
class Statement:
    """One row's words on one authority; blanks are None."""

    status: str | None
    cells: Mapping[str, str | None]
    letter_number: str | None
    letter_date: date | None
    comment: str | None

    @property
    def is_empty(self) -> bool:
        """The row says nothing of a result, whatever else it holds."""
        return self.status is None and not any(self.cells.values())

    @property
    def fingerprint(self) -> str:
        text = json.dumps(asdict(self), sort_keys=True, default=str, ensure_ascii=False)
        return hashlib.sha256(text.encode()).hexdigest()

    def techs(self, requested: list[str]) -> dict[str, str]:
        """The result per technology, the requested ones only when known."""
        said = cpm_acceptance.verdicts(self.status, self.cells, requested)
        return {tech: said[tech] for tech in (requested or TECHNOLOGIES) if tech in said}


def cell_text(value: object) -> str | None:
    """A cell as one line of text; CPM's 0 is a blank, and a whole number that
    Excel gave as 512.0 is 512."""
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    text = C.clean(value)
    return None if cpm_acceptance.is_blank(text) else " ".join(text.split())


def read_row(get: Callable[[str], object], authority: str, letter_day: Callable[[object], date | None]) -> Statement:
    """What a row says of ``authority``; ``get`` gives a history column by name."""
    name = authority.lower()
    status = cell_text(get(f"{name}_status"))
    number = cell_text(get(f"{name}_letter_number"))
    return Statement(
        status=status[:60] if status else None,
        cells={tech: cell_text(get(f"{name}_{tech.lower()}")) for tech in TECHNOLOGIES},
        letter_number=number[:120] if number else None,
        letter_date=letter_day(get(f"{name}_letter_date")),
        comment=cell_text(get(f"{name}_comment")),
    )


# --------------------------------------------------------------------------
# Writing
# --------------------------------------------------------------------------
def _utc(at: datetime) -> datetime:
    return at if at.tzinfo else at.replace(tzinfo=timezone.utc)


def _known(db: Session) -> dict[Key, list[CpmAcceptanceRecord]]:
    """Every record by village and authority, oldest first."""
    known: dict[Key, list[CpmAcceptanceRecord]] = defaultdict(list)
    for row in db.scalars(select(CpmAcceptanceRecord).order_by(
            CpmAcceptanceRecord.recorded_at, CpmAcceptanceRecord.id)):
        known[(row.village_id, row.authority)].append(row)
    return known


def _new(key: Key, said: Statement, requested: list[str], batch_id: int, at: datetime) -> CpmAcceptanceRecord:
    techs = said.techs(requested)
    return CpmAcceptanceRecord(
        village_id=key[0], authority=key[1], import_batch_id=batch_id, recorded_at=at,
        status_text=said.status, techs=techs,
        decided=any(result != cpm_acceptance.PENDING for result in techs.values()),
        letter_number=said.letter_number, letter_date=said.letter_date, comment=said.comment,
        fingerprint=said.fingerprint,
    )


def record(db: Session, batch: CpmImportBatch, at: datetime,
           statements: Mapping[Key, tuple[Statement, list[str]]]) -> int:
    """Keep what one file said, dated ``at``. Returns how many villages'
    history it changed. ``statements``: the words and the requested
    technologies. Caller commits."""
    known, added = _known(db), []
    for key, (said, requested) in statements.items():
        if said.is_empty:
            continue
        rows = known.get(key, [])
        place = bisect_right([_utc(r.recorded_at) for r in rows], at)
        if place and rows[place - 1].fingerprint == said.fingerprint:
            continue
        if place < len(rows) and rows[place].fingerprint == said.fingerprint:
            # A later file, read before this one, says the same.
            rows[place].recorded_at, rows[place].import_batch_id = at, batch.id
            continue
        added.append(_new(key, said, requested, batch.id, at))
    db.add_all(added)
    batch.acceptance_read_at = datetime.now(timezone.utc)
    db.flush()
    return len(added)


# --------------------------------------------------------------------------
# The files imported before this history existed
# --------------------------------------------------------------------------
class _Villages:
    """Finds a stored village by a file row's site, type and village code."""

    def __init__(self, db: Session) -> None:
        self._by_key: dict[tuple, int] = {}
        by_code: dict[str, set[int]] = defaultdict(set)
        for village_id, code, site_type, site_code in db.execute(
            select(Village.id, Village.village_code, WorkItem.site_type, Site.site_code)
            .join(WorkItem, Village.work_item_id == WorkItem.id).join(Site, WorkItem.site_id == Site.id)
            .order_by(Village.deleted_at.is_(None), Village.id)  # one still on its site wins
        ):
            self._by_key[(site_code, site_type, code)] = village_id
            if code:
                by_code[code].add(village_id)
        self._by_code = {code: next(iter(ids)) for code, ids in by_code.items() if len(ids) == 1}

    def find(self, site_code: str, site_type: str, code: str | None) -> int | None:
        """Its own row, else the only village with that code: it may have
        moved to another site since."""
        return self._by_key.get((site_code, site_type, code)) or self._by_code.get(code or "")


def _cell(raw: list, index: int) -> object:
    return raw[index] if index < len(raw) else None


def _file_statements(content: bytes, villages: _Villages) -> dict[Key, tuple[Statement, list[str]]]:
    from app.services.cpm_import import cpm_letter_day

    df = cpm_workbook.read_sheet(io.BytesIO(content))
    columns, _moved = C.locate_history(list(df.columns))
    out: dict[Key, tuple[Statement, list[str]]] = {}
    for raw in df.values.tolist():
        site_code, site_type = (C.clean(_cell(raw, C.COL[name])) for name in ("site_code", "site_type"))
        if site_code is None or site_type is None or not C.is_pure_target(_cell(raw, C.COL["target_flag"])):
            continue
        cpm_code = _cell(raw, C.COL["village_code"])
        village_id = villages.find(C.own_site_code(site_code, cpm_code), site_type, C.clean(cpm_code))
        if village_id is None:
            continue
        requested = parse_technologies(C.clean(_cell(raw, C.COL["requested_tech"])))
        for authority in AUTHORITIES:
            said = read_row(lambda name, raw=raw: _cell(raw, columns[name]), authority, cpm_letter_day)
            out[(village_id, authority)] = said, requested
    return out


def next_unread(db: Session) -> CpmImportBatch | None:
    """The oldest kept workbook whose ICT and CRA columns are not read yet."""
    return db.scalars(
        select(CpmImportBatch)
        .where(CpmImportBatch.acceptance_read_at.is_(None), CpmImportBatch.source_sha256.is_not(None))
        .order_by(CpmImportBatch.created_at, CpmImportBatch.id).limit(1)
    ).first()


def read_kept_file(db: Session, batch: CpmImportBatch) -> int:
    """Read one kept workbook into the history. One that cannot be read is
    logged and not tried again. Caller commits."""
    try:
        statements = _file_statements(evidence_store.read_digest(db, batch.source_sha256), _Villages(db))
    except Exception:  # noqa: BLE001 -- one bad old file must not stop the rest
        log.exception("a kept CPM file could not be read into the history", extra={"batch_id": batch.id})
        statements = {}
    return record(db, batch, _utc(batch.created_at), statements)
