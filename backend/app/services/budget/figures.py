"""UEP's own jobs put through the budget rules: the answer behind the page."""
from __future__ import annotations

import io
from collections import defaultdict
from dataclasses import dataclass
from datetime import date

from openpyxl import Workbook
from openpyxl.styles import Font
from openpyxl.utils import get_column_letter
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import jalali
from app.core.spreadsheet import formula_safe
from app.models.reference import Province
from app.models.workitem import Site, Village, WorkItem
from app.services import cpm_columns as C
from app.services.acceptance_workflow import STATUS_APPROVED
from app.services.mojri_tracker import normalize_key_part

from . import calc, files
from . import sources as S

ON_AIR, ASSIGNED = "onair", "assigned"
NEW_PRICE, SAME_PRICE = "new", "same"
#: The files without which there is no budget to show.
REQUIRED = (S.ALLOCATED, S.PRICES)

NO_DATE = "No on-air date"
NO_YEAR = "On air before the first allocated year"
NO_PRICE = "No row in the price book"
NO_SITE = "Extra cost without a site on air"
WAITS = "Does not fit any year yet"


@dataclass
class ToCheck:
    code: str
    site_type: str
    note: str
    amount: int = 0


@dataclass
class Figures:
    years: list[int]
    rows: list[dict]
    steps: dict
    provinces: dict
    jobs: list[calc.Job]
    homes: dict[int, tuple[int, int]]
    codes: dict[int, str]
    to_check: list[ToCheck]


def _day(gregorian: date | None, shamsi: str | None) -> date | None:
    """The real date cell first; the typed Shamsi text only when it is empty."""
    if gregorian or not shamsi:
        return gregorian
    try:
        return jalali.parse_shamsi(shamsi)
    except ValueError:
        return None


def _shamsi_year(day: date | None) -> int | None:
    return jalali.to_shamsi(day)[0] if day else None


def _targets(db: Session) -> dict[int, tuple[int, bool]]:
    """Work item -> (target villages, all of them approved by ICT and CRA)."""
    codes: dict[int, set] = defaultdict(set)
    waiting: set[int] = set()
    for item, village, code, kind, ict, cra in db.execute(
        select(Village.work_item_id, Village.id, Village.village_code, Village.target_classification,
               Village.ict_status, Village.cra_status).where(Village.deleted_at.is_(None))):
        if not C.is_pure_target(kind):
            continue
        codes[item].add(normalize_key_part(code) or f"#{village}")
        if ict != STATUS_APPROVED or cra != STATUS_APPROVED:
            waiting.add(item)
    return {item: (len(found), item not in waiting) for item, found in codes.items()}


def load_jobs(db: Session) -> tuple[list[calc.Job], dict[int, str], list[ToCheck]]:
    """Every live job, its site code, and the ones on air without a date."""
    targets = _targets(db)
    jobs, codes, undated = [], {}, []
    for w in db.execute(
        select(WorkItem.id, WorkItem.site_type, WorkItem.requested_technology, WorkItem.last_stage, WorkItem.dt_status,
               WorkItem.launch_date_gregorian, WorkItem.launch_date_shamsi, WorkItem.referral_date_gregorian,
               WorkItem.referral_date_shamsi, Site.site_code, Province.name.label("province"))
        .join(Site, Site.id == WorkItem.site_id).outerjoin(Province, Province.id == Site.province_id)
        .where(WorkItem.deleted_at.is_(None)).order_by(WorkItem.id)):
        live = C.is_onair_stage(w.last_stage)
        on_air = _day(w.launch_date_gregorian, w.launch_date_shamsi) if live else None
        assigned = _day(w.referral_date_gregorian, w.referral_date_shamsi)
        villages, accepted = targets.get(w.id, (0, False))
        codes[w.id] = w.site_code
        if live and on_air is None:
            undated.append(ToCheck(w.site_code, w.site_type or "", NO_DATE))
        jobs.append(calc.Job(
            id=w.id, site_type=S.fold(w.site_type), technology=S.tech_key(w.requested_technology), villages=villages,
            province=w.province, assigned=assigned, on_air=on_air, assigned_year=_shamsi_year(assigned),
            year=_shamsi_year(on_air), tested=C.normalize_dt_status(w.dt_status) == C.DT_STATUS_DONE, accepted=accepted,
        ))
    return jobs, codes, undated


def accepted_keys(db: Session) -> set[tuple[str | None, str]]:
    jobs, codes, _ = load_jobs(db)
    return {(normalize_key_part(codes[j.id]), j.site_type) for j in jobs if j.accepted and j.year is not None}


def _add_costs(jobs: list[calc.Job], codes: dict[int, str], extra: list[dict], depreciated: list[dict]) -> list[ToCheck]:
    """Extra costs and ICT's list on their jobs. Returns the costs left over."""
    by_site: dict[str | None, list[calc.Job]] = defaultdict(list)
    for job in jobs:
        if job.on_air is not None:
            by_site[normalize_key_part(codes[job.id])].append(job)
    for own in by_site.values():
        own.sort(key=lambda j: (j.on_air, j.id))
    left: dict[tuple[str, str], int] = defaultdict(int)
    for row in extra:
        own, kind = by_site.get(normalize_key_part(row["site_code"]), []), row["site_type"]
        job = next((j for j in own if not kind or j.site_type == S.fold(kind)), None)
        if job is None:
            left[row["site_code"], kind or ""] += row["amount"]
        else:
            job.extra += row["amount"]
    for row in depreciated:
        for job in by_site.get(normalize_key_part(row["site_code"]), []):
            if job.site_type == S.fold(row["site_type"]):
                job.depreciated, job.listed = True, row["amount"]
    return [ToCheck(code, kind, NO_SITE, amount) for (code, kind), amount in left.items()]


def book_of(rows: list[dict]) -> calc.PriceBook:
    return calc.PriceBook([(r["resolution"], date.fromisoformat(r["valid_from"]), S.fold(r["site_type"]), r["technology"],
                            (r["price_1"], r["price_2"], r["price_3"])) for r in rows])


def years_of(budget: dict[int, int], jobs: list[calc.Job], today: date) -> list[int]:
    """From the first allocated year to the last one that has a budget or a site."""
    now = _shamsi_year(today)
    latest = max((j.year for j in jobs if j.year and j.year <= now), default=0)
    return list(range(min(budget), max(max(budget), latest) + 1))


def work_out(jobs, codes, to_check, sources: dict[str, list[dict]], *, price_date: str, moved: str, today: date) -> Figures:
    book = book_of(sources[S.PRICES])
    budget = {r["year"]: r["amount"] for r in sources[S.ALLOCATED]}
    years = years_of(budget, jobs, today)
    to_check = [*to_check, *_add_costs(jobs, codes, sources.get(S.EXTRA, []), sources.get(S.DEPRECIATED, []))]
    for job in jobs:
        # A job that is not on air has only its assignment to go by.
        day = job.assigned if price_date == ASSIGNED else job.on_air or job.assigned
        price = book.price(job, day)
        job.price = price or 0
        if job.on_air and price is None:
            to_check.append(ToCheck(codes[job.id], job.site_type, NO_PRICE))
        if job.year is not None and job.year < years[0]:
            to_check.append(ToCheck(codes[job.id], job.site_type, NO_YEAR, job.due))
    first_days = {y: jalali.from_shamsi_date(y, 1, 1) for y in years}
    rows, homes = calc.fill(jobs, budget, years, (lambda job, year: book.price(job, first_days[year])) if moved == NEW_PRICE else None)
    to_check += [ToCheck(codes[j.id], j.site_type, WAITS, j.due) for j in jobs if j.year in first_days and j.id not in homes]
    steps, provinces = calc.summarise(jobs, homes, years)
    return Figures(years, rows, steps, provinces, jobs, homes, codes, to_check)


def build(db: Session, *, price_date: str = ON_AIR, moved: str = NEW_PRICE) -> Figures | None:
    """None while the allocated budget or the price book is not there."""
    sources = {key: f.rows for key, f in files.in_use(db).items()}
    if any(not sources.get(key) for key in REQUIRED):
        return None
    jobs, codes, undated = load_jobs(db)
    return work_out(jobs, codes, undated, sources, price_date=price_date, moved=moved, today=jalali.tehran_today())


def missing(db: Session) -> list[str]:
    have = files.in_use(db)
    return [S.SOURCES[key].name for key in REQUIRED if key not in have]


# --------------------------------------------------------------------------
# What is sent
# --------------------------------------------------------------------------
_COUNTS = {"year", "jobs", "came_count", "sent_count", "next_count", "took_count"}


def _bn(value):
    """Rial to billion rial, all the way down; counts and years stay."""
    if isinstance(value, dict):
        return {k: v if k in _COUNTS else _bn(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_bn(v) for v in value]
    return round(value / 1e9, 3)


def payload(figures: Figures, today: date) -> dict:
    counts: dict[str, list[int]] = {}
    for site in figures.to_check:
        found = counts.setdefault(site.note, [0, 0])
        found[0] += 1
        found[1] += site.amount
    return {
        "ready": True,
        "current_year": _shamsi_year(today),
        "years": figures.years,
        "rows": _bn(figures.rows),
        "steps": _bn(figures.steps),
        "provinces": {name: _bn(p) for name, p in figures.provinces.items()},
        "to_check": [{"what": what, "count": n, "amount": _bn(amount)} for what, (n, amount) in counts.items()],
    }


STEP_NAMES = {"asg": "Assigned budget", "air": "Used", "dt": "Drive test", "ok": "Accepted", "dep": "Depreciated"}


def workbook(figures: Figures) -> bytes:
    """Years, provinces, every job, and what needs a look. Amounts in rial."""
    book = Workbook()
    book.remove(book.active)

    def sheet(title: str, headers: list[str], rows) -> None:
        page = book.create_sheet(title)
        page.append(headers)
        for row in rows:
            page.append([formula_safe(v) for v in row])
        for i, header in enumerate(headers, start=1):
            page.cell(row=1, column=i).font = Font(bold=True)
            page.column_dimensions[get_column_letter(i)].width = max(12, min(30, len(header) + 4))
        for line in page.iter_rows(min_row=2):
            for cell in line:
                if isinstance(cell.value, int) and cell.value >= 10_000:
                    cell.number_format = "#,##0"
        page.freeze_panes = "A2"

    both = [f"{name}{part}" for name in STEP_NAMES.values() for part in ("", ", extra cost")]

    def amounts(account: dict) -> list[int]:
        return [v for key in STEP_NAMES for v in (account[key], account["extra"][key])]

    sheet("Years", ["Year", "Allocated budget", *both, "Moved to the next year", "Went back a year", "Not used"], (
        [r["year"], r["budget"], *amounts(figures.steps["years"][i]), r["next"], r["sent_back"], r["left"]]
        for i, r in enumerate(figures.rows)))
    sheet("Provinces", ["Province", "Jobs on air", *both], (
        [name, p["total"]["jobs"], *amounts(p["total"])] for name, p in sorted(figures.provinces.items())))
    names = {S.fold(n): n for n in S.SITE_TYPES}
    sheet("Sites", ["Site ID", "Site type", "Technology", "Target villages", "Province", "Assigned", "On air", "Site cost",
                    "Extra cost", "Budget year", "Paid in that year", "Drive test", "Accepted", "Depreciated"], (
        [figures.codes[j.id], names.get(j.site_type, j.site_type), j.technology, j.villages, j.province,
         jalali.format_shamsi(j.assigned), jalali.format_shamsi(j.on_air), j.price, j.extra,
         *(figures.homes.get(j.id) or (None, None)),
         *("Yes" if j.amount(step) else "No" for step in ("dt", "ok", "dep"))] for j in figures.jobs))
    sheet("To check", ["Site ID", "Site type", "What", "Amount"], (
        [s.code, names.get(S.fold(s.site_type), s.site_type), s.note, s.amount or None] for s in figures.to_check))
    buffer = io.BytesIO()
    book.save(buffer)
    return buffer.getvalue()
