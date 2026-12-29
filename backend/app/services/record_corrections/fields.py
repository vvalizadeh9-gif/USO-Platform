"""The plain values of a record that came from the CPM file: of the site and of
its villages. Each one knows how it is shown, checked and written.

A value travels as text, the way the page shows it: a Shamsi day, a stage with
spaces, a number without trailing zeros. Two values are the same when their
texts are.
"""
from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import jalali
from app.core.digits import to_latin
from app.models.record_correction import ENTITY_SITE, ENTITY_VILLAGE, ENTITY_WORK_ITEM
from app.models.reference import Contractor, Province
from app.models.workitem import Site, Village, WorkItem
from app.services import cpm_columns as C
from app.services.tech_parser import KNOWN_TECHNOLOGIES, parse_technologies

from .errors import CorrectionError

Record = Site | WorkItem | Village


# --------------------------------------------------------------------------
# Texts
# --------------------------------------------------------------------------
def day_text(day: date | None, typed: str | None = None) -> str:
    """A day as Shamsi text; ``typed`` is what CPM has where the day is not known."""
    if day is None and typed:
        try:
            day = jalali.parse_shamsi(typed)
        except ValueError:
            return typed
    return jalali.format_shamsi(day) or ""


def number_text(value: float | int | None) -> str:
    return "" if value is None else f"{value:.6f}".rstrip("0").rstrip(".")


def stage_text(value: str | None) -> str:
    return (value or "").replace("_", " ")


def plain_text(value: str | None) -> str:
    return value or ""


# --------------------------------------------------------------------------
# Checks
# --------------------------------------------------------------------------
def checked_day(text: str, label: str) -> date | None:
    """The day a person typed. It can be empty, and never later than today."""
    try:
        day = jalali.parse_shamsi(text)
    except ValueError:
        raise CorrectionError(f"{label}: this is not a day. Write it like 1405/07/01.") from None
    if day is not None and day > jalali.tehran_today():
        raise CorrectionError(f"{label} cannot be later than today.")
    return day


def _number(text: str, label: str, low: float, high: float) -> float | None:
    if not text:
        return None
    try:
        value = float(text)
    except ValueError:
        raise CorrectionError(f"{label} must be a number.") from None
    if not low <= value <= high:
        raise CorrectionError(f"{label} must be between {number_text(low)} and {number_text(high)}.")
    return value


@dataclass(frozen=True)
class Lookups:
    """Names to ids, read once for one save."""

    provinces: dict[str, int] = field(default_factory=dict)
    contractors: dict[str, int] = field(default_factory=dict)

    @classmethod
    def load(cls, db: Session) -> Lookups:
        return cls(
            {C.normalize_persian(name): i for i, name in db.execute(select(Province.id, Province.name))},
            {name.strip().casefold(): i for i, name in db.execute(select(Contractor.id, Contractor.name))},
        )

    def province(self, name: str) -> int:
        found = self.provinces.get(C.normalize_persian(name))
        if found is None:
            raise CorrectionError("Pick a province from the list.")
        return found

    def contractor(self, name: str) -> int | None:
        if not name:
            return None
        found = self.contractors.get(name.strip().casefold())
        if found is None:
            raise CorrectionError(f"{name} is not a contractor in UEP.")
        return found


# --------------------------------------------------------------------------
# The fields
# --------------------------------------------------------------------------
@dataclass(frozen=True)
class PlainField:
    key: str
    label: str
    entity: str
    read: Callable[[Record], str]
    write: Callable[[Record, str, Lookups], None]


def _text_field(key: str, label: str, entity: str, column: str) -> PlainField:
    limit = {ENTITY_SITE: Site, ENTITY_WORK_ITEM: WorkItem, ENTITY_VILLAGE: Village}[entity] \
        .__table__.c[column].type.length

    def write(record: Record, text: str, _look: Lookups) -> None:
        if len(text) > limit:
            raise CorrectionError(f"{label} is longer than {limit} letters.")
        setattr(record, column, text or None)

    return PlainField(key, label, entity, lambda r: plain_text(getattr(r, column)), write)


def _number_field(key: str, label: str, entity: str, column: str, *, low: float, high: float,
                  whole: bool = False) -> PlainField:
    def write(record: Record, text: str, _look: Lookups) -> None:
        value = _number(text, label, low, high)
        if whole and value is not None:
            if value != int(value):
                raise CorrectionError(f"{label} must be a whole number.")
            value = int(value)
        setattr(record, column, value)

    return PlainField(key, label, entity, lambda r: number_text(getattr(r, column)), write)


def _day_field(key: str, label: str, day_column: str, typed_column: str) -> PlainField:
    def write(record: Record, text: str, _look: Lookups) -> None:
        day = checked_day(text, label)
        setattr(record, day_column, day)
        setattr(record, typed_column, jalali.format_shamsi(day))

    return PlainField(key, label, ENTITY_WORK_ITEM,
                      lambda r: day_text(getattr(r, day_column), getattr(r, typed_column)), write)


def _write_technology(record: WorkItem, text: str, _look: Lookups) -> None:
    if not parse_technologies(text):
        raise CorrectionError("Pick one technology at least.")
    record.requested_technology = text


def _write_stage(record: WorkItem, text: str, _look: Lookups) -> None:
    if len(text) > 60:
        raise CorrectionError("Pick a stage from the list.")
    record.last_stage = C.normalize_stage(text)


def _write_province(record: Site, text: str, look: Lookups) -> None:
    record.province_id = look.province(text)


def _write_site_contractor(record: WorkItem, text: str, look: Lookups) -> None:
    record.site_contractor_id = look.contractor(text)


SITE_FIELDS: tuple[PlainField, ...] = (
    PlainField("province", "Province", ENTITY_SITE,
               lambda s: s.province.name if s.province else "", _write_province),
    _text_field("county", "County", ENTITY_SITE, "county"),
    PlainField("technology", "Technology", ENTITY_WORK_ITEM,
               lambda w: "".join(parse_technologies(w.requested_technology)), _write_technology),
    _day_field("on_air", "On air date", "launch_date_gregorian", "launch_date_shamsi"),
    PlainField("site_contractor", "Site contractor", ENTITY_WORK_ITEM,
               lambda w: w.site_contractor.name if w.site_contractor else "", _write_site_contractor),
    PlainField("stage", "Last stage in CPM", ENTITY_WORK_ITEM, lambda w: stage_text(w.last_stage), _write_stage),
    _text_field("power", "Power", ENTITY_WORK_ITEM, "power_status"),
    _text_field("project", "Project", ENTITY_WORK_ITEM, "project_name"),
    _text_field("equipment", "Equipment", ENTITY_WORK_ITEM, "equipment_type"),
    _text_field("letter_no", "Referral letter", ENTITY_WORK_ITEM, "referral_letter_number"),
    _day_field("letter_date", "Referral date", "referral_date_gregorian", "referral_date_shamsi"),
    _number_field("lat", "Site latitude", ENTITY_SITE, "latitude", low=-90, high=90),
    _number_field("lng", "Site longitude", ENTITY_SITE, "longitude", low=-180, high=180),
)
VILLAGE_FIELDS: tuple[PlainField, ...] = (
    _text_field("name", "Village name", ENTITY_VILLAGE, "village_name"),
    _text_field("county", "County", ENTITY_VILLAGE, "county"),
    _text_field("district", "District", ENTITY_VILLAGE, "district"),
    _text_field("rural", "Rural district", ENTITY_VILLAGE, "rural_district"),
    _number_field("households", "Households", ENTITY_VILLAGE, "households", low=0, high=10_000_000, whole=True),
    _number_field("population", "Population", ENTITY_VILLAGE, "population", low=0, high=100_000_000, whole=True),
    _number_field("lat", "Latitude", ENTITY_VILLAGE, "latitude", low=-90, high=90),
    _number_field("lng", "Longitude", ENTITY_VILLAGE, "longitude", low=-180, high=180),
)
SITE_BY_KEY = {f.key: f for f in SITE_FIELDS}
VILLAGE_BY_KEY = {f.key: f for f in VILLAGE_FIELDS}


# --------------------------------------------------------------------------
# On the wire
# --------------------------------------------------------------------------
TECHNOLOGY = "technology"


def to_wire(key: str, text: str | None) -> str | list[str]:
    """Technology is a list on the page, everything else is text."""
    return parse_technologies(text) if key == TECHNOLOGY else text or ""


def from_wire(key: str, value: object) -> str:
    if key == TECHNOLOGY:
        chosen = value if isinstance(value, list) else []
        if not set(chosen) <= set(KNOWN_TECHNOLOGIES):
            raise CorrectionError("Pick the technology from the list.")
        return "".join(t for t in KNOWN_TECHNOLOGIES if t in chosen)
    if value is not None and not isinstance(value, (str, int, float)):
        raise CorrectionError("This value cannot be read.")
    return to_latin(str(value)).strip() if key in _LATIN else str(value or "").strip()


#: Numbers and days may be typed with Persian digits.
_LATIN = {"lat", "lng", "households", "population", "on_air", "letter_date"}


def shown(key: str, text: str) -> str:
    """In the history and the audit log."""
    return ", ".join(parse_technologies(text)) if key == TECHNOLOGY and text else text or "Empty"
