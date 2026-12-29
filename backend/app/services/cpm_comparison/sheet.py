"""One CPM workbook as sites and villages, with the values that are compared.

Values are read by their meaning, not by how a cell was typed: 0 is a blank, a
Shamsi text and an Excel day are the same day, and spaces, letter forms and
capitals do not count.
"""
from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field

import pandas as pd

from app.services import cpm_columns as C
from app.services.cpm_acceptance import cell_verdict
from app.services.cpm_acceptance_history import TECHNOLOGIES
from app.services.cpm_acceptance_history import cell_text as _text
from app.services.record_corrections.fields import day_text, number_text, stage_text

BLANK = "Blank"
SiteKey = tuple[str, str]
VillageKey = tuple[str, str, str | None]


@dataclass(slots=True)
class Place:
    """A site or a village as one file has it."""

    site_code: str
    site_type: str
    #: What the totals count it under.
    type: str
    province: str | None
    village_code: str | None = None
    village_name: str | None = None
    values: dict[str, str | None] = field(default_factory=dict)

    @property
    def is_target(self) -> bool:
        return C.is_pure_target(self.type)


@dataclass(slots=True)
class CpmSheet:
    sites: dict[SiteKey, Place] = field(default_factory=dict)
    villages: dict[VillageKey, Place] = field(default_factory=dict)


Read = Callable[[str], object]


def _short(text: str | None, length: int) -> str | None:
    """No longer than its column: a mistyped cell must not stop an import."""
    return text and text[:length]


def _day(read: Read, day: str, typed: str | None = None) -> str | None:
    from app.services.cpm_import import CpmImportService

    return day_text(CpmImportService._date(read(day)), _text(read(typed)) if typed else None) or None


def _company(read: Read) -> str | None:
    name = _text(read("site_contractor"))
    return None if C.is_status_word(name) or C.is_site_key(name, C.clean(read("site_code"))) else name


def _joined(*parts: str | None) -> str | None:
    return " · ".join(p for p in parts if p) or None


def _number(value: object) -> str | None:
    from app.services.cpm_import import CpmImportService

    return number_text(CpmImportService._num(value)) or None


def _acceptance(authority: str) -> dict[str, Callable[[Read], str | None]]:
    from app.services.cpm_import import cpm_letter_day

    def letter(read: Read) -> str | None:
        day = cpm_letter_day(read(f"{authority}_letter_date"))
        return _joined(_text(read(f"{authority}_letter_number")), day_text(day))

    def result(read: Read) -> str | None:
        status = _text(read(f"{authority}_status"))
        if status:
            return C.cpm_label(status)
        techs = {tech: _text(read(f"{authority}_{tech.lower()}")) for tech in TECHNOLOGIES}
        return _joined(*(f"{tech} {cell_verdict(said, tech).lower()}" for tech, said in techs.items() if said))

    return {authority: result, f"{authority}_letter": letter}


def _site_values() -> dict[str, Callable[[Read], str | None]]:
    return {
        "stage": lambda r: stage_text(C.normalize_stage(r("last_stage"))) or None,
        "on_air": lambda r: _day(r, "launch_date_greg", "launch_date_shamsi"),
        "technology": lambda r: _text(r("requested_tech")),
        "power": lambda r: _text(r("power_status")),
        "site_contractor": _company,
        "plan": lambda r: _text(r("monthly_plan")),
        "project": lambda r: _text(r("project_name")),
        "equipment": lambda r: _text(r("equipment_type")),
        "referral": lambda r: _joined(_text(r("referral_letter")), day_text(None, _text(r("referral_date_shamsi")))),
        "province": lambda r: C.canonical_province(r("province")),
    }


def _village_values() -> dict[str, Callable[[Read], str | None]]:
    return {
        **_acceptance("ict"), **_acceptance("cra"),
        "households": lambda r: _number(r("households")),
        "population": lambda r: _number(r("population")),
    }


def village_type(value: object) -> str:
    return C.normalize_persian(C.clean(value)) or BLANK


def site_type_of(site_code: str, site_type: str) -> str:
    """A site without an ID is counted apart from the others."""
    return C.NO_SITE_ID if C.is_unnumbered(site_code) else site_type


def _add_site(sheet: CpmSheet, village: Place, values: dict, read: Read) -> None:
    """A site counts by its هدف villages. Its rows repeat it once per village:
    the first one that has a value speaks for it."""
    key = (village.site_code, village.site_type)
    site = sheet.sites.get(key)
    if site is None:
        site = sheet.sites[key] = Place(*key, site_type_of(*key), village.province)
    for name, value_of in values.items():
        if site.values.get(name) is None:
            site.values[name] = value_of(read)


def read_sheet(frame: pd.DataFrame) -> CpmSheet:
    """Every site and village of the workbook ``cpm_workbook.read_sheet`` read."""
    columns = C.COL | C.locate_history(list(frame.columns))[0]
    of_site, of_village = _site_values(), _village_values()
    sheet = CpmSheet()
    for raw in frame.values.tolist():
        def read(name: str, raw: list = raw) -> object:
            return raw[columns[name]] if columns[name] < len(raw) else None

        site_code, site_type, code = (C.clean(read(n)) for n in ("site_code", "site_type", "village_code"))
        if site_code is None or site_type is None:
            continue
        village = Place(
            _short(C.own_site_code(site_code, code), 80), _short(site_type, 80), _short(village_type(read("target_flag")), 80),
            C.canonical_province(read("province")), _short(code, 50), _short(_text(read("village_name")), 255),
        )
        key = (village.site_code, village.site_type, village.village_code)
        held = sheet.villages.get(key)
        if held is None or (village.is_target and not held.is_target):
            village.values = {name: value_of(read) for name, value_of in of_village.items()}
            sheet.villages[key] = village
        if village.is_target:
            _add_site(sheet, village, of_site, read)
    return sheet
