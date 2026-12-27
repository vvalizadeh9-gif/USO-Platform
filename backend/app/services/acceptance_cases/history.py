"""A case's timeline (§3.1 right column), written by nobody by hand.

Oldest first: the drive test's approval (or "Imported from CPM" for a legacy
case), the village's sends to ICT HQ read live from Submissions, then every
case event, then "Now" for an open case. Each status step carries the days
since the previous status step; a comment never resets that count.

UEP-41: a contractor's filing (``filed``) and a round returned in validation
(``returned``, with the reviewer's role and reason) are status steps of their
own, read from the comment that carried them and the round it names.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.jalali import format_shamsi
from app.models.acceptance_case import (
    EVENT_APPROVED,
    EVENT_BASKET_CHANGED,
    EVENT_COMMENT,
    EVENT_CORRECTED,
    EVENT_CREATED,
    EVENT_FIXED,
    EVENT_RECOVERED,
    EVENT_RECOVERY_RETURNED,
    EVENT_REJECTED,
    AcceptanceCaseEvent,
    AcceptanceRejectionCategory,
)
from app.models.acceptance_workflow import AcceptanceSubmission
from app.models.reference import Role, User
from app.models.submission import SubmissionBatch, SubmissionItem
from app.services.submissions.follow_up import is_sent

from . import rules
from .owners import owner_name
from .scope import CaseRow


@dataclass
class Step:
    kind: str
    title: str
    day: date
    status: bool = True
    sub: str | None = None
    note: str | None = None
    actor: str | None = None
    letter: dict | None = None
    meta: dict = field(default_factory=dict)

    def out(self, delta: int | None) -> dict:
        return {
            "kind": self.kind, "title": self.title, "date": self.day.isoformat(),
            "status_step": self.status, "sub": self.sub, "note": self.note,
            "actor": self.actor, "letter": self.letter, "delta_days": delta, **self.meta,
        }


def _names(db: Session, ids) -> dict[int, str]:
    ids = {i for i in ids if i}
    if not ids:
        return {}
    return dict(db.execute(select(User.id, User.full_name).where(User.id.in_(ids))).all())


def _roles(db: Session, ids) -> dict[int, str]:
    ids = {i for i in ids if i}
    if not ids:
        return {}
    return dict(db.execute(select(User.id, Role.name).join(Role, User.role_id == Role.id)
                           .where(User.id.in_(ids))).all())


def _labels(db: Session) -> dict[int, str]:
    return dict(db.execute(select(AcceptanceRejectionCategory.id, AcceptanceRejectionCategory.label)).all())


def events_of(db: Session, case_id: int) -> list[AcceptanceCaseEvent]:
    return list(db.execute(
        select(AcceptanceCaseEvent).where(AcceptanceCaseEvent.case_id == case_id)
        .order_by(AcceptanceCaseEvent.created_at, AcceptanceCaseEvent.id)
    ).scalars())


def letter_of(no: str | None, day: date | None, evidence_id: int | None = None) -> dict | None:
    if not (no or day or evidence_id):
        return None
    return {"no": no, "date": day.isoformat() if day else None,
            "date_shamsi": format_shamsi(day), "evidence_id": evidence_id}


def dt_step(row: CaseRow, created: AcceptanceCaseEvent | None, names: dict[int, str]) -> Step:
    meta = (created.meta or {}) if created else {}
    if row.dt_approved_on and not row.legacy:
        by = names.get(meta.get("dt_approved_by"))
        return Step("dt", "DT approved", row.dt_approved_on, sub=f"by {by}" if by else None)
    legacy_on = meta.get("legacy_on")
    day = date.fromisoformat(legacy_on) if legacy_on else row.state_since
    return Step("dt", "Imported from CPM", day, sub="No DT approval date in UEP")


def submitted_steps(db: Session, row: CaseRow) -> list[Step]:
    """Every send of this village to ICT HQ (Submissions, UEP-21)."""
    rows = db.execute(
        select(SubmissionItem.sent_at, SubmissionBatch)
        .select_from(SubmissionItem)
        .outerjoin(SubmissionBatch, SubmissionItem.batch_id == SubmissionBatch.id)
        .where(SubmissionItem.village_id == row.village_id, is_sent())
        .order_by(SubmissionItem.sent_at)
    ).all()
    out = []
    for sent_at, batch in rows:
        kind = "cra" if row.authority == "CRA" and batch is not None and batch.cra_letter_no else "mtn"
        no = getattr(batch, f"{kind}_letter_no", None) if batch else None
        when = getattr(batch, f"{kind}_letter_date", None) if batch else None
        label = f"Batch #{batch.number}" if batch else "Sent outside UEP"
        out.append(Step("submitted", f"Submitted to {row.authority}", sent_at, sub=label,
                        letter=letter_of(no, when or sent_at)))
    return out


def _round_ids(events: list[AcceptanceCaseEvent]) -> set[int]:
    """The filing rounds that comments carry: filed (``filing``) or returned."""
    out = set()
    for e in events:
        meta = e.meta or {}
        sid = (meta.get("filing") or {}).get("submission_id") or meta.get("returned_submission")
        if sid:
            out.add(sid)
    return out


def _rounds(db: Session, ids: set[int]) -> dict[int, AcceptanceSubmission]:
    if not ids:
        return {}
    return {s.id: s for s in db.execute(
        select(AcceptanceSubmission).where(AcceptanceSubmission.id.in_(ids))).scalars()}


def _techs_text(sub: AcceptanceSubmission | None, choice: str | None) -> str:
    if sub is None or not sub.technologies:
        return choice or ""
    return ", ".join(f"{t.technology} {t.claimed_status.lower()}"
                     for t in sorted(sub.technologies, key=lambda t: t.technology))


def _filed_step(e: AcceptanceCaseEvent, day: date, actor: str | None, letter: dict | None,
                rounds: dict[int, AcceptanceSubmission]) -> Step:
    """UEP-41: a contractor's filing is a step of its own (yellow), not a comment."""
    filing = (e.meta or {})["filing"]
    sub = rounds.get(filing.get("submission_id"))
    verb = "Re-filed" if sub is not None and sub.round_no > 1 else "Filed"
    sub_line = " · ".join(p for p in (actor, f"letter {letter['no']}" if letter and letter.get("no") else None) if p)
    return Step("filed", f"{verb} · {_techs_text(sub, filing.get('choice'))}".rstrip(" ·"), day,
                actor=actor, letter=letter, note=e.comment, sub=sub_line or None)


def _returned_step(e: AcceptanceCaseEvent, day: date, actor: str | None, role: str | None,
                   rounds: dict[int, AcceptanceSubmission]) -> Step:
    """UEP-41: a round returned in validation: who (and their role) and why."""
    sub = rounds.get((e.meta or {}).get("returned_submission"))
    reason = sub.review_comment if sub is not None and sub.review_comment else (e.comment or "").removeprefix("Returned: ")
    who = f"{actor} ({role})" if actor and role else actor or "the reviewer"
    return Step("returned", f"Returned by {who}", day, actor=actor, sub=reason or None,
                meta={"role": role, "reason": reason or None})


def _event_step(e: AcceptanceCaseEvent, row: CaseRow, names: dict, labels: dict,
                roles: dict | None = None, rounds: dict | None = None) -> Step | None:
    day = rules.local_date(e.created_at)
    actor = names.get(e.actor_user_id)
    letter = letter_of(e.letter_no, e.letter_date, e.evidence_id)
    meta = e.meta or {}
    category = labels.get(e.category_id)
    if e.kind == EVENT_APPROVED:
        return Step(e.kind, "Approved", day, actor=actor, letter=letter, note=e.comment)
    if e.kind == EVENT_REJECTED:
        basket = meta.get("basket_owner")
        sub = f"Owner: {basket}" if basket else None
        return Step(e.kind, f"Rejected · {category or rules.NEEDS_REASON}", day, actor=actor,
                    letter=letter, note=e.comment, sub=sub)
    if e.kind == EVENT_FIXED:
        to = meta.get("contractor") or row.contractor_name or "contractor"
        title = "Recovery approved" if meta.get("approved") else "Recovered"
        return Step(e.kind, f"{title} · back to {to}", day, actor=actor, note=e.comment,
                    sub=f"by {actor}" if actor else None)
    if e.kind == EVENT_RECOVERED:
        who = owner_name(meta.get("owner_role"), row.contractor_name) or actor
        return Step(e.kind, f"Recovered by {who}", day, status=False, actor=actor, note=e.comment,
                    sub=f"by {actor}, waits for approval" if actor else "Waits for approval")
    if e.kind == EVENT_RECOVERY_RETURNED:
        return Step(e.kind, "Recovery sent back", day, status=False, actor=actor, note=e.comment,
                    sub=f"by {actor}" if actor else None)
    if e.kind == EVENT_BASKET_CHANGED:
        # A new reason with the same owner does not restart the days.
        moved = meta.get("owner_changed", True)
        title = f"Owner changed · {meta.get('basket_owner') or category or ''}" if moved else f"Reason changed · {category or ''}"
        return Step(e.kind, title.rstrip(" ·"), day, status=moved, actor=actor, note=e.comment,
                    sub=" · ".join(p for p in (category if moved else None, f"by {actor}" if actor else None) if p) or None)
    if e.kind == EVENT_COMMENT and meta.get("filing"):
        return _filed_step(e, day, actor, letter, rounds or {})
    if e.kind == EVENT_COMMENT and meta.get("returned_submission"):
        return _returned_step(e, day, actor, (roles or {}).get(e.actor_user_id), rounds or {})
    if e.kind == EVENT_CORRECTED:
        return Step(e.kind, f"Corrected by {actor or 'MTN'}", day, status=meta["was"] != meta["result"],
                    actor=actor, note=e.comment, meta={"changes": meta["changes"]})
    if e.kind == EVENT_COMMENT and e.comment is None:
        return Step(e.kind, "Letter recorded", day, status=False, actor=actor, letter=letter)
    if e.kind == EVENT_COMMENT:
        title = f"Comment · {actor}" if actor else "Comment"
        return Step(e.kind, title, day, status=False, actor=actor, note=e.comment)
    return None


def with_deltas(steps: list[Step]) -> list[dict]:
    out, prev = [], None
    for s in steps:
        delta = None
        if s.status and prev is not None:
            delta = (s.day - prev).days
        if s.status:
            prev = s.day
        out.append(s.out(delta))
    return out


def build(db: Session, row: CaseRow, today: date) -> dict:
    events = events_of(db, row.case_id)
    created = next((e for e in events if e.kind == EVENT_CREATED), None)
    names = _names(db, [e.actor_user_id for e in events]
                   + [((created.meta or {}).get("dt_approved_by") if created else None)])
    labels = _labels(db)
    roles = _roles(db, [e.actor_user_id for e in events if (e.meta or {}).get("returned_submission")])
    rounds = _rounds(db, _round_ids(events))
    first = dt_step(row, created, names)
    steps = [first, *submitted_steps(db, row)]
    steps += [s for s in (_event_step(e, row, names, labels, roles, rounds) for e in events) if s]
    steps.sort(key=lambda s: s.day)
    steps.remove(first)
    steps.insert(0, first)
    timeline = with_deltas(steps)
    if rules.is_open(row.state):
        timeline.append({
            "kind": "now", "title": f"Now · in {row.basket_owner} basket", "date": today.isoformat(),
            "status_step": True, "delta_days": row.days_in_basket, "over_sla": row.over_sla,
            "state": row.state, "sub": None, "note": None, "actor": None, "letter": None,
        })
    return {
        "authority": row.authority,
        "dt_date": first.day.isoformat(),
        "dt_legacy": first.title != "DT approved",
        "days_since_dt": max((today - first.day).days, 0),
        "steps": timeline,
    }


def case_summaries(db: Session, user: User, village_ids: list[int]) -> dict[tuple[int, str], dict]:
    """Explorer's Acceptance step (§5.8): each village side's case state,
    basket and days. The site page already decided the caller may see it."""
    from . import counts, scope

    c = counts.clock(db)
    rows = scope.load_cases(db, user, c, open_only=False, village_ids=village_ids, kind=scope.KIND_ANY)
    return {
        (r.village_id, r.authority): {
            "state": r.state, "basket": r.basket_owner, "category": r.category_label,
            "days_in_basket": r.days_in_basket if rules.is_open(r.state) else None,
            "over_sla": r.over_sla, "stale": r.stale,
        }
        for r in rows
    }


def latest_comment(db: Session, case_ids: list[int]) -> dict[int, dict]:
    """Each case's latest comment text, author and moment (any event kind)."""
    if not case_ids:
        return {}
    rows = db.execute(
        select(AcceptanceCaseEvent.case_id, AcceptanceCaseEvent.comment,
               AcceptanceCaseEvent.actor_user_id, AcceptanceCaseEvent.created_at)
        .where(AcceptanceCaseEvent.case_id.in_(case_ids), AcceptanceCaseEvent.comment.isnot(None),
               AcceptanceCaseEvent.actor_user_id.isnot(None))
        .order_by(AcceptanceCaseEvent.created_at, AcceptanceCaseEvent.id)
    ).all()
    names = _names(db, [r[2] for r in rows])
    out: dict[int, dict] = {}
    for case_id, text, actor, at in rows:
        out[case_id] = {"text": text, "author": names.get(actor), "at": _iso(at)}
    return out


def latest_rejection(db: Session, case_ids: list[int]) -> dict[int, dict]:
    """Each rejected case's latest rejection, as corrected since: when, and
    the words with it."""
    if not case_ids:
        return {}
    out: dict[int, dict] = {}
    for event in db.scalars(
        select(AcceptanceCaseEvent)
        .where(AcceptanceCaseEvent.case_id.in_(case_ids),
               AcceptanceCaseEvent.kind.in_((EVENT_REJECTED, EVENT_CORRECTED)))
        .order_by(AcceptanceCaseEvent.id)
    ):
        corrected = event.meta if event.kind == EVENT_CORRECTED else None
        if corrected and corrected["result"] != "rejected":
            continue
        out[event.case_id] = {"comment": corrected["comment"] if corrected else event.comment,
                              "at": _iso(event.created_at)}
    return out


def _iso(at: datetime | None) -> str | None:
    return at.isoformat() if at else None
