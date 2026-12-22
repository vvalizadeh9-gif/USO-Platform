"""Recovery of a rejected village (UEP-82 §2).

The owner writes what was fixed. The case stays rejected, with the same owner
and the same days, and waits in ICT/CRA validation until a PM or coordinator

* **approves**: back to waiting with the site contractor, for a new letter; or
* **sends it back**: the same owner's work again, with the reason.

A PM's or coordinator's own recovery needs no approval. This module is the
only caller of ``transitions.fix``, so no path skips the approval.
"""
from __future__ import annotations

from dataclasses import dataclass, field

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import audit_actions
from app.models.acceptance_case import (
    EVENT_BASKET_CHANGED,
    EVENT_RECOVERED,
    EVENT_RECOVERY_RETURNED,
    EVENT_REJECTED,
    STATE_REJECTED,
    AcceptanceCase,
    AcceptanceCaseEvent,
)
from app.models.reference import User
from app.services import evidence_store, scan_tokens
from app.services.audit import record_audit

from . import counts, history, rules, scope, transitions
from .errors import UpdateError
from .scope import CaseRow

APPROVE = "approve"
RETURN = "return"
DECISIONS = (APPROVE, RETURN)
#: The page offers "Not recovered yet", "Proof is missing" and this one.
REASON_NEEDS_NOTE = "other"
MODULE = "AcceptanceCase"
WAITING, RETURNED = "waiting", "returned"

_CLOSED = {"code": "being_checked", "message": "A recovery or a letter of this village waits in validation."}


# --------------------------------------------------------------------------
# The owner's side
# --------------------------------------------------------------------------
def redeem_files(db: Session, user: User, scan_ids: tuple[str, ...]) -> list[dict]:
    """The attached files as an event keeps them. They are marked as kept:
    no table but the event itself names them."""
    files = []
    for scan_id in scan_ids:
        try:
            scan = scan_tokens.redeem(scan_id, user_id=user.id)
        except scan_tokens.ScanError as exc:
            raise UpdateError(str(exc), [{"field": "scan", "code": exc.code}]) from None
        files.append({"sha256": scan.sha256, "filename": scan.filename, "stored_path": scan.stored_path})
    evidence_store.retain(db, [f["sha256"] for f in files])
    return files


def start(db: Session, user: User, row: CaseRow, text: str, *, files: list[dict] | None = None,
          request_id: str | None = None) -> bool:
    """Record that ``row``'s owner recovered it. The case must be locked.
    True when it counts at once, False when it waits for approval."""
    case = transitions.case_for(db, row.village_id, row.authority)
    if case.state != STATE_REJECTED or case.recovery_since is not None or row.in_validation:
        raise UpdateError("This village cannot be recovered now",
                          [{"field": "case", "village_id": row.village_id, **_CLOSED}], status=409)
    meta = {"files": files} if files else {}
    if user.role.name in scope.DECIDING_ROLES:
        transitions.fix(db, case, user, text, contractor=row.contractor_name,
                        request_id=request_id, meta=meta)
        return True
    transitions.recover(db, case, user, text, request_id=request_id, meta=meta)
    return False


# --------------------------------------------------------------------------
# The check
# --------------------------------------------------------------------------
@dataclass
class ReviewOutcome:
    decision: str
    case_ids: list[int] = field(default_factory=list)
    replayed: bool = False


def _checked_reason(decision: str, reason: str | None) -> str | None:
    if decision not in DECISIONS:
        raise UpdateError("Choose approve or return", [{"field": "decision", "code": "invalid"}])
    text = (reason or "").strip() or None
    if decision == RETURN and text is None:
        raise UpdateError("Pick a reason.", [{"field": "reason", "code": "missing"}], status=422)
    if decision == RETURN and text.lower() == REASON_NEEDS_NOTE:
        raise UpdateError("Say why in the note.", [{"field": "reason", "code": "note_missing"}], status=422)
    return text


def _waiting_cases(rows: dict[int, CaseRow], cases: list[AcceptanceCase]) -> list[AcceptanceCase]:
    stale = [c for c in cases if c.recovery_since is None]
    if stale:
        raise UpdateError(
            f"{len(stale)} already decided by someone else",
            [{"field": "case_ids", "code": "stale", "village_id": rows[c.id].village_id} for c in stale],
            status=409)
    return cases


def review(db: Session, user: User, case_ids: list[int], decision: str, reason: str | None,
           request_id: str | None = None) -> ReviewOutcome:
    """Approve or send back recoveries, all or nothing. Caller commits."""
    if user.role.name not in scope.DECIDING_ROLES:
        raise UpdateError("Only a PM or coordinator can decide a recovery", status=403)
    outcome = ReviewOutcome(decision, list(dict.fromkeys(case_ids)))
    if transitions.already_applied(db, user, request_id):
        outcome.replayed = True
        return outcome
    text = _checked_reason(decision, reason)
    rows = {r.case_id: r for r in scope.load_cases(db, user, counts.clock(db)) if r.case_id in set(case_ids)}
    missing = [i for i in outcome.case_ids if i not in rows]
    if missing:
        raise UpdateError("Some villages are not in your validation",
                          [{"field": "case_ids", "code": "not_found", "case_id": i} for i in missing], status=404)
    for case in _waiting_cases(rows, transitions.lock(db, outcome.case_ids)):
        if decision == APPROVE:
            transitions.fix(db, case, user, text, contractor=rows[case.id].contractor_name,
                            request_id=request_id, meta={"approved": True})
        else:
            transitions.return_recovery(db, case, user, text, request_id=request_id)
    _audit(db, user, outcome, rows, text, request_id)
    return outcome


def _audit(db: Session, user: User, outcome: ReviewOutcome, rows: dict[int, CaseRow],
           reason: str | None, request_id: str | None) -> None:
    record_audit(
        db, user_id=user.id,
        action=audit_actions.RETURNED if outcome.decision == RETURN else audit_actions.REVIEWED,
        module=MODULE, entity_type="AcceptanceCase", entity_id=None,
        new_value={"recovery": outcome.decision, "case_ids": outcome.case_ids,
                   "village_ids": [rows[i].village_id for i in outcome.case_ids],
                   "request_id": request_id},
        reason=reason,
    )


# --------------------------------------------------------------------------
# What the pages show
# --------------------------------------------------------------------------
def _latest_moves(db: Session, case_ids: list[int]) -> dict[int, AcceptanceCaseEvent]:
    """Each case's last rejection, recovery, return or change of owner."""
    if not case_ids:
        return {}
    kinds = (EVENT_REJECTED, EVENT_RECOVERED, EVENT_RECOVERY_RETURNED, EVENT_BASKET_CHANGED)
    out: dict[int, AcceptanceCaseEvent] = {}
    for event in db.execute(
        select(AcceptanceCaseEvent)
        .where(AcceptanceCaseEvent.case_id.in_(case_ids), AcceptanceCaseEvent.kind.in_(kinds))
        .order_by(AcceptanceCaseEvent.id)
    ).scalars():
        # A new reason with the same owner leaves the sent-back note standing.
        if event.kind == EVENT_BASKET_CHANGED and not (event.meta or {}).get("owner_changed", True):
            continue
        out[event.case_id] = event
    return out


def _files_out(event: AcceptanceCaseEvent) -> list[dict]:
    return [{"index": i, "filename": f["filename"]} for i, f in enumerate((event.meta or {}).get("files") or [])]


def of_cases(db: Session, rows: list[CaseRow]) -> dict[int, dict]:
    """Case id -> the recovery that waits, or the one that was sent back last."""
    rejected = [r.case_id for r in rows if r.state == STATE_REJECTED]
    moves = {i: e for i, e in _latest_moves(db, rejected).items()
             if e.kind in (EVENT_RECOVERED, EVENT_RECOVERY_RETURNED)}
    names = history._names(db, [e.actor_user_id for e in moves.values()])
    return {
        case_id: {
            "status": WAITING if e.kind == EVENT_RECOVERED else RETURNED,
            "event_id": e.id, "by": names.get(e.actor_user_id), "at": e.created_at.isoformat(),
            "comment": e.comment, "files": _files_out(e),
        }
        for case_id, e in moves.items()
    }


def file_of(db: Session, user: User, event_id: int, index: int) -> dict | None:
    """One file of a recovery on a village this user may read, else None."""
    event = db.get(AcceptanceCaseEvent, event_id)
    files = (event.meta or {}).get("files") or [] if event else []
    if not 0 <= index < len(files):
        return None
    case = db.get(AcceptanceCase, event.case_id)
    return files[index] if scope.may_read_village(db, user, case.village_id) else None


def waiting(db: Session, user: User, authority: str, clock: rules.Clock) -> list[CaseRow]:
    """The recoveries this user has to check, longest waiting first."""
    test = counts.HOME_QUEUES[f"{authority.lower()}_recoveries"]
    rows = [r for r in counts.open_cases(db, user, clock, authority) if test(r)]
    return sorted(rows, key=lambda r: (r.recovery_since, r.case_id))
