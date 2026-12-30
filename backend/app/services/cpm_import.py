"""CPM import service.

Two modes, one entry point:

* **First import (seed)** — the database has no work items yet. We create
  everything including the AV..BQ execution history (DT, acceptance).
* **Monthly import** — we only diff the A..AT master block. Any of the three
  tracked changes (site type, village quantity, requested technology) on an
  *existing* site becomes a ``CpmChangeRequest`` for PM validation and is NOT
  applied until accepted; every other master field auto-applies silently. The
  DT block (AV..AZ) is seeded once and then app-owned, but the ICT/CRA
  acceptance columns are re-applied on every import (blank cells are ignored)
  so approvals can be maintained through the CPM file.

Only villages classified exactly هدف are imported. Every other value of the
هدف/اقماری column — all اقماری variants plus "هدف (Verbally)" and
"هدف (Removed Verbally)" — is skipped entirely and never enters the DB; those
rows are only counted (``batch.skipped_satellite``). See
``cpm_columns.is_pure_target``.

Performance
-----------
The importer is built for large files (15k+ rows). It does **not** query or
flush per row. Instead it preloads existing sites / work items / villages /
reference data into in-memory caches with a handful of bulk queries, builds
the new object graph through SQLAlchemy relationships, and flushes once at the
end. This turns tens of thousands of round-trips into a small constant number,
so a full monthly file imports in seconds rather than minutes.
"""
from __future__ import annotations

import json
import logging
from datetime import date as _date_cls, datetime as _dt, timedelta, timezone

import numpy as np
import pandas as pd
from sqlalchemy import text
from sqlalchemy.orm import Session, selectinload

from app.core import audit_actions, jalali
from app.models.acceptance import Acceptance, CpmChangeRequest, CpmImportBatch
from app.services import acceptance_workflow
from app.services.acceptance_workflow import SOURCE_APP as _APP_SOURCE
from app.models.reference import Contractor, Province, Region
from app.models.data_import import SOURCE_IMPORT
from app.models.record_correction import ENTITY_SITE, ENTITY_VILLAGE, ENTITY_WORK_ITEM
from app.models.workitem import Assignment, Site, Village, WorkItem
from app.services.acceptance_cases import sync as acceptance_sync
from app.services.acceptance_cases.sync import at_noon
from app.services import cpm_acceptance
from app.services import cpm_acceptance_history
from app.services import evidence_store
from app.services import cpm_columns as C
from app.services import cpm_workbook
from app.services.cpm_comparison import report as cpm_comparison_report
from app.services.cpm_comparison import sites as cpm_comparison_sites
from app.services.cpm_comparison import store as cpm_comparison
from app.services.cpm_kept import IMPORTED_COLUMNS, KeptValues
from app.services.audit import record_audit
from app.services.explorer_village_history import removed_code
from app.services import cpm_auto
from app.services.cpm_stage import LiveSites
from app.services import lifecycle_stage  # noqa: F401 -- keeps the UEP-28 stage current
from app.services.workflow import STAGE_DT_DONE, STAGE_NEW
from app.services.performance import onair_history
from app.services.record_corrections.fields import day_text, number_text, stage_text
from app.services.submissions import sightings
from app.services.tech_parser import parse_technologies

logger = logging.getLogger(__name__)

_TECHNOLOGIES = ("2G", "3G", "4G")
#: The two authorities, as the CPM columns and ``Acceptance`` fields name them.
_AUTHORITY_FIELDS = ("ict", "cra")


def letter_cutoff(today: _date_cls) -> tuple[int, int]:
    """UEP-70: the first Shamsi month whose CPM letter dates are read: the
    first month (Farvardin) of the current Shamsi year, so a whole year of
    monthly approvals fills from one import. Older approvals stay in the
    undated opening balance."""
    return (jalali.to_shamsi(today)[0], 1)


def cpm_letter_day(value: object) -> _date_cls | None:
    """One CPM letter date cell as a Gregorian day, whatever was typed: a real
    date, an Excel day number, ISO text or Shamsi text (``1405-07-21``,
    ``1405/06/31``). ``0``, "Depreciated" and anything unreadable give None."""
    if isinstance(value, str):
        try:
            return jalali.parse_day(value.strip()[:10])
        except ValueError:
            return None
    if isinstance(value, (int, float)) and not isinstance(value, bool) and value < 20000:
        return None  # 0 and other non-dates (an Excel day 20000 is 1954)
    return CpmImportService._date(value)


def _json_day(value: object) -> str:
    """A date inside a change request's payload, as ISO text;
    ``cpm_apply`` reads it back as a date."""
    if isinstance(value, _date_cls):
        return value.isoformat()
    raise TypeError(f"{type(value).__name__} cannot go into a change request")


class CpmImportService:
    """Encapsulates CPM Excel ingestion. Bulk-cached, single-flush."""

    #: Where this workbook keeps AV..BQ (:func:`cpm_columns.locate_history`).
    _history = C.COL_HISTORY

    def __init__(self, db: Session, user_id: int | None) -> None:
        self._db = db
        self._user_id = user_id
        self._seed_mode = False

        # ---- reference-data caches (loaded once) ----
        self._province_cache: dict[str, Province] = {}
        self._region_cache: dict[str, Region] = {}
        self._contractor_cache: dict[str, Contractor] = {}
        self._new_dt_shown = False  # set when the caches load (UEP-31)

        # ---- domain caches (loaded once, updated as we create) ----
        # site_code -> Site
        self._sites: dict[str, Site] = {}
        # (site_code, site_type) -> WorkItem
        self._work_items: dict[tuple[str, str], WorkItem] = {}
        # (site_code, site_type) -> {village_code -> Village}
        self._villages: dict[tuple[str, str], dict[str | None, Village]] = {}

        # Per-import bookkeeping for per-work-item counting.
        self._created_wi_keys: set[tuple[str, str]] = set()
        self._seen_existing_wi_keys: set[tuple[str, str]] = set()
        self._changed_wi_keys: set[tuple[str, str]] = set()
        # Work items whose site-level fields this file has already given.
        self._stated_wi_keys: set[tuple[str, str]] = set()
        # Village codes seen this import per work item key (for removed-village
        # detection on re-import).
        self._seen_village_codes: dict[tuple[str, str], set] = {}

        # Accumulated change info, finalised into CpmChangeRequests at the end.
        # requested-tech: wi_key -> (WorkItem, old, new)
        self._tech_changes: dict[tuple[str, str], tuple] = {}
        # site-type: (site_code, new_type) -> the request's own values
        self._site_type_changes: dict[tuple[str, str], dict] = {}
        # Rows of a type UEP does not have on a site it has, settled once the
        # whole file was read (UEP-117).
        self._other_type_rows: dict[tuple[str, str], list[list]] = {}
        # The work items that took another type: old key -> new type.
        self._retyped: dict[tuple[str, str], str] = {}
        # Work items on air or later, before this file or because of it: a PM
        # answers for their changes, the others are taken over at once.
        self._live_ids: set[int] = set()
        # village-qty: wi_key -> {"added":[data...], "removed":[codes...]}
        self._village_changes: dict[tuple[str, str], dict] = {}

        # Change requests of earlier files that nobody answered yet.
        self._waiting: list[CpmChangeRequest] = []

        # UEP-110: values corrected in UEP, which the file does not overwrite.
        self._kept = KeptValues(())

        # Running counters.
        self._skipped = 0        # rows skipped for not being exactly هدف
        # The keys of those skipped rows (UEP-21 sightings): what later tells
        # a village that "became هدف" from a brand-new one.
        self._sightings: list[tuple] = []
        self._new_villages = 0   # village rows created this import
        # Villages whose ICT/CRA status a workbook cell actually moved, so
        # the cached queue status can be rebuilt for them at the end.
        self._acceptance_touched: set = set()
        # What each row says of ICT and CRA, for the CPM history (UEP-104).
        self._statements: dict[tuple[Village, str], cpm_acceptance_history.Statement] = {}
        # UEP-64: CPM letter dates are read only for the last few months.
        self._today = jalali.tehran_today()
        self._letter_cutoff = letter_cutoff(self._today)

    # ---- public API ----
    def import_file(
        self, source, filename: str, *, keep: bytes | None = None,
    ) -> CpmImportBatch:
        """Import one workbook. ``source`` is a path or a file-like object.

        ``keep``: the workbook's original bytes, stored forever in
        ``stored_files`` and linked as ``batch.source_sha256`` (UEP-20) -- in
        the same transaction, so a rejected import keeps nothing.
        """
        frame = cpm_workbook.read_sheet(source)
        batch, mismatches = self._apply_file(frame, filename)
        # The ICT and CRA case of every village the file brings, opened here
        # and in groups. Left to the next page, whoever opened Home first
        # after an import waited for all of them.
        self._db.flush()
        self._refresh_statistics()
        acceptance_sync.ensure_cases(self._db)
        self._refresh_statistics()
        if keep is not None:
            ext = evidence_store.extension_of(filename) or "xlsx"
            batch.source_sha256 = evidence_store.store_retained(self._db, ext, keep)
            self._compare(batch, frame)

        record_audit(
            self._db,
            user_id=self._user_id,
            action=audit_actions.IMPORTED,
            module="CPM",
            entity_type="CpmImportBatch",
            entity_id=batch.id,
            new_value={"filename": filename, "rows": batch.total_rows},
            reason="CPM import",
        )
        self._db.commit()
        self._db.refresh(batch)
        # Transient -- not a mapped column, so it rides along on this one
        # response only and is never written to the batch's own row.
        batch.header_warnings = mismatches
        return batch

    def _compare(self, batch: CpmImportBatch, frame: pd.DataFrame) -> None:
        """Keep what this file changed against the one before it (UEP-113).
        It never stops an import: the hourly job tries again what failed."""
        try:
            with self._db.begin_nested():
                previous, difference = cpm_comparison.with_previous(self._db, frame, batch)
                cpm_auto.remove_missing_sites(self._db, batch, difference)
                cpm_comparison.save(self._db, batch, previous, difference)
        except Exception:  # noqa: BLE001 -- see above
            logger.exception("CPM import: the file could not be compared", extra={"batch_id": batch.id})

    def _preview_comparison(self, batch: CpmImportBatch, frame: pd.DataFrame) -> dict:
        """The same for a file that is only looked at; empty when it fails."""
        try:
            with self._db.begin_nested():
                previous, difference = cpm_comparison.with_previous(self._db, frame, batch)
                cpm_auto.remove_missing_sites(self._db, batch, difference)
                return {
                    "comparison": cpm_comparison_report.of_preview(batch.filename, previous, difference),
                    "sites": cpm_comparison_sites.of_preview(self._db, batch, difference),
                }
        except Exception:  # noqa: BLE001 -- the rest of the preview still holds
            logger.exception("CPM preview: the file could not be compared")
            return {"comparison": None, "sites": []}

    def _refresh_statistics(self) -> None:
        """A first import fills empty tables, and PostgreSQL still plans for
        empty ones until it is told: the queries that follow could take minutes."""
        if self._seed_mode and self._db.get_bind().dialect.name == "postgresql":
            self._db.execute(text("ANALYZE"))

    def preview_file(self, source, filename: str) -> dict:
        """What importing this workbook would do (UEP-84): the import itself,
        read and then rolled back, so the two can never disagree."""
        try:
            frame = cpm_workbook.read_sheet(source)
            batch, mismatches = self._apply_file(frame, filename)
            self._db.flush()
            return {
                **self._preview_comparison(batch, frame),
                "total_rows": batch.total_rows,
                "new_count": batch.new_count,
                "new_villages_count": batch.new_villages_count,
                "unchanged_count": batch.unchanged_count,
                "skipped_satellite": batch.skipped_satellite,
                "header_warnings": mismatches,
                "changes": [
                    {
                        "site_code": cr.site_code,
                        "change_type": cr.change_type,
                        "field_name": cr.field_name,
                        "old_value": cr.old_value,
                        "new_value": cr.new_value,
                        "detail": cr.detail,
                        "payload_json": cr.payload_json,
                    }
                    for cr in batch.change_requests if cr.status == cpm_auto.PENDING
                ],
            }
        finally:
            self._db.rollback()

    def _apply_file(self, df: pd.DataFrame, filename: str) -> tuple[CpmImportBatch, list[str]]:
        """Write everything one workbook brings, without committing it."""
        rows = df.values.tolist()

        mismatches = C.find_header_mismatches(list(df.columns))
        self._history, moved = C.locate_history(list(df.columns))
        mismatches += moved
        if mismatches:
            logger.warning(
                "CPM import %r: header layout does not match the expected "
                "column positions -- data may be landing in the wrong "
                "fields:\n%s",
                filename,
                "\n".join(mismatches),
            )

        is_first_import = self._db.query(WorkItem.id).first() is None
        self._seed_mode = is_first_import

        batch = CpmImportBatch(filename=filename, imported_by=self._user_id)
        self._db.add(batch)
        self._db.flush()  # need batch.id for change requests

        self._load_reference_caches()
        if not is_first_import:
            self._load_domain_caches()
            self._waiting = self._db.query(CpmChangeRequest).filter(CpmChangeRequest.status == cpm_auto.PENDING).all()

        for raw in rows:
            self._process_row(raw, seed=is_first_import)

        # Re-import post-processing: detect removed villages, then materialise
        # every accumulated change into CpmChangeRequests.
        if not is_first_import:
            self._settle_other_types()
            self._detect_removed_villages()
            self._withdraw_asked_before()
            self._finalize_change_requests(batch)

        # ---- counters ----
        batch.total_rows = len(rows)
        batch.new_count = len(self._created_wi_keys)
        batch.unchanged_count = len(
            self._seen_existing_wi_keys - self._changed_wi_keys
        )
        batch.changed_village_qty = len(self._village_changes)
        batch.changed_site_type = len(self._site_type_changes)
        batch.changed_requested_tech = len(self._tech_changes)
        batch.changed_count = (
            batch.changed_village_qty
            + batch.changed_site_type
            + batch.changed_requested_tech
        )
        batch.new_villages_count = self._new_villages
        batch.skipped_satellite = self._skipped

        # A workbook cell that set an approval bypassed the submission
        # workflow, so the queue's cached per-authority status has to be
        # rebuilt for those villages. Normally this set is empty: from this
        # release the file carries no acceptance data at all.
        if self._acceptance_touched:
            self._db.flush()
            acceptance_workflow.recompute_authority_statuses(
                self._db, list(self._acceptance_touched)
            )
            self._db.flush()
            acceptance_sync.drop_outdated_imports(
                self._db, {village.id for village in self._acceptance_touched}
            )

        self._record_acceptance_history(batch)

        # The fallback on-air dates for Roles Performance: the first import
        # that saw each site and village on air. Same transaction as the batch.
        onair_history.record_on_air(self._db, batch.id, _dt.now(timezone.utc))
        sightings.record(self._db, self._sightings, _dt.now(timezone.utc), batch.id)
        return batch, mismatches

    def _record_acceptance_history(self, batch: CpmImportBatch) -> None:
        """Keep what this file says of ICT and CRA next to what earlier files
        said (UEP-104). Once per village, with the ids of the new ones."""
        self._db.flush()
        cpm_acceptance_history.record(self._db, batch, _dt.now(timezone.utc), {
            (village.id, authority): (said, acceptance_workflow.requested_technologies(village))
            for (village, authority), said in self._statements.items()
        })

    # ---- cache loading ----
    def _load_reference_caches(self) -> None:
        for prov in self._db.query(Province).all():
            key = C.normalize_persian(prov.name)
            if key:
                self._province_cache[key] = prov
        for reg in self._db.query(Region).all():
            self._region_cache[reg.name] = reg
        for con in self._db.query(Contractor).all():
            self._contractor_cache[" ".join(con.name.split()).lower()] = con
        # UEP-31: a new drive-test name arrives hidden, unless no drive-test
        # contractor is shown yet (the first import on an empty system).
        self._new_dt_shown = not any(
            c.type == "drive_test" and c.source == "cpm" and c.active and (c.show_in_hc or c.show_in_dt)
            for c in self._contractor_cache.values()
        )

    def _load_domain_caches(self) -> None:
        """Bulk-load existing sites, work items and villages for re-imports."""
        self._kept = KeptValues.every(self._db)
        sites = self._db.query(Site).all()
        for site in sites:
            self._sites[site.site_code] = site

        work_items = (
            self._db.query(WorkItem)
            .options(
                selectinload(WorkItem.site),
                # Acceptances too: re-imports now re-apply the per-tech ICT/CRA
                # columns onto existing villages, so we need the rows in hand.
                selectinload(WorkItem.villages).selectinload(Village.acceptances),
            )
            .all()
        )
        for wi in work_items:
            if wi.site is None:
                continue
            key = (wi.site.site_code, wi.site_type)
            self._work_items[key] = wi
            self._villages[key] = {v.village_code: v for v in wi.villages}
        live = LiveSites(self._db)
        self._live_ids = {wi.id for wi in work_items if live.has(wi)}

    # ---- row handling ----
    def _process_row(self, raw: list, *, seed: bool) -> None:
        site_code = C.clean(self._get(raw, C.COL["site_code"]))
        site_type = C.clean(self._get(raw, C.COL["site_type"]))
        if site_code is None or site_type is None:
            return  # unusable row
        site_code = C.own_site_code(site_code, self._get(raw, C.COL["village_code"]))

        if not C.is_pure_target(self._get(raw, C.COL["target_flag"])):
            # Anything that is not exactly هدف — every اقماری variant and the
            # "(Verbally)" / "(Removed Verbally)" هدف sub-flags — is never
            # stored, just counted.
            self._skipped += 1
            self._sightings.append((
                site_code, site_type,
                self._get(raw, C.COL["village_code"]),
                C.clean(self._get(raw, C.COL["target_flag"])),
            ))
            return

        site = self._get_or_create_site(raw, site_code)
        wi_key = (site_code, site_type)
        work_item, wi_created, blocked = self._get_or_create_work_item(
            raw, site, site_code, site_type
        )

        if blocked:
            self._other_type_rows.setdefault(wi_key, []).append(raw)
            return
        self._take_row(raw, work_item, wi_key, wi_created, seed=seed)

    def _take_row(
        self, raw: list, work_item: WorkItem, wi_key: tuple[str, str], wi_created: bool, *, seed: bool = False
    ) -> None:
        self._apply_site_contractor(work_item, raw)

        if wi_created:
            self._created_wi_keys.add(wi_key)
        elif wi_key not in self._created_wi_keys:
            # An existing (pre-import) work item — a later row for the same
            # (site, type) created this run must NOT be counted as existing.
            self._seen_existing_wi_keys.add(wi_key)

        self._handle_village(raw, work_item, wi_key, seed=seed)

    def _get_or_create_site(self, raw: list, site_code: str) -> Site:
        site = self._sites.get(site_code)
        if site is not None:
            self._note_site(site, raw)
            return site
        site = Site(
            site_code=site_code,
            temp_site_code=C.clean(self._get(raw, C.COL["temp_site_code"])),
            province_id=self._province_id(self._get(raw, C.COL["province"])),
            region_id=self._region_id(self._get(raw, C.COL["region"])),
            county=C.clean(self._get(raw, C.COL["county"])),
            district=C.clean(self._get(raw, C.COL["district"])),
            rural_district=C.clean(self._get(raw, C.COL["rural_district"])),
            latitude=self._num(self._get(raw, C.COL["site_lat"])),
            longitude=self._num(self._get(raw, C.COL["site_lng"])),
        )
        self._db.add(site)
        self._sites[site_code] = site
        return site

    def _get_or_create_work_item(
        self, raw: list, site: Site, site_code: str, site_type: str
    ) -> tuple[WorkItem, bool, bool]:
        """Return (work_item, created, blocked)."""
        wi_key = (site_code, site_type)
        wi = self._work_items.get(wi_key)
        incoming = self._master_fields(raw)

        if wi is not None:
            self._update_work_item(raw, wi, wi_key, incoming)
            return wi, False, False

        # No work item for this (site, type). On a re-import, a new type on a
        # site UEP has with another one is a tracked site-type change: it waits
        # until the whole file was read (:meth:`_settle_other_types`). The work
        # item returned is transient, not linked to the site and never read.
        if not self._seed_mode and self._types_of(site_code):
            return WorkItem(site_type=site_type), False, True
        return self._create_work_item(raw, site, wi_key, incoming), True, False

    def _update_work_item(self, raw: list, wi: WorkItem, wi_key: tuple[str, str], incoming: dict) -> None:
        if not self._seed_mode and wi_key not in self._stated_wi_keys:
            # The site's first row speaks for it, as on the first import.
            self._stated_wi_keys.add(wi_key)
            wi.deleted_at = None  # the CPM has the site again
            if wi.id is not None and C.is_onair_stage(incoming["last_stage"]):
                self._live_ids.add(wi.id)
            self._detect_requested_tech_change(wi, wi_key, incoming)
            self._apply_non_tracked_fields(wi, incoming)
            self._note_drive_test(wi, raw)
        self._fill_dt_sc(wi, raw)
        self._seed_assignment(wi, raw)  # UEP-57: fills a missing date, never replaces
        self._apply_site_sc(wi, raw)

    def _create_work_item(self, raw: list, site: Site, wi_key: tuple[str, str], incoming: dict) -> WorkItem:
        wi = WorkItem(site=site, site_type=wi_key[1], **incoming)
        if self._seed_mode:
            self._apply_dt_seed(wi, raw)
        self._apply_site_sc(wi, raw)
        self._db.add(wi)
        self._work_items[wi_key] = wi
        self._stated_wi_keys.add(wi_key)
        self._villages[wi_key] = {}
        return wi

    # ---- a site that has another type now (UEP-117) ----
    def _types_of(self, site_code: str) -> list[str]:
        """The types UEP has this site under, without the removed ones."""
        return sorted(k[1] for k, wi in self._work_items.items() if k[0] == site_code and wi.deleted_at is None)

    def _settle_other_types(self) -> None:
        """Where the type UEP has is gone from the file, the site changed its
        type and keeps all it holds. Otherwise it has a second one: before on
        air it is added at once, on air a PM answers."""
        for wi_key, rows in self._other_type_rows.items():
            old = self._gone_type(wi_key[0])
            if old is not None:
                self._retype(old, wi_key, rows)
            elif C.is_onair_stage(self._get(rows[0], C.COL["last_stage"])):
                self._accumulate_second_type(wi_key, rows)
            else:
                self._add_second_type(wi_key, rows)

    def _gone_type(self, site_code: str) -> tuple[str, str] | None:
        keys = ((site_code, site_type) for site_type in self._types_of(site_code))
        return next((k for k in keys if k not in self._seen_village_codes and k not in self._retyped), None)

    def _retype(self, old: tuple[str, str], new: tuple[str, str], rows: list[list]) -> None:
        wi = self._work_items[old]
        self._retyped[old] = new[1]
        self._changed_wi_keys.add(old)
        self._site_type_changes[new] = {"wi": wi, "old": old[1], "payload": {"site_id": wi.site_id, "site_type": new[1]}}
        for raw in rows:
            self._update_work_item(raw, wi, old, self._master_fields(raw))
            self._take_row(raw, wi, old, False)

    def _add_second_type(self, wi_key: tuple[str, str], rows: list[list]) -> None:
        site = self._sites[wi_key[0]]
        for raw in rows:
            wi, created = self._work_items.get(wi_key), False
            if wi is None:
                wi, created = self._create_work_item(raw, site, wi_key, self._master_fields(raw)), True
            self._take_row(raw, wi, wi_key, created)

    def _accumulate_second_type(self, wi_key: tuple[str, str], rows: list[list]) -> None:
        villages = {code: self._village_data(raw, code)
                    for raw in rows for code in (C.clean(self._get(raw, C.COL["village_code"])),)}
        self._site_type_changes[wi_key] = {
            "wi": None, "old": ", ".join(self._types_of(wi_key[0])) or None,
            "payload": {"site_id": self._sites[wi_key[0]].id, "site_type": wi_key[1],
                        "fields": self._master_fields(rows[0]), "villages": list(villages.values())},
        }

    def _handle_village(
        self, raw: list, wi: WorkItem, wi_key: tuple[str, str], *, seed: bool
    ) -> None:
        code = C.clean(self._get(raw, C.COL["village_code"]))
        self._seen_village_codes.setdefault(wi_key, set()).add(code)
        existing = self._villages.setdefault(wi_key, {})

        village = existing.get(code) or self._take_from_shared_site(wi, wi_key, code)
        if village is not None:
            # Only pure هدف rows get this far, so this refresh exists for one
            # case: a village stored by an older, laxer import (e.g. as
            # "هدف (Verbally)") that the current file promotes to plain هدف —
            # writing it back makes the row visible to the Acceptance KPIs.
            # A village that moves the other way never reaches here at all; its
            # row is skipped, so _detect_removed_villages raises it as a
            # village-quantity change request for PM validation.
            village.target_classification = C.clean(
                self._get(raw, C.COL["target_flag"])
            )
            # The village's own county / district / rural district (UEP-21):
            # not tracked changes, so refreshed silently like any master field.
            self._refresh_place(village, raw)
            # ICT/CRA approval columns are re-applied on every import (not just
            # first seed) so coordinators can update approvals via the CPM file.
            self._apply_acceptance(raw, village)
            self._note_statements(raw, village)
            return

        if seed or wi_key in self._created_wi_keys:
            # First import, or a village on a brand-new work item created this
            # run: add it silently.
            village = self._create_village(raw, wi, code)
            existing[code] = village
            self._new_villages += 1
            self._apply_acceptance(raw, village)
            self._note_statements(raw, village)
        else:
            # New village on an EXISTING work item during a re-import: tracked
            # change (blocked). Accumulate; do NOT add.
            self._accumulate_village_change(
                wi_key,
                added=self._village_data(raw, code),
                removed=None,
            )

    def _take_from_shared_site(
        self, wi: WorkItem, wi_key: tuple[str, str], code: str | None
    ) -> Village | None:
        """A "No Site ID" village an older import put, with all the others,
        on one shared site: moved to its own site, with everything it holds."""
        if code is None or not C.is_unnumbered(wi_key[0]):
            return None
        shared_key = next(
            (k for k, held in self._villages.items()
             if k[1] == wi_key[1] and C.is_shared_unnumbered(k[0]) and code in held), None)
        if shared_key is None:
            return None
        village = self._villages[shared_key].pop(code)
        village.work_item = wi
        self._villages[wi_key][code] = village
        if not self._villages[shared_key]:
            self._work_items[shared_key].deleted_at = _dt.now(timezone.utc)
        return village

    # ---- change detection / accumulation ----
    def _detect_requested_tech_change(
        self, wi: WorkItem, wi_key: tuple[str, str], incoming: dict
    ) -> None:
        old = wi.requested_technology
        new = incoming.get("requested_technology")
        says = "".join(parse_technologies(new))
        if (old or None) == (new or None):
            self._kept.note(ENTITY_WORK_ITEM, wi.id, "technology", says)
            return
        if self._kept.note(ENTITY_WORK_ITEM, wi.id, "technology", says):
            return  # corrected in UEP, so the difference is known
        self._tech_changes[wi_key] = (wi, old, new)
        self._changed_wi_keys.add(wi_key)

    def _accumulate_village_change(
        self, wi_key: tuple[str, str], *, added: dict | None, removed: dict | None
    ) -> None:
        bucket = self._village_changes.setdefault(
            wi_key, {"added": [], "removed": []}
        )
        if added is not None:
            bucket["added"].append(added)
        if removed is not None:
            bucket["removed"].append(removed)
        self._changed_wi_keys.add(wi_key)

    def _detect_removed_villages(self) -> None:
        """Flag villages present in the DB but absent from this import file."""
        numbered = set().union(*(
            codes for (site_code, _type), codes in self._seen_village_codes.items()
            if not C.is_unnumbered(site_code)
        ))
        for wi_key, existing in self._villages.items():
            if wi_key in self._created_wi_keys:
                continue  # brand-new this run — nothing to remove
            seen = self._seen_village_codes.get(wi_key)
            if seen is None:
                # Not touched this import — leave alone, unless its village
                # now has a real site ID: then it is in the file twice over.
                if not C.is_unnumbered(wi_key[0]):
                    continue
                seen = existing.keys() - numbered
            for code, village in existing.items():
                if code not in seen:
                    # Code and name (UEP-28): applying the removal deletes the
                    # village, and Explorer's village history still names it.
                    self._accumulate_village_change(
                        wi_key, added=None,
                        removed={"village_code": code, "village_name": village.village_name},
                    )

    def _withdraw_asked_before(self) -> None:
        """This file speaks again for the sites it has: what an earlier one
        asked about them is asked anew below, or has settled itself."""
        types = {wi.id: key for key, wi in self._work_items.items()}
        for request in self._waiting:
            key = types.get(request.work_item_id) or (request.site_code, request.new_value)
            if key not in self._seen_village_codes and key not in self._other_type_rows:
                continue
            request.status, request.decided_at = cpm_auto.ARCHIVED, _dt.now(timezone.utc)
            cpm_comparison.answered(self._db, request)

    def _finalize_change_requests(self, batch: CpmImportBatch) -> None:
        """Raise the accumulated changes. A site before on air takes its own
        over at once; the others wait for a PM."""
        for (site_code, new_type), data in self._site_type_changes.items():
            self._raise(batch, data["wi"], CpmChangeRequest(
                site_code=site_code, change_type="site_type", field_name="site_type",
                old_value=data["old"], new_value=new_type,
                detail=f"New site type '{new_type}' on existing site {site_code}",
                payload_json=json.dumps(data["payload"], default=_json_day),
            ))
        for wi_key, (wi, old, new) in self._tech_changes.items():
            self._raise(batch, wi, CpmChangeRequest(
                site_code=wi_key[0], change_type="requested_tech", field_name="requested_technology",
                old_value=str(old) if old is not None else None, new_value=str(new) if new is not None else None,
                detail=f"Requested technology change: {old or '—'} → {new or '—'}",
            ))
        for wi_key, bucket in self._village_changes.items():
            self._raise(batch, self._work_items[wi_key], CpmChangeRequest(
                site_code=wi_key[0], change_type="village_qty", field_name="villages",
                old_value=str(len(self._villages.get(wi_key, {}))), new_value=None,
                detail=self._village_detail(bucket), payload_json=json.dumps(bucket),
            ))

    def _raise(self, batch: CpmImportBatch, wi: WorkItem | None, request: CpmChangeRequest) -> None:
        request.import_batch_id, request.status = batch.id, cpm_auto.PENDING
        request.work_item_id = wi.id if wi is not None else None
        batch.change_requests.append(request)
        self._db.flush()
        if wi is not None and wi.id not in self._live_ids:
            cpm_auto.take_over(self._db, request)

    @staticmethod
    def _village_detail(bucket: dict) -> str:
        added = [v["village_code"] or "?" for v in bucket["added"]]
        removed = [removed_code(v) or "?" for v in bucket["removed"]]
        parts = [f"villages {word}: {', '.join(codes)}" for word, codes in (("added", added), ("removed", removed)) if codes]
        return "Village quantity change — " + "; ".join(parts)

    # ---- field extraction / helpers ----
    def _master_fields(self, raw: list) -> dict:
        """Extract the A..AT master fields we persist on the work item."""
        return {
            "requested_technology": C.clean(self._get(raw, C.COL["requested_tech"])),
            "deployed_technology": C.clean(self._get(raw, C.COL["deployed_tech"])),
            "project_name": C.clean(self._get(raw, C.COL["project_name"])),
            "overall_project": C.clean(self._get(raw, C.COL["overall_project"])),
            "pm_name": C.clean(self._get(raw, C.COL["pm_name"])),
            "equipment_type": C.clean(self._get(raw, C.COL["equipment_type"])),
            "operator": C.clean(self._get(raw, C.COL["operator"])),
            "power_status": C.clean(self._get(raw, C.COL["power_status"])),
            "monthly_plan": C.clean(self._get(raw, C.COL["monthly_plan"])),
            "last_stage": C.normalize_stage(self._get(raw, C.COL["last_stage"])),
            "referral_letter_number": C.clean(self._get(raw, C.COL["referral_letter"])),
            "referral_date_shamsi": C.clean(self._get(raw, C.COL["referral_date_shamsi"])),
            "launch_date_shamsi": C.clean(self._get(raw, C.COL["launch_date_shamsi"])),
            "launch_date_gregorian": self._date(self._get(raw, C.COL["launch_date_greg"])),
        }

    _NON_TRACKED_FIELDS = (
        "deployed_technology",
        "project_name",
        "overall_project",
        "pm_name",
        "equipment_type",
        "operator",
        "power_status",
        "monthly_plan",
        "last_stage",
        "referral_letter_number",
        "referral_date_shamsi",
        "launch_date_shamsi",
        "launch_date_gregorian",
    )

    def _apply_non_tracked_fields(self, wi: WorkItem, incoming: dict) -> None:
        kept = {field for field, says in self._says(incoming).items()
                if self._kept.note(ENTITY_WORK_ITEM, wi.id, field, says)}
        for attr in self._NON_TRACKED_FIELDS:
            if attr in incoming and IMPORTED_COLUMNS.get(attr) not in kept:
                setattr(wi, attr, incoming.get(attr))

    # ---- values corrected in UEP (UEP-110): noted, not written ----
    @staticmethod
    def _says(incoming: dict) -> dict[str, str | None]:
        """The file's site values as the page shows them, by field."""
        return {
            "project": incoming["project_name"], "equipment": incoming["equipment_type"],
            "power": incoming["power_status"], "stage": stage_text(incoming["last_stage"]),
            "letter_no": incoming["referral_letter_number"],
            "letter_date": day_text(None, incoming["referral_date_shamsi"]),
            "on_air": day_text(incoming["launch_date_gregorian"], incoming["launch_date_shamsi"]),
        }

    def _note_site(self, site: Site, raw: list) -> None:
        if not self._kept.any_of(ENTITY_SITE, site.id):
            return
        province = self._province_cache.get(C.normalize_persian(self._get(raw, C.COL["province"])) or "")
        for field, says in {
            "province": province.name if province else None,
            "county": C.clean(self._get(raw, C.COL["county"])),
            "lat": number_text(self._num(self._get(raw, C.COL["site_lat"]))),
            "lng": number_text(self._num(self._get(raw, C.COL["site_lng"]))),
        }.items():
            self._kept.note(ENTITY_SITE, site.id, field, says)

    def _note_drive_test(self, wi: WorkItem, raw: list) -> None:
        if not self._kept.any_of(ENTITY_WORK_ITEM, wi.id):
            return

        def cell(name: str) -> object:
            return self._get(raw, self._history[name])

        for field, says in {
            "dt_contractor": self._company(raw, self._history["dt_sc"]),
            "dt_result": C.normalize_dt_status(cell("dt_status")) or "Not started",
            "dt_category": C.clean(cell("dt_problem_category")),
            "dt_date": day_text(self._date(cell("dt_date"))),
            "dt_assigned": day_text(self._date(cell("dt_assignment"))),
        }.items():
            self._kept.note(ENTITY_WORK_ITEM, wi.id, field, says)

    def _refresh_place(self, village: Village, raw: list) -> None:
        """The village's county, district and rural district from the file, but
        where UEP keeps a corrected one."""
        if not self._kept.any_of(ENTITY_VILLAGE, village.id):
            village.county, village.district, village.rural_district = self._place(raw)
            return
        says = self._village_data(raw, village.village_code)
        for field, column in (("county", "county"), ("district", "district"), ("rural", "rural_district")):
            if not self._kept.note(ENTITY_VILLAGE, village.id, field, says[column]):
                setattr(village, column, says[column])
        for field, text_ in (
            ("name", says["village_name"]), ("households", number_text(says["households"])),
            ("population", number_text(says["population"])), ("lat", number_text(says["latitude"])),
            ("lng", number_text(says["longitude"])),
        ):
            self._kept.note(ENTITY_VILLAGE, village.id, field, text_)

    def _apply_dt_seed(self, wi: WorkItem, raw: list) -> None:
        """Populate app-owned Drive Test fields from CPM cols AV..AZ (once).

        CPM never overrides UEP data (UEP-24 F7): a status the app already
        wrote -- Ongoing from an in-app assignment, Done from an approval --
        is kept whatever an older CPM file says.
        """
        if C.normalize_dt_status(wi.dt_status) in (C.DT_STATUS_ONGOING, C.DT_STATUS_DONE):
            return
        wi.dt_status = C.normalize_dt_status(self._get(raw, self._history["dt_status"]))
        if wi.dt_status == C.DT_STATUS_DONE and (wi.current_stage or STAGE_NEW) == STAGE_NEW:
            # UEP-24 F8: a site CPM reports drive-tested is not "New".
            wi.current_stage = STAGE_DT_DONE
        wi.dt_problem_category = C.clean(
            self._get(raw, self._history["dt_problem_category"])
        )
        wi.dt_date_gregorian = self._date(self._get(raw, self._history["dt_date"]))
        self._apply_dt_sc(wi, raw)
        self._seed_assignment(wi, raw)

    def _company(self, raw: list, idx: int) -> str | None:
        """The company a contractor cell names; None for a status word or the
        row's own site key ("YZ01-New Site")."""
        name = C.clean(self._get(raw, idx))
        if C.is_status_word(name) or C.is_site_key(name, C.clean(self._get(raw, C.COL["site_code"]))):
            return None
        return name

    def _apply_dt_sc(self, wi: WorkItem, raw: list) -> None:
        name = self._company(raw, self._history["dt_sc"])
        if name is not None:
            wi.dt_sc_contractor = self._contractor(name, kind="drive_test")

    def _fill_dt_sc(self, wi: WorkItem, raw: list) -> None:
        """A drive-tested site stored without its contractor gets the one CPM
        names. A contractor or an assignment already in UEP always wins."""
        if wi.dt_status not in (C.DT_STATUS_DONE, C.DT_STATUS_PROBLEMATIC):
            return
        if wi.dt_sc_contractor_id is None and wi.dt_sc_contractor is None and not wi.assignments:
            self._apply_dt_sc(wi, raw)

    def _apply_site_sc(self, wi: WorkItem, raw: list) -> None:
        """UEP-70: CPM DT SC (AV) = "Site SC" means the site contractor did
        the drive test; it is kept as "Site SC", as typed, on every import.
        A named DT contractor or an in-app assignment always wins."""
        if wi.dt_sc_contractor is not None or wi.dt_sc_contractor_id is not None:
            return
        if not C.is_site_sc(self._get(raw, self._history["dt_sc"])):
            return
        if any(a.is_active for a in wi.assignments):
            return
        wi.dt_sc_contractor = self._contractor(C.SITE_SC, kind="drive_test")

    def _seed_assignment(self, wi: WorkItem, raw: list) -> None:
        """UEP-57: a drive test CPM reports Done gets the assignment it had
        before UEP, dated from column AY, for its DT contractor (AV) -- the
        same record Admin > Data import writes, so Explorer, the Drive test
        pages and the dashboard all read one assignment date."""
        day = self._date(self._get(raw, self._history["dt_assignment"]))
        if day is None or wi.dt_status != C.DT_STATUS_DONE or wi.dt_sc_contractor is None:
            return
        if wi.assignments:
            return  # an assignment (app or import) always wins over CPM
        wi.assignments.append(Assignment(
            assignment_type="official", contractor=wi.dt_sc_contractor,
            assigned_at=at_noon(day), remarks="CPM import", is_active=True,
            source=SOURCE_IMPORT,
        ))

    def _apply_site_contractor(self, wi: WorkItem, raw: list) -> None:
        """Set the site (execution) contractor from CPM column 31.

        A master field, so it is applied on every import -- unlike the DT
        contractor in column AV, which is seeded once and then app-owned. Name
        matching is the same as the DT contractor's (:meth:`_contractor`). A
        blank cell leaves the stored value alone: a site's rows repeat once per
        village, and one blank row must not clear what another row set.
        """
        name = self._company(raw, C.COL["site_contractor"])
        if name is not None and not self._kept.note(ENTITY_WORK_ITEM, wi.id, "site_contractor", name):
            wi.site_contractor = self._contractor(name, kind="site")

    def _place(self, raw: list) -> tuple[str | None, str | None, str | None]:
        return tuple(  # type: ignore[return-value]
            C.clean(self._get(raw, C.COL[name]))
            for name in ("county", "district", "rural_district")
        )

    def _village_data(self, raw: list, code: str | None) -> dict:
        county, district, rural_district = self._place(raw)
        return {
            "county": county,
            "district": district,
            "rural_district": rural_district,
            "village_code": code,
            "village_name": C.clean(self._get(raw, C.COL["village_name"])),
            "target_classification": C.clean(self._get(raw, C.COL["target_flag"])),
            "households": self._int(self._get(raw, C.COL["households"])),
            "population": self._int(self._get(raw, C.COL["population"])),
            "latitude": self._num(self._get(raw, C.COL["village_lat"])),
            "longitude": self._num(self._get(raw, C.COL["village_lng"])),
        }

    def _create_village(self, raw: list, wi: WorkItem, code: str | None) -> Village:
        village = Village(work_item=wi, **self._village_data(raw, code))
        self._db.add(village)
        return village

    def _apply_acceptance(self, raw: list, village: Village) -> None:
        """Apply the per-technology ICT/CRA statuses from the CPM columns.

        This is how the several thousand historical verdicts were seeded on the
        first import. From this release approvals are entered and reviewed in
        the app instead, and the workbook carries no acceptance data, so on a
        normal monthly file every cell here is blank and this does nothing.
        Rules:

        * A blank cell leaves the existing status untouched — a later monthly
          file with an empty acceptance cell never downgrades an approval.
        * A verdict already decided in the app is never overwritten, whatever
          the cell says. The app is the system of record.
        * Otherwise the ICT / CRA Status column decides, then the technology
          cells (:mod:`app.services.cpm_acceptance`).
        * Missing per-tech rows are created (defaulting to Pending) so all three
          technologies are always represented.
        """
        self._apply_cpm_status(raw, village)
        letter_days = {
            "ict": self._recent_letter_day(self._get(raw, self._history["ict_letter_date"])),
            "cra": self._recent_letter_day(self._get(raw, self._history["cra_letter_date"])),
        }
        by_tech = {a.technology: a for a in village.acceptances}
        requested = acceptance_workflow.requested_technologies(village)
        verdicts = {a: self._row_verdicts(raw, a, requested) for a in _AUTHORITY_FIELDS}
        for tech in _TECHNOLOGIES:
            acc = by_tech.get(tech)
            if acc is None:
                acc = Acceptance(
                    technology=tech, ict_status="Pending", cra_status="Pending"
                )
                village.acceptances.append(acc)
                by_tech[tech] = acc

            for authority in _AUTHORITY_FIELDS:
                self._apply_verdict(acc, authority, verdicts[authority].get(tech), village)
            for authority, day in letter_days.items():
                self._date_approval(acc, authority, day, village)

    def _note_statements(self, raw: list, village: Village) -> None:
        """What the row says of ICT and CRA, for the CPM history (UEP-104)."""
        for authority in _AUTHORITY_FIELDS:
            self._statements[(village, authority.upper())] = cpm_acceptance_history.read_row(
                lambda name: self._get(raw, self._history[name]), authority, cpm_letter_day)

    def _row_verdicts(self, raw: list, authority: str, requested: list[str]) -> dict[str, str]:
        def cell(name: str) -> str | None:
            return C.clean(self._get(raw, self._history[f"{authority}_{name}"]))

        return cpm_acceptance.verdicts(
            cell("status"), {tech: cell(tech.lower()) for tech in _TECHNOLOGIES}, requested,
        )

    def _apply_verdict(self, acc: Acceptance, authority: str, verdict: str | None, village: Village) -> None:
        """Write what the row states. A verdict decided in the app always wins."""
        if verdict is None or getattr(acc, f"{authority}_source") == _APP_SOURCE:
            return
        setattr(acc, f"{authority}_status", verdict)
        if verdict != cpm_acceptance.APPROVED:
            setattr(acc, f"{authority}_date", None)
        self._acceptance_touched.add(village)

    def _apply_cpm_status(self, raw: list, village: Village) -> None:
        """UEP-64: keep CPM's ICT Status / CRA Status text (BA, BI) for
        Status's reasons. A blank cell keeps what an earlier file said."""
        for field, key in (("cpm_ict_status", "ict_status"), ("cpm_cra_status", "cra_status")):
            text = C.clean(self._get(raw, self._history[key]))
            if text is not None:
                setattr(village, field, " ".join(text.split())[:60])

    def _date_approval(self, acc: Acceptance, authority: str, day, village: Village) -> None:
        """UEP-64: date a CPM approval from its letter date (BG / BO), so the
        monthly charts place it in its month. Only an approval with no date
        yet and not decided in the app; anything else is left alone."""
        if day is None or getattr(acc, f"{authority}_status") != "Approved":
            return
        if getattr(acc, f"{authority}_source") == _APP_SOURCE or getattr(acc, f"{authority}_date"):
            return
        setattr(acc, f"{authority}_date", day)
        self._acceptance_touched.add(village)

    def _recent_letter_day(self, value: object):
        """A CPM letter date cell as a day, only when it falls in the last
        this Shamsi year (see :func:`letter_cutoff`). Older,
        blank or unreadable cells give None: those approvals stay in the
        opening balance, as before."""
        day = cpm_letter_day(value)
        if day is None or day > self._today:
            return None
        return day if jalali.to_shamsi(day) >= self._letter_cutoff else None

    # ---- lookup helpers (cache-only, no per-row queries) ----
    def _province_id(self, value: object) -> int | None:
        """Resolve استان to one of the 31 canonical provinces, else None."""
        canonical = C.canonical_province(value)
        if canonical is None:
            return None
        key = C.normalize_persian(canonical)
        prov = self._province_cache.get(key)
        if prov is None:
            # Canonical province missing from DB (should have been seeded);
            # create it so the mapping still works.
            prov = Province(name=canonical)
            self._db.add(prov)
            self._db.flush()
            self._province_cache[key] = prov
        return prov.id

    def _region_id(self, value: object) -> int | None:
        name = C.clean(value)
        if name is None:
            return None
        reg = self._region_cache.get(name)
        if reg is None:
            reg = Region(name=name)
            self._db.add(reg)
            self._region_cache[name] = reg
            self._db.flush()  # rare (bounded by distinct region count)
        return reg.id

    def _contractor_id(self, name: str, kind: str = "drive_test") -> int:
        """Resolve (or create) a contractor and return its id.

        Convenience wrapper used outside the bulk import path; ensures the
        reference cache is warm, then flushes so the id is available.
        """
        if not self._contractor_cache:
            self._load_reference_caches()
        con = self._contractor(name, kind)
        self._db.flush()
        return con.id

    def _contractor(self, name: str, kind: str = "drive_test") -> Contractor:
        """Case-insensitive, whitespace-normalised contractor lookup/creation."""
        normalized_key = " ".join(name.split()).lower()
        con = self._contractor_cache.get(normalized_key)
        if con is None:
            shown = kind != "drive_test" or self._new_dt_shown
            con = Contractor(
                name=" ".join(name.split()), type=kind, active=True, source="cpm",
                show_in_hc=shown, show_in_dt=shown, show_in_acceptance=shown, show_in_plan=shown,
            )
            self._db.add(con)
            self._contractor_cache[normalized_key] = con
        elif kind == "drive_test" and con.type != "drive_test":
            # First met as a site contractor: it does drive tests as well.
            con.type = "drive_test"
            con.show_in_hc = con.show_in_dt = con.show_in_acceptance = con.show_in_plan = self._new_dt_shown
        return con

    # ---- primitive coercion ----
    @staticmethod
    def _get(raw: list, idx: int) -> object:
        return raw[idx] if idx < len(raw) else None

    @staticmethod
    def _num(value: object) -> float | None:
        text = C.clean(value)
        try:
            return float(text) if text is not None else None
        except ValueError:
            return None

    @staticmethod
    def _int(value: object) -> int | None:
        num = CpmImportService._num(value)
        return int(num) if num is not None else None

    @staticmethod
    def _date(value: object):
        """Coerce one cell of a date column to a ``date``, whatever shape
        ``pandas.read_excel`` handed back for it.

        A column of real Excel dates does not come back as one consistent
        Python type: a clean column becomes ``pandas.Timestamp`` (has
        ``.date()``); a blank cell becomes ``float('nan')`` or ``pandas.NaT``;
        a column pandas could not infer as all-dates keeps raw
        ``numpy.datetime64`` scalars (no ``.date()``); and a cell whose Excel
        number format was never set to a date at all -- the exact bug behind
        the SOA/on-air chart reading zero -- comes back as a bare
        ``float``/``int`` day-count with no date-like methods whatsoever.
        Every one of these has to resolve to the same date or a mistyped
        cell silently drops out of the import again.
        """
        if value is None:
            return None
        try:
            if pd.isna(value):
                return None
        except (TypeError, ValueError):
            pass  # not something pandas can call isna on a scalar -- fine
        if isinstance(value, str):
            text = C.clean(value)
            if text is None:
                return None
            for fmt in ("%Y-%m-%d", "%Y/%m/%d", "%d-%m-%Y", "%m/%d/%Y"):
                try:
                    return _dt.strptime(text[:10], fmt).date()
                except ValueError:
                    continue
            return None
        if isinstance(value, np.datetime64):
            # No `.date()` on a bare numpy scalar; pandas already knows how
            # to convert its unit and how to recognise its own NaT.
            ts = pd.Timestamp(value)
            return None if pd.isna(ts) else ts.date()
        if hasattr(value, "date"):
            try:
                return value.date()
            except Exception:
                return None
        if isinstance(value, _date_cls):
            return value
        if isinstance(value, (int, float)):
            # A cell whose Excel number format is "General" rather than a
            # date: openpyxl/pandas has no way to tell it apart from an
            # ordinary number, so it comes back as the raw day-count Excel
            # stores underneath every date. 100000 days past the 1899-12-30
            # epoch is year ~2173 -- generous enough to admit any real launch
            # date while still rejecting a village population or similar
            # count that happened to land in this column.
            if 1 < value < 100000:
                return _date_cls(1899, 12, 30) + timedelta(days=int(value))
            return None
        return None
