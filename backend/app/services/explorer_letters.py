"""The ICT and CRA letters of one site (UEP-81), and who may open their files.

A letter of the site is a **confirmed** answer: a Validated filing round of one
of its هدف villages. A filing still waiting for validation, a returned one and
a withdrawn one are not letters of the site. Rounds with the same authority and
number are one letter, whatever the villages it covers; other sites' villages
on it are only ever counted, never named.

Whoever may open the site may open its letters. :func:`opened_file` therefore
asks for both: the site in the caller's Explorer scope, and the file on a
letter shown for that site.
"""
from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable, Sequence

from sqlalchemy import func, select, tuple_
from sqlalchemy.orm import Session

from app.models.acceptance_workflow import (
    CLAIM_REJECTED,
    REVIEW_VALIDATED,
    AcceptanceEvidence,
    AcceptanceSubmission,
)
from app.models.reference import User
from app.models.workitem import Village
from app.services import evidence_store
from app.services import explorer_journey as J
from app.services import kpi
from app.services.data_import.columns import NO_LETTER
from app.services.evidence_files import EvidenceFileError, Opened
from app.services.visibility import explorer_work_item_ids

LetterKey = tuple[str, str]  # (authority, letter number)

RESULT_MIXED = "mixed"


def letter_id(authority: str, number: str) -> str:
    return f"{authority.lower()}:{number}"


def _is_letter():
    s = AcceptanceSubmission
    return (s.review_status == REVIEW_VALIDATED) & (s.letter_number != NO_LETTER)


def _rounds(db: Session, village_ids: list[int]) -> list[AcceptanceSubmission]:
    """The confirmed rounds, oldest first (claims and files come with them)."""
    if not village_ids:
        return []
    s = AcceptanceSubmission
    return list(db.execute(
        select(s).where(s.village_id.in_(village_ids), _is_letter())
        .order_by(s.submitted_at, s.round_no, s.id)
    ).scalars())


def result_of(submission: AcceptanceSubmission) -> str:
    """What the letter says of the village: rejected when any technology is."""
    rejected = any(t.claimed_status == CLAIM_REJECTED for t in submission.technologies)
    return J.SIDE_REJECTED if rejected else J.SIDE_APPROVED


def _other_villages(db: Session, keys: Iterable[LetterKey], village_ids: list[int]) -> dict[LetterKey, int]:
    """How many villages of other sites each letter covers. A number only."""
    keys = list(keys)
    if not keys:
        return {}
    s = AcceptanceSubmission
    rows = db.execute(
        select(s.authority, s.letter_number, func.count(s.village_id.distinct()))
        .where(tuple_(s.authority, s.letter_number).in_(keys), _is_letter(),
               s.village_id.notin_(village_ids))
        .group_by(s.authority, s.letter_number)
    )
    return {(authority, number): n for authority, number, n in rows}


def _files(rounds: Sequence[AcceptanceSubmission]) -> list[dict]:
    """The letter's files, equal files once, the scan before its attachments."""
    distinct: dict[str, AcceptanceEvidence] = {}
    for submission in rounds:
        for record in sorted(submission.evidence, key=lambda e: e.id):
            distinct.setdefault(record.sha256, record)
    out = [
        {
            "id": record.id,
            "name": record.original_filename,
            "kind": evidence_store.kind_for(record.stored_path),
            "extension": evidence_store.extension_of(record.stored_path),
            "attachment": evidence_store.letter_file_kind(record.stored_path) == "attachment",
            "size_bytes": record.size_bytes,
        }
        for record in distinct.values()
    ]
    return sorted(out, key=lambda f: f["attachment"])


def _letter(key: LetterKey, rounds: Sequence[AcceptanceSubmission], others: int) -> dict:
    authority, number = key
    results = {s.village_id: result_of(s) for s in rounds}  # the latest round wins
    words = set(results.values())
    dates = [s.letter_date for s in rounds if s.letter_date is not None]
    return {
        "id": letter_id(authority, number),
        "authority": authority,
        "number": number,
        "date": min(dates) if dates else None,
        "result": words.pop() if len(words) == 1 else RESULT_MIXED,
        "villages": [{"id": vid, "result": result} for vid, result in results.items()],
        "other_villages": others,
        "files": _files(rounds),
    }


def _point_sides(villages: list[dict], rounds: list[AcceptanceSubmission]) -> None:
    """Each decided side points at the letter of its latest confirmed round."""
    latest = {(s.village_id, s.authority): s.letter_number for s in rounds}
    for village in villages:
        for authority in ("ICT", "CRA"):
            side = village[authority.lower()]
            number = latest.get((village["id"], authority))
            decided = side["status"] != J.SIDE_PENDING
            side["letter_id"] = letter_id(authority, number) if number and decided else None


def attach_letters(db: Session, villages: list[dict]) -> list[dict]:
    """The site's letters, earliest first; ``villages`` (the record page's)
    get a ``letter_id`` on each side. Two queries, plus the claims and files."""
    ids = [v["id"] for v in villages]
    rounds = _rounds(db, ids)
    _point_sides(villages, rounds)
    grouped: dict[LetterKey, list[AcceptanceSubmission]] = defaultdict(list)
    for submission in rounds:
        grouped[(submission.authority, submission.letter_number)].append(submission)
    others = _other_villages(db, grouped, ids)
    letters = [_letter(key, group, others.get(key, 0)) for key, group in grouped.items()]
    # A letter with no date goes last: its place in time is not known.
    return sorted(letters, key=lambda x: (x["date"] is None, x["date"] or 0, x["id"]))


def opened_file(db: Session, user: User, work_item_id: int, evidence_id: int) -> Opened:
    """One file of a letter shown for this site. A site out of scope, a file of
    another site and a filing not confirmed yet are all the same 404."""
    row = db.execute(
        select(AcceptanceEvidence, AcceptanceSubmission)
        .join(AcceptanceSubmission, AcceptanceEvidence.submission_id == AcceptanceSubmission.id)
        .join(Village, AcceptanceSubmission.village_id == Village.id)
        .where(
            AcceptanceEvidence.id == evidence_id,
            Village.work_item_id == work_item_id,
            Village.deleted_at.is_(None),
            Village.target_classification.in_(kpi.target_values(db) or [""]),
            Village.work_item_id.in_(explorer_work_item_ids(user, db)),
            _is_letter(),
        )
    ).first()
    if row is None:
        raise EvidenceFileError(404, "not_found", "File not found")
    return Opened(*row)
