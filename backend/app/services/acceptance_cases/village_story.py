"""A village's whole ICT or CRA story (UEP-104): what every CPM file said and
what was done in UEP, oldest first. The right side of the History tab.

A result that was corrected is told as it was first recorded; each correction
follows as a step of its own, with the old and the new values.
"""
from __future__ import annotations

from dataclasses import replace
from datetime import date, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.acceptance_case import AcceptanceCaseEvent
from app.models.cpm_acceptance import CpmAcceptanceRecord

from . import filed as F
from . import rules
from .filed import Filed, Notebook

#: The dot of a step, the board's colours by meaning.
DOT_FILED, DOT_WAITING, DOT_RETURNED = "filed", "waiting", "returned"
DOT_APPROVED, DOT_REJECTED, DOT_CORRECTED = "approved", "rejected", "corrected"

#: A step with the moment it is ordered by.
Dated = tuple[datetime, dict]


def _step(at: datetime, title: str, dot: str, *, sub: str | None = None, note: str | None = None,
          letter_no: str | None = None, changes: list[dict] | None = None) -> Dated:
    at = F.utc(at)
    return at, {
        "title": title, "at": at.isoformat(), "date": rules.local_date(at).isoformat(), "sub": sub, "dot": dot,
        "note": note, "letter": {"no": letter_no} if letter_no else None, "changes": changes or [],
    }


def _said(techs: dict[str, str]) -> str:
    return ", ".join(f"{tech} {result}" for tech, result in techs.items())


def _joined(*parts: str | None) -> str:
    return ", ".join(p for p in parts if p)


def as_first_recorded(filed: Filed, book: Notebook) -> tuple[Filed, str | None]:
    """The result before any correction, and the comment it had then."""
    corrected = book.corrections(filed.id)
    if not corrected:
        return filed, book.comment(filed)
    before = corrected[0].meta["before"]
    day = before["letter_date"]
    first = replace(filed, techs=before["techs"], letter_no=before["letter_no"],
                    letter_date=date.fromisoformat(day) if day else None)
    return first, before["comment"]


def _verdict_dot(filed: Filed) -> str:
    return DOT_REJECTED if filed.has_rejection else DOT_APPROVED


def _cpm_step(record: CpmAcceptanceRecord, book: Notebook) -> Dated:
    if not record.decided:
        return _step(record.recorded_at, "Pending in the CPM file", DOT_WAITING, note=record.comment)
    first, comment = as_first_recorded(F.of_record(record), book)
    title = "Rejected in the CPM file" if first.has_rejection else "Approved in the CPM file"
    return _step(record.recorded_at, title, _verdict_dot(first), sub=_said(first.techs), note=comment,
                 letter_no=first.letter_no)


def _round_steps(filed: Filed, book: Notebook, names: dict[int, str]) -> list[Dated]:
    """One filing in UEP: filed, then confirmed or returned. A result that MTN
    recorded itself counts at once, so it is one step."""
    first, comment = as_first_recorded(filed, book)
    who = names.get(filed.filed_by)
    sub = _joined("UEP", f"by {who}" if who else None, _said(first.techs))
    if filed.by_staff and filed.status == "confirmed":
        return [_step(filed.at, "Result recorded", _verdict_dot(first), sub=sub, note=comment,
                      letter_no=first.letter_no)]
    steps = [_step(filed.at, "Result filed", DOT_FILED, sub=sub, note=comment, letter_no=first.letter_no)]
    reviewer = names.get(filed.reviewed_by)
    checked = _joined("UEP", f"by {reviewer}" if reviewer else None)
    if filed.status == "confirmed":
        steps.append(_step(filed.reviewed_at or filed.at, "Confirmed", _verdict_dot(first), sub=checked))
    elif filed.status == "returned":
        steps.append(_step(filed.reviewed_at or filed.at, "Returned", DOT_RETURNED, sub=checked,
                           note=filed.review_comment))
    return steps


def _correction_step(event: AcceptanceCaseEvent, names: dict[int, str]) -> Dated:
    return _step(event.created_at, f"Corrected by {names.get(event.actor_user_id) or 'MTN'}", DOT_CORRECTED,
                 sub="UEP", note=event.comment, changes=event.meta["changes"])


def build(db: Session, authority: str, village_id: int) -> list[dict]:
    from .history import _names

    records = list(db.scalars(select(CpmAcceptanceRecord).where(
        CpmAcceptanceRecord.village_id == village_id, CpmAcceptanceRecord.authority == authority)))
    rounds = F.rounds_of(db, authority, village_id)
    results = [*(F.of_record(r) for r in records), *rounds]
    book = F.read_notes(db, authority, results)
    corrections = [e for f in results for e in book.corrections(f.id)]
    names = _names(db, [i for f in rounds for i in (f.filed_by, f.reviewed_by)]
                   + [e.actor_user_id for e in corrections])
    steps = [_cpm_step(r, book) for r in records]
    for filed in rounds:
        steps += _round_steps(filed, book, names)
    steps += [_correction_step(e, names) for e in corrections]
    return [step for _at, step in sorted(steps, key=lambda s: s[0])]
