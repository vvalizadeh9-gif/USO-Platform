"""The villages behind an Acceptance dashboard figure, one row each (UEP-75).

``AcceptanceDashboard.select`` decides which villages those are. This module
only describes them, once, for the list in the details panel and for the Excel
file, so the two can never hold different villages or say different things
about one.
"""
from __future__ import annotations

from collections.abc import Iterable
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import jalali
from app.core.spreadsheet import formula_safe
from app.models.reference import Contractor, Province
from app.models.workitem import Village
from app.services import acceptance_workflow as flow
from app.services.acceptance_dashboard import (
    AGE_LABELS,
    NO_REGION,
    REJ,
    STATE_LABELS,
    SUB_LABELS,
    AcceptanceDashboard,
    Selection,
)
from app.services.acceptance_site_export import build_village_sheet

#: Column header -> row key, in the order of the file.
COLUMNS: list[tuple[str, str]] = [
    ("Village ID", "village_code"),
    ("Village name", "village_name"),
    ("Site ID", "site_code"),
    ("Province", "province"),
    ("Contractor", "contractor"),
    ("Drive test date", "dt_date"),
    ("ICT status", "ict_status"),
    ("ICT reason", "ict_reason"),
    ("ICT approval date", "ict_date"),
    ("CRA status", "cra_status"),
    ("CRA reason", "cra_reason"),
    ("CRA approval date", "cra_date"),
    ("Days waiting", "days_waiting"),
]
WIDTHS = [16, 28, 16, 18, 22, 16, 16, 30, 18, 16, 30, 18, 14]

#: One authority's place, in the words of the file ("r_one" is that authority's own).
_STATUS_LABELS = {key: SUB_LABELS[key] for key in ("ok", "ir", "nf", "r_one")}

_STREAM_LABELS = {"village": "ICT and CRA", "ict": "ICT", "cra": "CRA"}
_ROOT_LABELS = {
    "dtdone": "Drive-tested",
    "approved": "Accepted",
    "remaining": "Remaining",
    "waiting": "No answer yet",
    "rejected": "Rejected",
}
_CHUNK = 5000


class DashboardVillageList:
    """The rows of one selection, sorted by province, site and village."""

    def __init__(self, db: Session, dashboard: AcceptanceDashboard, selection: Selection) -> None:
        self._db = db
        self._dashboard = dashboard
        self._selection = selection
        self._today = jalali.tehran_today()
        chosen = dashboard.select(selection)
        self.sites = chosen.tally().sites
        self._provinces = self._names(Province, (dashboard.done[i].province_id for i in chosen.rows))
        self._indices = sorted(chosen.rows, key=self._order)

    @property
    def total(self) -> int:
        return len(self._indices)

    def rows(self, limit: int | None = None, offset: int = 0) -> list[dict]:
        page = self._indices[offset:] if limit is None else self._indices[offset : offset + limit]
        done = self._dashboard.done
        codes = self._codes([done[i].unit.village_id for i in page])
        contractors = self._names(Contractor, (done[i].work_item.dt_sc_contractor_id for i in page))
        return [self._row(i, codes, contractors) for i in page]

    # ---- one row
    def _row(self, i: int, codes: dict[int, str | None], contractors: dict[int, str]) -> dict:
        source = self._dashboard.done[i]
        return {
            "id": source.unit.village_id,
            "village_code": codes.get(source.unit.village_id),
            "village_name": source.unit.village_name,
            "site_code": source.site_code,
            "province": self._provinces.get(source.province_id),
            "contractor": contractors.get(source.work_item.dt_sc_contractor_id),
            "dt_date": jalali.format_shamsi(source.work_item.dt_date_gregorian),
            **self._authority(i, "ict"),
            **self._authority(i, "cra"),
            "days_waiting": self._days_waiting(i),
        }

    def _authority(self, i: int, stream: str) -> dict:
        status = self._dashboard.status[stream][i]
        approved_on = flow.authority_verdict_date(self._dashboard.done[i].village, stream.upper())
        return {
            f"{stream}_status": _STATUS_LABELS[status.sub],
            f"{stream}_reason": self._dashboard.category(stream, i) if status.state == REJ else None,
            f"{stream}_date": jalali.format_shamsi(approved_on),
        }

    def _days_waiting(self, i: int) -> int | None:
        """How long the village has waited, in the view the figure is of."""
        since: date | None = self._dashboard.status[self._selection.stream][i].since
        return None if since is None else (self._today - since).days

    def _order(self, i: int) -> tuple:
        source = self._dashboard.done[i]
        return (
            self._provinces.get(source.province_id) or "",
            source.site_code or "",
            source.unit.village_name or "",
            source.unit.village_id,
        )

    # ---- lookups
    def _codes(self, village_ids: list[int]) -> dict[int, str | None]:
        out: dict[int, str | None] = {}
        for start in range(0, len(village_ids), _CHUNK):
            chunk = village_ids[start : start + _CHUNK]
            query = select(Village.id, Village.village_code).where(Village.id.in_(chunk))
            out.update(self._db.execute(query).tuples().all())
        return out

    def _names(self, model: type[Province] | type[Contractor],
               ids: Iterable[int | None]) -> dict[int, str]:
        wanted = {i for i in ids if i is not None}
        if not wanted:
            return {}
        return dict(self._db.execute(select(model.id, model.name).where(model.id.in_(wanted))).tuples().all())

    # ---- the file
    def label(self) -> str:
        """What the file is a list of: view, figure, month or year, filters."""
        chosen = self._selection
        parts = [_STREAM_LABELS[chosen.stream], _ROOT_LABELS[chosen.root]]
        if chosen.period is not None:
            year, month = chosen.period
            parts.append(f"{jalali.month_name_en(month)} {year}")
        elif chosen.year is not None and chosen.year < jalali.current_shamsi_period()[0]:
            parts.append(f"by the end of {chosen.year}")
        return " · ".join([*parts, *(self._filter_label(k, v) for k, v in chosen.filters)])

    def _filter_label(self, key: str, value: str) -> str:
        fixed = {"state": STATE_LABELS, "sub": SUB_LABELS, "age": AGE_LABELS}.get(key)
        if fixed is not None:
            return fixed.get(value, value)
        if key in ("province", "contractor"):
            model = Province if key == "province" else Contractor
            wanted = int(value) if value.isdigit() else None
            return self._names(model, [wanted]).get(wanted, f"No {key}")
        return value or NO_REGION

    def workbook(self) -> bytes:
        safe = [{key: formula_safe(value) for key, value in row.items()} for row in self.rows()]
        return build_village_sheet(
            safe, columns=COLUMNS, widths=WIDTHS,
            label=self.label(), total=self.total, sites=self.sites,
        )

    def filename(self) -> str:
        """``acceptance-ict-rejected-1405-10-01.xlsx``."""
        stamp = (jalali.format_shamsi(self._today) or "").replace("/", "-")
        stream = "" if self._selection.stream == "village" else f"{self._selection.stream}-"
        root = "drive-tested" if self._selection.root == "dtdone" else self._selection.root
        return f"acceptance-{stream}{root}-{stamp}.xlsx"
