"""The villages of a letter, pasted as site ID and village ID (UEP-82 §4).

A village code is not unique in the country, so a line names the site too:
"T1234-0567", "T1234 0567", or two Excel columns. The split is at the last
dash, space or tab, because a site ID may hold dashes. Every line that cannot
be filled comes back with its reason; a village the user may not see is "not
found", the same answer as for no village at all.
"""
from __future__ import annotations

import re
from collections import defaultdict
from dataclasses import dataclass

from sqlalchemy.orm import Session

from app.core.digits import to_latin
from app.models.acceptance_case import STATE_APPROVED
from app.models.reference import User

from . import counts, filing_view, scope
from .scope import CaseRow

MAX_PAIRS = 500
_DASHES = "\\-\u2010\u2011\u2012\u2013\u2014"
_PAIR = re.compile(rf"^(.*[^\s{_DASHES}])[\s{_DASHES}]+([^\s{_DASHES}]+)$")

NOT_FOUND = "not found"
NEEDS_PAIR = "needs site ID-village ID"
IN_VALIDATION = "already in validation"


@dataclass(frozen=True)
class Refused:
    line: str
    reason: str


def split_pair(line: str) -> tuple[str, str] | None:
    """(site ID, village ID) in Latin digits, or None for anything else."""
    match = _PAIR.match(to_latin(line).strip())
    return (match.group(1).strip(), match.group(2)) if match else None


def _key(text: str | None) -> str:
    return to_latin(text or "").strip().casefold()


class _Villages:
    """The user's cases by site and village ID, and each on its own."""

    def __init__(self, rows: list[CaseRow]):
        self.pairs: dict[tuple[str, str], list[CaseRow]] = defaultdict(list)
        self.sites_of: dict[str, set[str]] = defaultdict(set)
        self.sites: set[str] = set()
        for row in rows:
            site, village = _key(row.site_code), _key(row.village_code)
            self.pairs[(site, village)].append(row)
            self.sites_of[village].add(site)
            self.sites.add(site)

    def find(self, site: str, village: str) -> list[CaseRow]:
        return self.pairs.get((_key(site), _key(village)), [])

    def why_missing(self, site: str, village: str) -> str:
        """Both are known, but not together: the site is probably a typo."""
        known = _key(village) in self.sites_of and _key(site) in self.sites
        return f"village is not in {site}" if known else NOT_FOUND


def _refusal(user: User, row: CaseRow) -> str | None:
    """Why no letter can be filled for a village the user found, or None."""
    if row.state == STATE_APPROVED:
        return f"already {row.authority} approved"
    if row.being_checked:
        return IN_VALIDATION
    if scope.viewer_kind(user) == scope.KIND_CONTRACTOR and not scope.contractor_acts_on(row):
        return f"with {row.basket_owner}"
    return None


def _visible(db: Session, user: User, clock, authority: str) -> list[CaseRow]:
    kind = scope.require_kind(user)
    wide = scope.KIND_CONTRACTOR_READ if kind == scope.KIND_CONTRACTOR else kind
    return scope.load_cases(db, user, clock, authority=authority, open_only=False, kind=wide)


def resolve(db: Session, user: User, authority: str, lines: list[str]) -> dict:
    """The lines as fillable villages (once each) and refused lines."""
    clock = counts.clock(db)
    villages = _Villages(_visible(db, user, clock, authority))
    found: dict[int, CaseRow] = {}
    refused: list[Refused] = []
    for raw in lines:
        line = " ".join(raw.split())
        if not line:
            continue
        pair = split_pair(raw)
        if pair is None:
            refused.append(Refused(line, NEEDS_PAIR))
            continue
        rows = villages.find(*pair)
        reasons = [_refusal(user, r) for r in rows]
        fillable = [r for r, why in zip(rows, reasons, strict=True) if why is None]
        found.update({r.village_id: r for r in fillable})
        if not fillable:
            refused.append(Refused(line, reasons[0] if rows else villages.why_missing(*pair)))
    keyed = [(r, filing_view.bucket_of(r, read_only=False)) for r in found.values()]
    out = {row["village_id"]: row for row in filing_view.build_rows(db, authority, keyed, set(), clock)}
    return {
        "authority": authority,
        # In the order of the paste, as the person reads the letter.
        "villages": [out[i] for i in found],
        "refused": [{"line": r.line, "reason": r.reason} for r in dict.fromkeys(refused)],
    }
