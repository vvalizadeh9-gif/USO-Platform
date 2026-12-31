"""Filing's village view (UEP-32 §2.2-2.3): one authority's villages with
their status bucket, per-technology state and last comment.

The rows are the same open cases as the inbox (one case = one village for
one authority). A contractor also sees their villages in the other baskets,
read-only (``scope.KIND_CONTRACTOR_READ``), so the status card can count
``Rejected · teams``; the inbox ``counts`` stay the narrow scope's.

Buckets, per village, for this authority:

* ``not_filled``    waiting, and stale (no comment within ``fresh_days``) or
  recovered or returned with nothing filed or said since; not in validation
* ``rejected``      rejected (for a contractor: in their own basket)
* ``rejected_teams`` contractor only: rejected in another basket (comment only)
* ``waiting``       waiting, not stale, not in validation
* ``in_validation`` a contractor filing or a recovery waits for validation
"""
from __future__ import annotations

from collections import defaultdict
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.acceptance import Acceptance
from app.models.acceptance_case import STATE_REJECTED
from app.models.reference import User
from app.services.submissions.journey import last_letters
from app.services.tech_parser import parse_technologies

from . import history, recovery, rules
from .scope import CaseRow, returned_submissions

NOT_FILLED = "not_filled"
REJECTED = "rejected"
REJECTED_TEAMS = "rejected_teams"
WAITING = "waiting"
IN_VALIDATION = "in_validation"
BUCKETS = (NOT_FILLED, REJECTED, WAITING, REJECTED_TEAMS, IN_VALIDATION)
_RANK = {key: i for i, key in enumerate(BUCKETS)}

TECH_APPROVED = "approved"
TECH_REJECTED = "rejected"
TECH_WAITING = "waiting"
TECH_IN_VALIDATION = "in_validation"
_TECH_STATE = {"Approved": TECH_APPROVED, "Rejected": TECH_REJECTED}


def bucket_of(row: CaseRow, read_only: bool) -> str:
    if row.being_checked:
        return IN_VALIDATION
    if row.state == STATE_REJECTED:
        return REJECTED_TEAMS if read_only else REJECTED
    return NOT_FILLED if row.stale or row.reopened else WAITING


def tech_states(row: CaseRow, statuses: dict[str, str]) -> list[dict]:
    """One entry per requested technology: decided, waiting or in validation."""
    out = []
    for tech in parse_technologies(row.tech):
        state = _TECH_STATE.get(statuses.get(tech, ""))
        if state is None:
            state = TECH_IN_VALIDATION if row.in_validation else TECH_WAITING
        out.append({"tech": tech, "state": state})
    return out


def _statuses(db: Session, authority: str, village_ids: list[int]) -> dict[int, dict[str, str]]:
    column = Acceptance.ict_status if authority == "ICT" else Acceptance.cra_status
    out: dict[int, dict[str, str]] = defaultdict(dict)
    if not village_ids:
        return out
    for vid, tech, status in db.execute(
        select(Acceptance.village_id, Acceptance.technology, column)
        .where(Acceptance.village_id.in_(village_ids))
    ).all():
        out[vid][tech] = status
    return out


def returned_info(db: Session, authority: str, village_ids: list[int]) -> dict[int, dict]:
    """UEP-36: for a village whose latest round was returned by the PM or the
    coordinator, who returned it, why, and what the contractor had filed, so
    the filling panel can say so and start from the old values."""
    returned = {v: s for (v, _a), s in returned_submissions(db, village_ids, authority).items()}
    if not returned:
        return {}
    from .validation_link import proposals

    filed = proposals(db, [(s.id, v) for v, s in returned.items()])
    users = {u.id: u for u in db.execute(
        select(User).where(User.id.in_({s.reviewed_by for s in returned.values() if s.reviewed_by}))
    ).scalars()}
    out = {}
    for vid, sub in returned.items():
        who = users.get(sub.reviewed_by)
        out[vid] = {
            "by": who.full_name if who else None,
            "role": who.role.name if who else None,
            "at": sub.reviewed_at.isoformat() if sub.reviewed_at else None,
            "reason": sub.review_comment,
            "round": sub.round_no,
            "techs": {t.technology: t.claimed_status.lower() for t in sub.technologies},
            "category": filed[sub.id].category.code if sub.id in filed else None,
            "owner_role": filed[sub.id].owner_role if sub.id in filed else None,
            "letter_no": sub.letter_number,
            "letter_date": sub.letter_date.isoformat() if sub.letter_date else None,
            "comment": next((t.comment for t in sub.technologies if t.comment), None),
        }
    return out



def _last_comment(latest: dict | None, clock: rules.Clock) -> dict | None:
    if not latest:
        return None
    at = datetime.fromisoformat(latest["at"]) if latest.get("at") else None
    return {"text": latest["text"], "by": latest["author"], "age_days": rules.days_since(at, clock.today)}


def ordered(rows: list[tuple[CaseRow, str]]) -> list[tuple[CaseRow, str]]:
    """Not filled, then rejected, then the rest; each longest waiting first."""
    return sorted(rows, key=lambda x: (_RANK[x[1]], -x[0].days_in_basket, x[0].village_name or "", x[0].case_id))


def bucket_counts(rows: list[tuple[CaseRow, str]]) -> dict[str, int]:
    counts = dict.fromkeys(BUCKETS, 0)
    for _row, key in rows:
        counts[key] += 1
    return counts


def contractor_options(rows: list[CaseRow]) -> list[dict]:
    seen = {(r.contractor_id, r.contractor_name) for r in rows if r.contractor_id}
    return [{"id": i, "name": n} for i, n in sorted(seen, key=lambda c: str(c[1]))]


def row_out(row: CaseRow, key: str, read_only: bool, statuses: dict[str, str],
            latest: dict | None, clock: rules.Clock, returned: dict | None = None,
            recovery: dict | None = None, rejection: dict | None = None,
            ssv_letters: dict | None = None) -> dict:
    return {
        "case_id": row.case_id,
        "village_id": row.village_id,
        "village_code": row.village_code,
        "village_name": row.village_name,
        "site_code": row.site_code,
        "work_item_id": row.work_item_id,
        "province": row.province,
        "contractor": row.contractor_name,
        "contractor_id": row.contractor_id,
        "state": row.state,
        "category": row.category_label,
        "category_code": row.category_code,
        "owner_role": row.basket_role,
        "basket_owner": row.basket_owner,
        "status_bucket": key,
        "days_in_basket": row.days_in_basket,
        "over_sla": row.over_sla,
        "stale": row.stale,
        "in_validation": row.being_checked,
        "read_only": False,
        "with_others": read_only,
        "techs": tech_states(row, statuses),
        "last_comment": _last_comment(latest, clock),
        "returned": returned if not row.in_validation else None,
        "recovered": row.recovered,
        # UEP-82: the recovery that waits, or the one that was sent back.
        "recovery": recovery,
        "rejected": rejection,
        # UEP-120: who has the SSV letter; None when the village never left MTN.
        "ssv_letters": ssv_letters,
    }


def build_rows(db: Session, authority: str, keyed: list[tuple[CaseRow, str]],
               read_only_ids: set[int], clock: rules.Clock) -> list[dict]:
    rows = [r for r, _k in keyed]
    statuses = _statuses(db, authority, [r.village_id for r in rows])
    latest = history.latest_comment(db, [r.case_id for r in rows])
    returned = returned_info(db, authority, [r.village_id for r in rows])
    recoveries = recovery.of_cases(db, rows)
    rejections = history.latest_rejection(db, [r.case_id for r in rows if r.state == STATE_REJECTED])
    letters = last_letters(db, [r.village_id for r in rows])
    return [
        row_out(r, key, r.case_id in read_only_ids, statuses.get(r.village_id, {}),
                latest.get(r.case_id), clock, returned.get(r.village_id), recoveries.get(r.case_id),
                rejections.get(r.case_id), letters.get(r.village_id))
        for r, key in ordered(keyed)
    ]
