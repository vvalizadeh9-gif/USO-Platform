"""The Acceptance pages as spreadsheets (UEP-104): one row per village.

To do, History, ICT/CRA validation and My basket each have an Export button.
Every file is built from the page's own query and filters, so it cannot hold a
village the page would not show, and all of them have the same columns.
"""
from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, replace
from datetime import date

from sqlalchemy.orm import Session

from app.core import jalali
from app.models.reference import User
from app.services import acceptance_validation as validation
from app.services import acceptance_site_export as sheet
from app.services.acceptance_cases import counts, filing_view, filings, inbox
from app.services.acceptance_cases import filed as F
from app.services.tech_parser import parse_technologies

VIEW_TODO, VIEW_HISTORY, VIEW_VALIDATION, VIEW_BASKET = "todo", "history", "validation", "basket"
VIEWS = (VIEW_TODO, VIEW_HISTORY, VIEW_VALIDATION, VIEW_BASKET)
TITLES = {VIEW_TODO: "to do", VIEW_HISTORY: "history", VIEW_VALIDATION: "validation", VIEW_BASKET: "my basket"}

COLUMNS = [
    ("Village ID", "village_code"), ("Village", "village_name"), ("Site ID", "site_code"),
    ("Province", "province"), ("DT contractor", "contractor"),
    ("2G", "2G"), ("3G", "3G"), ("4G", "4G"), ("Status", "status"),
    ("Letter number", "letter_no"), ("Letter date", "letter_date"),
    ("Why rejected", "why"), ("Owner", "owner"), ("Comment", "comment"),
]
WIDTHS = [14, 26, 14, 18, 22, 12, 12, 12, 18, 18, 13, 22, 20, 50]
FROM = ("From", "from")

#: Words of the pages: a technology's state, and a village's status.
TECH_WORDS = {"approved": "Approved", "rejected": "Rejected", "waiting": "Waiting", "in_validation": "In validation"}
BUCKET_WORDS = {
    filing_view.NOT_FILLED: "No result yet", filing_view.REJECTED: "Rejected",
    filing_view.REJECTED_TEAMS: "With teams", filing_view.WAITING: "Waiting",
    filing_view.IN_VALIDATION: "In validation",
}
FILING_WORDS = {"waiting": "Waiting for check", "confirmed": "Confirmed", "returned": "Returned"}
SOURCE_WORDS = {F.SOURCE_CPM: F.CPM_FILE, F.SOURCE_UEP: "UEP"}


class ExportError(ValueError):
    """A bad filter (400)."""


@dataclass(frozen=True)
class Ask:
    """The page and its filters, as its address has them."""

    authority: str
    view: str
    bucket: str | None = None
    part: str | None = None
    month: str | None = None
    status: str = "all"
    contractor_id: int | None = None
    region_id: int | None = None
    q: str | None = None


def _place(row: dict) -> dict:
    return {key: row.get(key) for key in ("village_code", "village_name", "site_code", "province", "contractor")}


# --------------------------------------------------------------------------
# To do and My basket
# --------------------------------------------------------------------------
#: The numbers over the lists that are no status bucket.
_PARTS: dict[str, Callable[[dict], bool]] = {
    "late": lambda r: r["over_sla"], "quiet": lambda r: r["stale"], "returned": lambda r: bool(r["returned"]),
}


def _in_bucket(row: dict, bucket: str | None) -> bool:
    if not bucket:
        return True
    return _PARTS[bucket](row) if bucket in _PARTS else row["status_bucket"] == bucket


def _open_villages(db: Session, user: User, ask: Ask) -> list[dict]:
    counts.ensure_synced(db)
    found = inbox.build(db, user, ask.authority, counts.TAB_ALL,
                        inbox.Filters(q=ask.q, contractor_id=ask.contractor_id), inbox.VIEW_VILLAGES)["rows"]
    rows = [r for r in found if _in_bucket(r, ask.bucket)]
    current = F.current_results(db, ask.authority, [r["village_id"] for r in rows])
    letters = F.load(db, list(current.values()))
    return [_open_village(r, letters.get(current.get(r["village_id"]))) for r in rows]


def _open_village(row: dict, letter: F.Filed | None) -> dict:
    """An open village with the letter of its latest result, when it has one."""
    said = (row["rejected"] or {}).get("comment") or (row["last_comment"] or {}).get("text")
    return {
        **_place(row), **{t["tech"]: TECH_WORDS[t["state"]] for t in row["techs"]},
        "status": BUCKET_WORDS[row["status_bucket"]],
        "letter_no": letter.letter_no if letter else None,
        "letter_date": jalali.format_shamsi(letter.letter_date) if letter else None,
        "why": row["category"], "owner": row["basket_owner"] if row["state"] == "rejected" else None,
        "comment": said,
    }


# --------------------------------------------------------------------------
# History
# --------------------------------------------------------------------------
def _history(db: Session, user: User, ask: Ask) -> list[dict]:
    month = filings.parse_month(ask.month, counts.clock(db).today)
    rows = list(filings.export_rows(db, user, filings.Query(ask.authority, month, ask.status or "all", ask.q)))
    companies = filings.contractors(db, {r["village_id"] for r in rows})
    return [{
        **_place(r), "contractor": companies.get(r["village_id"]),
        **{t["tech"]: TECH_WORDS[t["result"]] for t in r["techs"]},
        "status": FILING_WORDS[r["status"]], "letter_no": r["letter_no"], "letter_date": r["letter_date_shamsi"],
        "why": r["why"].category.label if r["why"] else None, "owner": r["why"].owner if r["why"] else None,
        "comment": r["comment"], "from": SOURCE_WORDS[r["source"]],
    } for r in rows]


# --------------------------------------------------------------------------
# Validation
# --------------------------------------------------------------------------
_CHECK_PARTS: dict[str, Callable[[dict], bool]] = {
    "late": lambda r: r["late"], "rejection": lambda r: r.get("has_rejection", False),
    "recovered": lambda r: "recovery" in r,
}


def _checks(db: Session, user: User, ask: Ask) -> list[dict]:
    if ask.part and ask.part not in _CHECK_PARTS:
        raise ExportError(f"part must be one of {', '.join(_CHECK_PARTS)}")
    found = validation.village_inbox(db, user, ask.authority, validation.Filters(
        contractor_id=ask.contractor_id, region_id=ask.region_id, q=ask.q))
    wanted = _CHECK_PARTS.get(ask.part, lambda _r: True)
    letters = {letter["id"]: letter for letter in found["letters"]}
    return [*(_recovered(r) for r in found["recoveries"] if wanted(r)),
            *(_waiting(r, letters[r["letter_id"]]) for r in found["rows"] if wanted(r))]


def _recovered(row: dict) -> dict:
    return {
        **_place(row), **dict.fromkeys(parse_technologies(row["tech"]), "Recovered"), "status": "Recovered",
        "why": row["reason"], "owner": row["owner"], "comment": (row["recovery"] or {}).get("comment"),
    }


def _waiting(row: dict, letter: dict) -> dict:
    return {
        **_place(row), **{t["tech"]: t["claimed_status"] for t in row["techs"]}, "status": FILING_WORDS["waiting"],
        "letter_no": letter["number"], "letter_date": letter["date_shamsi"],
        "why": row["proposed_reason"], "owner": row["proposed_owner_name"], "comment": row["proposed_comment"],
    }


# --------------------------------------------------------------------------
# The file
# --------------------------------------------------------------------------
_READERS = {VIEW_TODO: _open_villages, VIEW_BASKET: _open_villages, VIEW_HISTORY: _history, VIEW_VALIDATION: _checks}


def build(db: Session, user: User, ask: Ask) -> bytes:
    if ask.view not in _READERS:
        raise ExportError(f"view must be one of {', '.join(VIEWS)}")
    rows = _READERS[ask.view](db, user, replace(ask, q=(ask.q or "").strip() or None))
    is_history = ask.view == VIEW_HISTORY
    return sheet.build_village_sheet(
        rows, columns=[*COLUMNS, FROM] if is_history else COLUMNS, widths=[*WIDTHS, 12],
        label=f"{ask.authority} {TITLES[ask.view]}", total=len(rows),
        sites=len({r["site_code"] for r in rows}),
    )


def filename(ask: Ask, *, today: date | None = None) -> str:
    return sheet.filename(TITLES[ask.view].replace(" ", "_"), authority=ask.authority, generated_on=today)
