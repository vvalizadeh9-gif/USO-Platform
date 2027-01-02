"""Problem sites between the teams that fix them (UEP-130).

A fix belongs to one owner at a time. A team that says "not my area" passes it
straight to the team it chooses; "Other" gives it to the PM and the assignment
owner, who send it to a team. A team that resolved it hands it to them too:
once they confirm, the site goes back to the health check assignment; "not
fixed" returns it to the team with the reason. Each hand-over is an ``HcFixMove``, so nobody
has to keep a separate log: a fix with its moves is the journey.

Every owner gets the full days of its team. The days of the whole problem run
on from the first owner, for the PM.
"""
from __future__ import annotations

from collections import Counter, defaultdict
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.deps import PM
from app.models.health_check import HcAssignment, HcFixMove, HcRemediation, HcTask
from app.models.reference import ProblemCategory, Role, User
from app.models.workitem import Site, WorkItem
from app.services.action_queues.sla import as_datetime, category_sla_days
from app.services.health_check import (
    PM_DECIDES_DAYS,
    _now,
    _resolve_categories,
    close_remediation,
    imported_actor,
    with_pm,
)
from app.services.visibility import visible_work_item_ids

#: From this many moves on, the PM is told that a site goes round.
MANY_MOVES = 3
#: The newest finished problems History holds.
MAX_HISTORY = 1000

TO_CONFIRM, WAITING, PASSED, CAME_BACK = "to_confirm", "waiting", "passed", "came_back"


# --------------------------------------------------------------------------
# Moving
# --------------------------------------------------------------------------
def _hand_over(db: Session, fix: HcRemediation, kind: str, category: ProblemCategory, role_id: int | None,
               days: int, comment: str | None, user: User) -> HcFixMove:
    now = _now()
    move = HcFixMove(
        kind=kind, from_category_id=fix.problem_category_id, from_role_id=fix.owner_role_id,
        to_category_id=category.id, to_role_id=role_id, received_at=fix.opened_at, moved_at=now,
        moved_by=user.id, comment=comment,
    )
    fix.moves.append(move)
    fix.problem_category_id, fix.owner_role_id = category.id, role_id
    fix.opened_at, fix.due_at = now, now + timedelta(days=days)
    db.flush()
    db.refresh(fix, ["category", "owner_role"])
    return move


def _pm_role(db: Session) -> int:
    return db.scalar(select(Role.id).where(Role.name == PM))


def to_confirm(fix: HcRemediation) -> bool:
    """A team says it is resolved, and nobody has confirmed it yet."""
    return fix.closed_at is None and bool(fix.moves) and fix.moves[-1].kind == HcFixMove.FIXED


def _went_back(moves: list[HcFixMove], i: int) -> bool:
    """Move ``i`` returned a fix to the team that had called it resolved."""
    return i > 0 and moves[i - 1].kind == HcFixMove.FIXED and moves[i].to_role_id == moves[i - 1].from_role_id


def times_moved(fix: HcRemediation) -> int:
    """From one team to the next: not the steps of a confirmation."""
    return sum(m.kind != HcFixMove.FIXED and not _went_back(fix.moves, i) for i, m in enumerate(fix.moves))


def resolve(db: Session, fix: HcRemediation, note: str | None, user: User) -> HcFixMove | None:
    """A team is done: the PM or the assignment owner confirms it. When they
    answer themselves, it is closed at once (None)."""
    _assert_open(fix)
    if with_pm(fix) or fix.owner_role_id != user.role_id:
        confirmed = fix.moves[-1] if to_confirm(fix) else None
        close_remediation(db, remediation=fix, note=note or (confirmed.comment if confirmed else None), user=user)
        if confirmed is not None:
            # The team keeps the work, and its days: not those of the PM.
            fix.owner_role_id = confirmed.from_role_id
            fix.on_time = as_datetime(confirmed.moved_at) <= as_datetime(confirmed.received_at) + timedelta(
                days=category_sla_days(fix.category))
            fix.sla_days_applied = category_sla_days(fix.category)
            db.flush()
        return None
    return _hand_over(db, fix, HcFixMove.FIXED, fix.category, _pm_role(db), PM_DECIDES_DAYS,
                      (note or "").strip() or None, user)


def _target(db: Session, fix: HcRemediation, name: str) -> ProblemCategory:
    target = _resolve_categories(db, [name])[0]
    if not target.active or target.owner_role_id is None:
        raise ValueError(f"{target.name} has no team. Choose another one.")
    if any(r.id != fix.id and r.is_open and r.problem_category_id == target.id for r in fix.task.remediations):
        raise ValueError(f"{target.name} has this site already. Choose another team.")
    return target


def _assert_open(fix: HcRemediation) -> None:
    if fix.closed_at is not None:
        raise ValueError("This problem is already resolved. Refresh the page.")


def pass_on(db: Session, fix: HcRemediation, to_category: str | None, reason: str, user: User) -> HcFixMove:
    """"Not my area": straight to the chosen team, or to the PM for "Other"."""
    _assert_open(fix)
    reason = (reason or "").strip()
    if not reason:
        raise ValueError("Say why this is not your area.")
    if to_category is None:
        return _hand_over(db, fix, HcFixMove.ASKED, fix.category, _pm_role(db), PM_DECIDES_DAYS, reason, user)
    target = _target(db, fix, to_category)
    if target.owner_role_id == fix.owner_role_id:
        raise ValueError("Choose another team than your own.")
    return _hand_over(db, fix, HcFixMove.PASSED, target, target.owner_role_id, category_sla_days(target), reason, user)


def send(db: Session, fix: HcRemediation, to_category: str, comment: str | None, user: User) -> HcFixMove:
    """The PM or the assignment owner gives it to a team, whoever has it now."""
    _assert_open(fix)
    target = _target(db, fix, to_category)
    if target.owner_role_id == fix.owner_role_id:
        raise ValueError(f"{target.name} has this site now.")
    if to_confirm(fix) and fix.moves[-1].from_role_id == target.owner_role_id and not (comment or "").strip():
        raise ValueError("Say what is not fixed yet.")
    return _hand_over(db, fix, HcFixMove.SENT, target, target.owner_role_id, category_sla_days(target),
                      (comment or "").strip() or None, user)


# --------------------------------------------------------------------------
# Open problems: a team's queue and the PM's view
# --------------------------------------------------------------------------
def _days(start, end=None) -> int:
    start, end = as_datetime(start), as_datetime(end) or _now()
    return max((end - start).days, 0) if start else 0


def first_got(fix: HcRemediation) -> datetime:
    """When the first owner of this problem got it."""
    return as_datetime(fix.moves[0].received_at if fix.moves else fix.opened_at)


_OPEN_GRAPH = (
    selectinload(HcRemediation.category), selectinload(HcRemediation.owner_role),
    selectinload(HcRemediation.moves),
    selectinload(HcRemediation.task).options(
        selectinload(HcTask.technologies), selectinload(HcTask.remediations).selectinload(HcRemediation.category)),
)


def _sites(db: Session, ids: Iterable[int]) -> dict[int, WorkItem]:
    found = db.execute(
        select(WorkItem).where(WorkItem.id.in_(set(ids)))
        .options(selectinload(WorkItem.site).selectinload(Site.province))
    ).scalars()
    return {wi.id: wi for wi in found}


def _place(wi: WorkItem | None) -> dict:
    site = wi.site if wi else None
    return {"site_code": site.site_code if site else None,
            "province": site.province.name if site and site.province else None}


def _names(db: Session, ids: Iterable[int | None]) -> dict[int, str]:
    ids = set(ids) - {None}
    return dict(db.execute(select(User.id, User.full_name).where(User.id.in_(ids))).all()) if ids else {}


def _open_rows(db: Session, fixes: list[HcRemediation]) -> list[dict]:
    """Longest past its day first, then the oldest."""
    sites = _sites(db, (f.work_item_id for f in fixes))
    names = _names(db, (f.moves[-1].moved_by for f in fixes if f.moves))
    rows = []
    for fix in fixes:
        failed = [t for t in fix.task.technologies if t.result == "NotNormal"]
        last = fix.moves[-1] if fix.moves else None
        due = as_datetime(fix.due_at)
        rows.append({
            "id": fix.id, "task_id": fix.hc_task_id, "work_item_id": fix.work_item_id, **_place(sites.get(fix.work_item_id)),
            "category": fix.category.name if fix.category else None,
            "owner_role": fix.owner_role.name if fix.owner_role else None,
            "with_pm": with_pm(fix),
            "to_confirm": to_confirm(fix),
            # The PM said it is not fixed: the team has it again.
            "sent_back": bool(last) and _went_back(fix.moves, len(fix.moves) - 1),
            "round_no": fix.task.round_no,
            "technologies": [t.technology for t in failed],
            "problems": [{"technology": t.technology, "comment": t.comment} for t in failed],
            "issue": next((t.comment for t in failed if t.comment), None),
            "comments": "; ".join(f"{t.technology}: {t.comment}" for t in failed if t.comment) or None,
            "days_open": _days(fix.opened_at), "days_late": _days(due) if due else 0,
            "total_days": _days(first_got(fix)),
            "opened_at": as_datetime(fix.opened_at), "due_at": due,
            "moves": times_moved(fix),
            "moved_by": names.get(last.moved_by) if last else None,
            "moved_why": last.comment if last else None,
            "file": fix.task.file,
            # Others with the same site: it goes back only when all are done.
            "also_waiting_on": [r.category.name for r in fix.task.remediations
                                if r.id != fix.id and r.is_open and r.category is not None],
        })
    return sorted(rows, key=lambda r: (-r["days_late"], -r["days_open"], r["id"]))


def team_queue(db: Session, user: User) -> list[dict]:
    """What this person's team has to fix."""
    return _open_rows(db, list(db.scalars(
        select(HcRemediation)
        .where(HcRemediation.owner_role_id == user.role_id, HcRemediation.closed_at.is_(None))
        .options(*_OPEN_GRAPH))))


def open_problems(db: Session, user: User) -> list[dict]:
    """Every problem that is not resolved yet, with whoever has it."""
    return _open_rows(db, list(db.scalars(
        select(HcRemediation)
        .where(HcRemediation.closed_at.is_(None), HcRemediation.work_item_id.in_(visible_work_item_ids(user, db)))
        .options(*_OPEN_GRAPH))))


# --------------------------------------------------------------------------
# What is finished
# --------------------------------------------------------------------------
def _next_checks(db: Session, work_item_ids: Iterable[int]) -> dict[int, list]:
    out: dict[int, list] = defaultdict(list)
    for row in db.execute(
        select(HcTask.id, HcTask.work_item_id, HcTask.overall_result)
        .where(HcTask.work_item_id.in_(set(work_item_ids))).order_by(HcTask.id)
    ):
        out[row.work_item_id].append(row)
    return out


def _next_check(checks: dict[int, list], fix: HcRemediation) -> str:
    """What the health check after a resolved problem said."""
    later = next((t for t in checks[fix.work_item_id] if t.id > fix.hc_task_id), None)
    if fix.closed_at is None:
        return TO_CONFIRM
    if later is None or later.overall_result is None:
        return WAITING
    return PASSED if later.overall_result == "Ready" else CAME_BACK


@dataclass(frozen=True)
class _Finished:
    """One time a team had a site, until it resolved it or passed it on."""

    fix: HcRemediation
    received: datetime
    finished: datetime
    move: HcFixMove | None
    #: The team it went to; None when this team resolved it, or for the PM.
    sent_to: str | None = None
    resolved: bool = False

    @property
    def category(self) -> str:
        return (self.move.from_category if self.move else self.fix.category).name


def _passed(fix: HcRemediation, move: HcFixMove) -> _Finished | None:
    """How a team's turn ended with ``move``. None when the PM returned it as
    not fixed: that turn goes on."""
    times = (as_datetime(move.received_at), as_datetime(move.moved_at))
    if move.kind != HcFixMove.FIXED:
        return _Finished(fix, *times, move, None if move.kind == HcFixMove.ASKED else move.to_category.name)
    i = fix.moves.index(move) + 1
    if i == len(fix.moves):
        return _Finished(fix, *times, move, resolved=True)
    return None if _went_back(fix.moves, i) else _Finished(fix, *times, move, fix.moves[i].to_category.name)


def _finished(db: Session, role_id: int) -> list[_Finished]:
    resolved = db.scalars(
        select(HcRemediation).where(HcRemediation.owner_role_id == role_id, HcRemediation.closed_at.isnot(None))
        .options(selectinload(HcRemediation.category), selectinload(HcRemediation.moves)))
    passed = db.execute(
        select(HcRemediation, HcFixMove).join(HcFixMove, HcFixMove.hc_remediation_id == HcRemediation.id)
        .where(HcFixMove.from_role_id == role_id)
        .options(selectinload(HcRemediation.category), selectinload(HcRemediation.moves).options(
            selectinload(HcFixMove.to_category), selectinload(HcFixMove.from_category))))
    out = [_Finished(f, as_datetime(f.opened_at), as_datetime(f.closed_at), None, resolved=True) for f in resolved
           if not f.moves or f.moves[-1].kind != HcFixMove.FIXED]
    out += [one for f, m in passed if (one := _passed(f, m)) is not None]
    return sorted(out, key=lambda one: (one.finished, one.fix.id), reverse=True)


def team_history(db: Session, user: User) -> list[dict]:
    """Every site this team resolved or passed on, newest first."""
    found = _finished(db, user.role_id)[:MAX_HISTORY]
    ids = {one.fix.work_item_id for one in found}
    sites, checks = _sites(db, ids), _next_checks(db, ids)
    return [{
        "id": f"{one.fix.id}-{one.move.id if one.move else 0}", "fix_id": one.fix.id,
        "work_item_id": one.fix.work_item_id, **_place(sites.get(one.fix.work_item_id)),
        "category": one.category,
        "received_at": one.received, "finished_at": one.finished, "days": _days(one.received, one.finished),
        "resolved": one.resolved, "sent_to": one.sent_to,
        "comment": one.move.comment if one.move else one.fix.resolution_note,
        "next_check": _next_check(checks, one.fix) if one.resolved else None,
    } for one in found]


def team_totals(db: Session, user: User) -> dict:
    """The top of the team's Home. Assigned = resolved + sent on + in the basket."""
    done = _finished(db, user.role_id)
    resolved = [one for one in done if one.resolved]
    basket, late = db.execute(
        select(func.count(HcRemediation.id), func.count(HcRemediation.id).filter(HcRemediation.due_at < _now()))
        .where(HcRemediation.owner_role_id == user.role_id, HcRemediation.closed_at.is_(None))).one()
    seconds = [(one.finished - one.received).total_seconds() for one in resolved]
    return {
        "assigned": len(done) + basket, "resolved": len(resolved), "sent_on": len(done) - len(resolved),
        "basket": basket, "late": late,
        "days_to_fix": round(sum(seconds) / len(seconds) / 86400, 1) if seconds else None,
    }


def problem_history(db: Session, user: User) -> list[dict]:
    """Every resolved problem for the PM, newest first."""
    fixes = list(db.scalars(
        select(HcRemediation)
        .where(HcRemediation.closed_at.isnot(None), HcRemediation.work_item_id.in_(visible_work_item_ids(user, db)))
        .options(selectinload(HcRemediation.category), selectinload(HcRemediation.owner_role),
                 selectinload(HcRemediation.moves))
        .order_by(HcRemediation.closed_at.desc(), HcRemediation.id.desc()).limit(MAX_HISTORY)))
    ids = {f.work_item_id for f in fixes}
    sites, checks, names = _sites(db, ids), _next_checks(db, ids), _names(db, (f.closed_by for f in fixes))
    return [{
        "id": f.id, "fix_id": f.id, "work_item_id": f.work_item_id, **_place(sites.get(f.work_item_id)),
        "category": f.category.name if f.category else None,
        "owner_role": f.owner_role.name if f.owner_role else None,
        "resolved_by": names.get(f.closed_by), "comment": f.resolution_note,
        "received_at": first_got(f), "finished_at": as_datetime(f.closed_at), "days": _days(first_got(f), f.closed_at),
        "moves": times_moved(f), "next_check": _next_check(checks, f),
    } for f in fixes]


# --------------------------------------------------------------------------
# The journey
# --------------------------------------------------------------------------
def worked_by(db: Session, user: User, fix: HcRemediation) -> bool:
    """This person's team has the fix, or had it before it was passed on."""
    return bool(user.role.is_category_owner) and (
        fix.owner_role_id == user.role_id or any(m.from_role_id == user.role_id for m in fix.moves))


def _step(at, text: str, *, person=None, role=None, team=None, comment=None, kind="step") -> dict:
    """``role`` is a role's own name and ``team`` a problem's; the page words them."""
    return {"at": as_datetime(at), "text": text, "person": person, "role": role, "team": team,
            "comment": comment, "kind": kind}


def journey(db: Session, fix: HcRemediation) -> dict:
    """Person by person, oldest first: who had the site, what they said, and
    who has it now. Earlier rounds come whole; in this round only this problem."""
    tasks = list(db.scalars(
        select(HcTask).where(HcTask.work_item_id == fix.work_item_id, HcTask.id <= fix.hc_task_id,
                             HcTask.completed_at.isnot(None)).order_by(HcTask.id)
        .options(selectinload(HcTask.technologies), selectinload(HcTask.assignment).selectinload(HcAssignment.contractor),
                 selectinload(HcTask.remediations).options(
                     selectinload(HcRemediation.category), selectinload(HcRemediation.owner_role),
                     selectinload(HcRemediation.moves).options(
                         selectinload(HcFixMove.from_category), selectinload(HcFixMove.to_category))))))
    shown = {t.id: [fix] if t.id == fix.hc_task_id else list(t.remediations) for t in tasks}
    people = {t.reviewed_by for t in tasks}
    people |= {who for fixes in shown.values() for f in fixes for who in (f.closed_by, *(m.moved_by for m in f.moves))}
    users = {u.id: u for u in db.scalars(select(User).where(User.id.in_(people - {None})).options(selectinload(User.role)))}

    def by(user_id) -> dict:
        user = users.get(user_id)
        return {"person": user.full_name if user else None, "role": user.role.name if user else None}

    steps = []
    for task in tasks:
        failed = [t for t in task.technologies if t.result == "NotNormal"]
        contractor = task.assignment.contractor.name if task.assignment and task.assignment.contractor else None
        steps.append(_step(
            task.completed_at, f"Health check not normal: {', '.join(t.technology for t in failed)}" if failed else "Health check normal",
            person=contractor, role="Contractor",
            comment="; ".join(f"{t.technology}: {t.comment}" for t in failed if t.comment) or None))
        for one in shown[task.id]:
            steps += _fix_steps(db, task, one, by)
    steps.sort(key=lambda s: s["at"])
    now = None
    if fix.closed_at is None:
        now = {"role": fix.owner_role.name if fix.owner_role else None,
               "team": None if with_pm(fix) else (fix.category.name if fix.category else None),
               "since": as_datetime(fix.opened_at), "days": _days(fix.opened_at), "days_late": _days(fix.due_at),
               "due_at": as_datetime(fix.due_at)}
    return {"steps": steps, "now": now, "total_days": _days(first_got(fix), fix.closed_at),
            "file": fix.task.file}


def _fix_steps(db: Session, task: HcTask, fix: HcRemediation, by) -> list[dict]:
    first = fix.moves[0].from_category if fix.moves else fix.category
    actor = by(task.reviewed_by)
    steps = [_step(first_got(fix), "Sent to", team=first.name if first else None,
                   **{**actor, "person": imported_actor(db, task, actor["person"])})]
    for i, move in enumerate(fix.moves):
        text = {HcFixMove.PASSED: "Not my area, sent to", HcFixMove.ASKED: "Not my area, sent to the PM",
                HcFixMove.SENT: "Sent to", HcFixMove.FIXED: "Resolved, waits for the PM to confirm"}[move.kind]
        if _went_back(fix.moves, i):
            text = "Not fixed yet, back to"
        to_pm = move.kind in (HcFixMove.ASKED, HcFixMove.FIXED)
        steps.append(_step(move.moved_at, text, team=None if to_pm else move.to_category.name,
                           comment=move.comment, **by(move.moved_by)))
    if fix.closed_at is not None:
        confirmed = bool(fix.moves) and fix.moves[-1].kind == HcFixMove.FIXED
        note = None if confirmed and fix.resolution_note == fix.moves[-1].comment else fix.resolution_note
        steps.append(_step(fix.closed_at, "Confirmed as fixed" if confirmed else "Resolved", comment=note, kind="done", **by(fix.closed_by)))
    return steps


def count_open(db: Session, scoped) -> Counter:
    """How many problems are open, and how many wait for the PM."""
    rows = db.execute(
        select(or_(Role.name == PM, False), func.count(HcRemediation.id))
        .outerjoin(Role, HcRemediation.owner_role_id == Role.id)
        .where(HcRemediation.closed_at.is_(None), HcRemediation.work_item_id.in_(scoped)).group_by(Role.name == PM))
    out: Counter = Counter()
    for is_pm, n in rows:
        out["all"] += n
        out["with_pm"] += n if is_pm else 0
    return out
