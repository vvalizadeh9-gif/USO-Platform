"""ICT / CRA filing's History tab (UEP-41): every filing round, read-only.

A row is one ``AcceptanceSubmission``: one village, one authority, one round.
Every letter takes ``acceptance_letters.file_letter``, a PM's or a
coordinator's included (``flow.record_decided`` writes their round already
validated), so the rounds are the whole record and nothing else is merged in.
Withdrawn duplicates are left out.

Status is the round's progress, never its result: ``waiting`` (Pending),
``confirmed`` (Validated) and ``returned`` (Returned). The result is per
technology, on the row.

Who sees what is the filing inbox's scope (``scope.case_select``): staff their
row scope, a contractor the villages whose cases are theirs (any basket, as
Filing's village view), and a basket team nothing -- they do not use Filing.
"""
from __future__ import annotations

from dataclasses import dataclass, replace
from datetime import date, datetime

from sqlalchemy import Select, func, or_, select
from sqlalchemy.orm import Session

from app.core import jalali
from app.models.acceptance_case import (
    EVENT_REJECTED,
    AcceptanceCase,
    AcceptanceCaseEvent,
    AcceptanceRejectionCategory,
)
from app.models.acceptance_workflow import (
    CLAIM_APPROVED,
    REVIEW_PENDING,
    REVIEW_RETURNED,
    REVIEW_VALIDATED,
    REVIEW_WITHDRAWN,
    SOURCE_COORDINATOR,
    AcceptanceEvidence,
    AcceptanceSubmission,
)
from app.models.reference import Province, User
from app.models.workitem import Site, Village, WorkItem
from app.services.acceptance_validation import evidence_file

from . import history, rules, scope
from .owners import owner_name
from .validation_link import proposals

PAGE = 50
STATUS_OF = {REVIEW_PENDING: "waiting", REVIEW_VALIDATED: "confirmed", REVIEW_RETURNED: "returned"}
FILTERS = {"all": None, "waiting": REVIEW_PENDING, "confirmed": REVIEW_VALIDATED,
           "returned": REVIEW_RETURNED}

#: Timeline dot per step, the board's colours by meaning.
DOT_FILED, DOT_RETURNED, DOT_APPROVED, DOT_REJECTED = "filed", "returned", "approved", "rejected"


class FilingsError(ValueError):
    """A bad filter (400)."""


@dataclass(frozen=True)
class Query:
    authority: str
    month: tuple[int, int]
    status: str = "all"
    q: str | None = None
    cursor: str | None = None


# --------------------------------------------------------------------------
# Scope and filters
# --------------------------------------------------------------------------
def _readable_villages(db: Session, user: User) -> Select:
    """The villages whose filings this user may read: the inbox's scope."""
    kind = scope.require_kind(user)
    if kind == scope.KIND_TEAM:
        raise scope.ScopeError("Basket teams do not use Filing")
    if kind == scope.KIND_CONTRACTOR:
        kind = scope.KIND_CONTRACTOR_READ
    return scope.case_select(db, user, AcceptanceCase.village_id, kind=kind)


def parse_month(raw: str | None, today: date) -> tuple[int, int]:
    """``YYYY-MM`` (Gregorian), the current month by default."""
    if not raw:
        return today.year, today.month
    try:
        year, month = (int(p) for p in raw.split("-"))
        date(year, month, 1)
    except ValueError:
        raise FilingsError("month must be YYYY-MM") from None
    return year, month


def _month_bounds(month: tuple[int, int]) -> tuple[datetime, datetime]:
    """The month's first and next month's first instant, Tehran time."""
    year, m = month
    start = datetime(year, m, 1, tzinfo=jalali.TEHRAN)
    end = datetime(year + (m == 12), m % 12 + 1, 1, tzinfo=jalali.TEHRAN)
    return start, end


def _search(stmt: Select, q: str | None) -> Select:
    needle = (q or "").strip()
    if not needle:
        return stmt
    like = f"%{needle.lower()}%"
    return stmt.where(or_(
        func.lower(Village.village_name).like(like), func.lower(Village.village_code).like(like),
        func.lower(Site.site_code).like(like), func.lower(AcceptanceSubmission.letter_number).like(like),
    ))


def _base(db: Session, user: User, qy: Query) -> Select:
    if qy.status not in FILTERS:
        raise FilingsError("status must be all, waiting, confirmed or returned")
    start, end = _month_bounds(qy.month)
    stmt = (
        select(AcceptanceSubmission, Village, Site.site_code, Province.name)
        .join(Village, AcceptanceSubmission.village_id == Village.id)
        .join(WorkItem, Village.work_item_id == WorkItem.id)
        .join(Site, WorkItem.site_id == Site.id)
        .outerjoin(Province, Site.province_id == Province.id)
        .where(
            AcceptanceSubmission.authority == qy.authority,
            AcceptanceSubmission.review_status != REVIEW_WITHDRAWN,
            AcceptanceSubmission.submitted_at >= start,
            AcceptanceSubmission.submitted_at < end,
            AcceptanceSubmission.village_id.in_(_readable_villages(db, user)),
        )
    )
    wanted = FILTERS[qy.status]
    if wanted:
        stmt = stmt.where(AcceptanceSubmission.review_status == wanted)
    return _search(stmt, qy.q)


# --------------------------------------------------------------------------
# Cursor: newest first, (submitted_at, id) descending
# --------------------------------------------------------------------------
def _cursor_of(sub: AcceptanceSubmission) -> str:
    return f"{sub.submitted_at.isoformat()}|{sub.id}"


def _after(stmt: Select, cursor: str | None) -> Select:
    if not cursor:
        return stmt
    try:
        at_raw, id_raw = cursor.rsplit("|", 1)
        at, sid = datetime.fromisoformat(at_raw), int(id_raw)
    except ValueError:
        raise FilingsError("bad cursor") from None
    return stmt.where(or_(
        AcceptanceSubmission.submitted_at < at,
        (AcceptanceSubmission.submitted_at == at) & (AcceptanceSubmission.id < sid),
    ))


# --------------------------------------------------------------------------
# Rows
# --------------------------------------------------------------------------
def techs_of(sub: AcceptanceSubmission) -> list[dict]:
    return [{"tech": t.technology, "result": "approved" if t.claimed_status == CLAIM_APPROVED else "rejected"}
            for t in sorted(sub.technologies, key=lambda t: t.technology)]


def _iso(at: datetime | None) -> str | None:
    return at.isoformat() if at else None


def row_out(sub: AcceptanceSubmission, village: Village, site: str | None, province: str | None,
            names: dict[int, str]) -> dict:
    return {
        "submission_id": sub.id,
        "village_id": village.id,
        "village_code": village.village_code,
        "village_name": village.village_name,
        "site_code": site,
        "province": province,
        "authority": sub.authority,
        "round": sub.round_no,
        "techs": techs_of(sub),
        "letter_no": sub.letter_number,
        "letter_date": sub.letter_date.isoformat() if sub.letter_date else None,
        "letter_date_shamsi": jalali.format_shamsi(sub.letter_date),
        "filed_by": names.get(sub.submitted_by),
        "filed_at": _iso(sub.submitted_at),
        "by_staff": sub.source == SOURCE_COORDINATOR,
        "status": STATUS_OF.get(sub.review_status, "waiting"),
        "reviewed_by": names.get(sub.reviewed_by),
        "reviewed_at": _iso(sub.reviewed_at),
        "review_comment": sub.review_comment,
    }


def _people(db: Session, subs: list[AcceptanceSubmission]) -> dict[int, str]:
    return history._names(db, [s.submitted_by for s in subs] + [s.reviewed_by for s in subs])


def _status_counts(db: Session, user: User, qy: Query) -> dict[str, int]:
    """The month's filings by status, whatever status is asked for."""
    statuses = _base(db, user, replace(qy, status="all")).with_only_columns(
        AcceptanceSubmission.review_status, func.count(), maintain_column_froms=True,
    ).group_by(AcceptanceSubmission.review_status)
    counts = {key: 0 for key, wanted in FILTERS.items() if wanted}
    for review_status, n in db.execute(statuses):
        counts[STATUS_OF.get(review_status, "waiting")] += n
    return counts


def list_filings(db: Session, user: User, qy: Query) -> dict:
    """One page of rows (newest first), the month's counts and the next cursor."""
    base = _base(db, user, qy)
    counts = _status_counts(db, user, qy)
    total = sum(counts.values()) if qy.status == "all" else counts[qy.status]
    page = db.execute(
        _after(base, qy.cursor)
        .order_by(AcceptanceSubmission.submitted_at.desc(), AcceptanceSubmission.id.desc())
        .limit(PAGE + 1)
    ).all()
    more = len(page) > PAGE
    page = page[:PAGE]
    names = _people(db, [r[0] for r in page])
    return {
        "rows": [row_out(sub, v, site, prov, names) for sub, v, site, prov in page],
        "total": total,
        "counts": counts,
        "next_cursor": _cursor_of(page[-1][0]) if more else None,
    }


# --------------------------------------------------------------------------
# Detail: one round, its files, its comment and its chain
# --------------------------------------------------------------------------
def _counted(sub: AcceptanceSubmission) -> tuple[str, bool]:
    """"counted as ICT approved" (or rejected) and whether it approved."""
    approved = all(t.claimed_status == CLAIM_APPROVED for t in sub.technologies)
    return f"counted as {sub.authority} {'approved' if approved else 'rejected'}", approved


def _techs_text(sub: AcceptanceSubmission) -> str:
    return ", ".join(f"{t['tech']} {t['result']}" for t in techs_of(sub))


def _step(title: str, at: datetime | None, sub: str | None, dot: str) -> dict:
    return {"title": title, "at": _iso(at), "date": _iso_day(at), "sub": sub, "dot": dot}


def _iso_day(at: datetime | None) -> str | None:
    day = rules.local_date(at)
    return day.isoformat() if day else None


def chain_steps(subs: list[AcceptanceSubmission], names: dict[int, str]) -> list[dict]:
    """The village's rounds for one authority as a timeline, oldest first:
    filed (or recorded by staff), then returned or confirmed."""
    steps = []
    for i, s in enumerate(subs):
        who = names.get(s.submitted_by) or "someone"
        letter = f"letter {s.letter_number}"
        reviewer = names.get(s.reviewed_by) or "the reviewer"
        counted, approved = _counted(s)
        if s.source == SOURCE_COORDINATOR and s.review_status == REVIEW_VALIDATED:
            steps.append(_step(f"Recorded by {who}", s.submitted_at, f"{letter} · {counted}",
                               DOT_APPROVED if approved else DOT_REJECTED))
            continue
        verb = "Filed again" if i else "Filed"
        steps.append(_step(f"{verb} by {who}", s.submitted_at, f"{_techs_text(s)} · {letter}", DOT_FILED))
        if s.review_status == REVIEW_RETURNED:
            steps.append(_step(f"Returned by {reviewer}", s.reviewed_at, s.review_comment, DOT_RETURNED))
        elif s.review_status == REVIEW_VALIDATED:
            steps.append(_step(f"Confirmed by {reviewer}", s.reviewed_at, counted,
                               DOT_APPROVED if approved else DOT_REJECTED))
    return steps


def _comment(db: Session, sub: AcceptanceSubmission) -> str | None:
    """What the filer wrote: the case comment that carried this round, else
    the per-technology reasons."""
    events = db.execute(
        select(AcceptanceCaseEvent.comment, AcceptanceCaseEvent.meta)
        .join(AcceptanceCase, AcceptanceCaseEvent.case_id == AcceptanceCase.id)
        .where(AcceptanceCase.village_id == sub.village_id, AcceptanceCase.authority == sub.authority,
               AcceptanceCaseEvent.comment.isnot(None))
        .order_by(AcceptanceCaseEvent.id)
    ).all()
    for text, meta in events:
        meta = meta or {}
        if (meta.get("filing") or {}).get("submission_id") == sub.id or meta.get("submission_id") == sub.id:
            return text
    return next((t.comment for t in sub.technologies if t.comment), None)


def _why(db: Session, sub: AcceptanceSubmission) -> dict | None:
    """A rejection's reason and owner: as decided, else as the contractor filed."""
    decided = db.execute(
        select(AcceptanceCaseEvent, AcceptanceRejectionCategory)
        .join(AcceptanceCase, AcceptanceCaseEvent.case_id == AcceptanceCase.id)
        .join(AcceptanceRejectionCategory, AcceptanceCaseEvent.category_id == AcceptanceRejectionCategory.id)
        .where(AcceptanceCase.village_id == sub.village_id, AcceptanceCase.authority == sub.authority,
               AcceptanceCaseEvent.kind == EVENT_REJECTED)
    ).all()
    for event, category in decided:
        meta = event.meta or {}
        if meta.get("submission_id") == sub.id:
            return {"reason": category.label,
                    "owner": meta.get("basket_owner") or owner_name(meta.get("owner_role"))}
    filed = proposals(db, [(sub.id, sub.village_id)]).get(sub.id)
    return {"reason": filed.category.label, "owner": owner_name(filed.owner_role)} if filed else None


def filing_detail(db: Session, user: User, submission_id: int) -> dict | None:
    """One round the user may read, with files, comment and chain; None if not."""
    found = db.execute(
        select(AcceptanceSubmission, Village, Site.site_code, Province.name)
        .join(Village, AcceptanceSubmission.village_id == Village.id)
        .join(WorkItem, Village.work_item_id == WorkItem.id)
        .join(Site, WorkItem.site_id == Site.id)
        .outerjoin(Province, Site.province_id == Province.id)
        .where(AcceptanceSubmission.id == submission_id,
               AcceptanceSubmission.review_status != REVIEW_WITHDRAWN,
               AcceptanceSubmission.village_id.in_(_readable_villages(db, user)))
    ).first()
    if found is None:
        return None
    sub, village, site, province = found
    chain = list(db.execute(
        select(AcceptanceSubmission)
        .where(AcceptanceSubmission.village_id == sub.village_id,
               AcceptanceSubmission.authority == sub.authority,
               AcceptanceSubmission.review_status != REVIEW_WITHDRAWN)
        .order_by(AcceptanceSubmission.round_no, AcceptanceSubmission.submitted_at, AcceptanceSubmission.id)
    ).scalars())
    names = _people(db, chain)
    files = db.execute(
        select(AcceptanceEvidence).where(AcceptanceEvidence.submission_id == sub.id)
        .order_by(AcceptanceEvidence.id)
    ).scalars().all()
    return {
        **row_out(sub, village, site, province, names),
        "comment": _comment(db, sub),
        "why": _why(db, sub),
        "evidence": [evidence_file(f) for f in files],
        "chain": chain_steps(chain, names),
    }
