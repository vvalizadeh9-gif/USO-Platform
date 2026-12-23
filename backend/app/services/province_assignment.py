"""Province assignments: one coordinator per province (UEP-17, per province
since UEP-84).

A coordinator is given single provinces; a province has one coordinator, so
giving it to one takes it from the other. The change is a plain overwrite:
there are no effective dates, so past months move to the new coordinator too.
The CRA region of a province is fixed (``province_mapping.cra_region``) and is
never changed here.

A coordinator's ownership is read from three places, and this module is the
only writer that keeps them in step:

* ``provinces.coordinator_user_id`` -- the Acceptance filters and the Action
  Center's owner names;
* ``province_mapping.pso_coordinator`` on the open rows, written as the
  account's ``kpi_person_name`` -- Insights;
* the coordinators' province grants (``user_province_access``) -- Home and
  Acceptance Validation, through ``services/visibility``.

Every screen keeps reading the column it always read; only the values change,
and they change in one transaction. ``province_assignment_history`` keeps the
record of who held what.
"""
from __future__ import annotations

import uuid
from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core import audit_actions
from app.core.deps import COORDINATOR
from app.models.kpi import ProvinceMapping
from app.models.province_assignment import ProvinceAssignmentHistory
from app.models.reference import Province, Role, User
from app.services import kpi_mapping
from app.services.audit import record_audit

#: How many coordinator colours the page cycles through (UEP-17 §3).
COLOUR_COUNT = 4

#: The 422 every other screen answers when asked to set a coordinator.
SET_ELSEWHERE = "Coordinators are given their provinces in Province assignments"

#: What ``province_mapping`` names for a province nobody coordinates.
NOBODY = "No coordinator"


class AssignmentError(Exception):
    """The request is invalid (422). The message is shown to the user."""


class StaleChange(Exception):
    """Someone saved meanwhile: ``stale`` maps province id to its current owner id."""

    def __init__(self, stale: dict[int, int | None]):
        super().__init__("These provinces were changed by someone else")
        self.stale = stale


@dataclass
class Held:
    """One province as it stands: its open mapping row and the coordinator
    account that owns it (None when no account does)."""

    province: Province
    row: ProvinceMapping
    owner_id: int | None


def _now() -> datetime:
    return datetime.now(timezone.utc)


# ---------------------------------------------------------------- people --
def coordinator_accounts(db: Session) -> list[User]:
    """Active Coordinator accounts in creation order -- the page's columns."""
    return list(
        db.execute(
            select(User)
            .join(Role, User.role_id == Role.id)
            .where(Role.name == COORDINATOR, User.active)
            .order_by(User.created_at, User.id)
        ).scalars()
    )


def display_name(user: User) -> str:
    """How the page names a coordinator: the mapping name, else the first name."""
    return user.kpi_person_name or user.first_name or user.full_name


def initials(user: User) -> str:
    parts = [p for p in (user.first_name, user.family_name) if p and p.strip()]
    if len(parts) == 2:
        return (parts[0][0] + parts[1][0]).upper()
    return display_name(user)[:2].upper()


def _by_person(accounts: list[User]) -> dict[str, User]:
    """Linked accounts by their mapping name, case-insensitively. The first
    account wins when two claim the same name."""
    out: dict[str, User] = {}
    for account in accounts:
        if account.kpi_person_name:
            out.setdefault(account.kpi_person_name.casefold(), account)
    return out


def _names(db: Session, ids: set[int | None]) -> dict[int, str]:
    ids = {i for i in ids if i}
    if not ids:
        return {}
    users = db.execute(select(User).where(User.id.in_(ids))).scalars()
    return {u.id: display_name(u) for u in users}


# ------------------------------------------------------------- provinces --
def _provinces(db: Session, accounts: list[User], *, lock: bool = False) -> list[Held]:
    """Every mapped province, by CRA region and name.

    ``lock`` takes row locks on both stores (PostgreSQL), so two saves cannot
    both pass the optimistic check and then interleave their writes.
    """
    q = (
        select(ProvinceMapping, Province)
        .join(Province, Province.name == ProvinceMapping.province_fa)
        .where(ProvinceMapping.effective_to.is_(None))
        .order_by(ProvinceMapping.cra_region, ProvinceMapping.province_en)
    )
    people = _by_person(accounts)
    return [
        Held(province, row, _owner_id(province, row, people))
        for row, province in db.execute(q.with_for_update() if lock else q)
    ]


def _owner_id(province: Province, row: ProvinceMapping, people: dict[str, User]) -> int | None:
    """``provinces.coordinator_user_id`` when set; else the account the
    mapping's name is linked to (a fresh install, before accounts exist)."""
    if province.coordinator_user_id:
        return province.coordinator_user_id
    account = people.get(row.pso_coordinator.casefold())
    return account.id if account else None


def require_same_coordinator(row: ProvinceMapping, pso_coordinator: str) -> str:
    """Refuse a coordinator that differs from the province's own (422).

    For the Province owners endpoints, which still correct and reassign a
    province's regional manager. Returns the name spelled as the mapping
    spells it, so a differently capitalised echo is never written back.
    """
    if row.pso_coordinator.casefold() != pso_coordinator.strip().casefold():
        raise AssignmentError(SET_ELSEWHERE)
    return row.pso_coordinator


# -------------------------------------------------------------- overview --
def get_overview(db: Session) -> dict:
    """The page's one read: provinces by CRA region, coordinators and the last
    change. A region's own coordinator is the one who has all of it."""
    accounts = coordinator_accounts(db)
    held = _provinces(db, accounts)
    names = _names(db, {h.owner_id for h in held})
    regions: dict[str, list[Held]] = {}
    for h in held:
        regions.setdefault(h.row.cra_region, []).append(h)
    whole = {
        name: owners.pop() if len(owners := {h.owner_id for h in group}) == 1 else None
        for name, group in regions.items()
    }
    owned = Counter(h.owner_id for h in held)
    owned_regions = Counter(whole.values())

    last = history(db, limit=1)
    return {
        "regions": [
            {
                "name": name,
                "provinces": [
                    {
                        "id": h.province.id, "fa": h.province.name, "en": h.row.province_en,
                        "coordinator_user_id": h.owner_id,
                        "coordinator_name": names.get(h.owner_id, h.row.pso_coordinator),
                    }
                    for h in group
                ],
                "coordinator_user_id": whole[name],
                "coordinator_name": " and ".join(sorted({h.row.pso_coordinator for h in group})),
            }
            for name, group in regions.items()
        ],
        "coordinators": [
            {
                "user_id": a.id,
                "name": display_name(a),
                "initials": initials(a),
                "colour_index": i % COLOUR_COUNT,
                "linked": bool(a.kpi_person_name),
                "regions": owned_regions.get(a.id, 0),
                "provinces": owned.get(a.id, 0),
            }
            for i, a in enumerate(accounts)
        ],
        "total_provinces": len(held),
        "last_change": {"at": last[0]["at"], "by": last[0]["by"]} if last else None,
    }


# ---------------------------------------------------------------- writes --
def _eligible(db: Session, user_id: int) -> User:
    """The account a province may be given, or a 422 saying why not."""
    account = db.get(User, user_id)
    if account is None or account.role.name != COORDINATOR or not account.active:
        raise AssignmentError("That user is not an active Coordinator")
    return account


def _name_for(db: Session, account: User, actor: User) -> str:
    """The name ``province_mapping`` records for this account.

    An account is chosen on the page as itself; the mapping still records
    coordinators by name (it names people the KPI pages report on), so an
    account that has none yet gets its full name from Users & roles, set
    here and audit-logged. Refuses (422) a name another active coordinator
    already holds: the two would share each other's provinces. A deactivated
    account gives its name up: this is that person's new account.
    """
    if account.kpi_person_name:
        return account.kpi_person_name
    name = account.full_name
    holders = db.execute(
        select(User)
        .join(Role, User.role_id == Role.id)
        .where(
            Role.name == COORDINATOR,
            User.id != account.id,
            func.lower(User.kpi_person_name) == name.lower(),
        )
    ).scalars().all()
    if any(holder.active for holder in holders):
        raise AssignmentError(
            f"Another coordinator account already reports as {name!r}. "
            "Give one of them a different name in Users & roles."
        )
    for holder in holders:
        holder.kpi_person_name = None
    account.kpi_person_name = name
    record_audit(
        db, user_id=actor.id, action=audit_actions.UPDATED, module="Admin",
        entity_type="User", entity_id=account.id,
        old_value={"kpi_person_name": None}, new_value={"kpi_person_name": name},
        reason="Named in province_mapping when first given a province",
    )
    return name


def _move_grants(db: Session, province: Province, owner: User | None) -> None:
    """Give the province's grant to ``owner`` and take it from every other
    coordinator account, so Home and Acceptance Validation follow."""
    others = db.execute(
        select(User)
        .join(Role, User.role_id == Role.id)
        .where(Role.name == COORDINATOR, User.provinces.any(Province.id == province.id))
    ).scalars()
    for other in others:
        if other is not owner:
            other.provinces.remove(province)
    if owner is not None and not owner.sees_all_provinces and province not in owner.provinces:
        owner.provinces.append(province)


def _commit_plan(
    db: Session, plan: list[tuple[Held, User | None]], actor: User, *, reason: str | None = None
) -> uuid.UUID:
    """Apply ``(province, new owner)`` pairs as one change: all three stores,
    the history and the audit log. An owner of None leaves nobody."""
    change_id = uuid.uuid4()
    if not plan:
        return change_id
    now = _now()
    for held, owner in plan:
        _name_row(db, held.row, _name_for(db, owner, actor) if owner else NOBODY)
        held.province.coordinator_user_id = owner.id if owner else None
        _move_grants(db, held.province, owner)
        db.add(ProvinceAssignmentHistory(
            change_id=change_id, cra_region=held.row.cra_region, province_fa=held.province.name,
            old_coordinator_user_id=held.owner_id, new_coordinator_user_id=owner.id if owner else None,
            changed_by=actor.id, changed_at=now,
        ))
    db.flush()
    record_audit(
        db, user_id=actor.id, action=audit_actions.UPDATED, module="Admin",
        entity_type="ProvinceCoordinator", entity_id=None,
        old_value={"change_id": str(change_id),
                   "coordinators": {h.row.province_en: h.owner_id for h, _ in plan}},
        new_value={"change_id": str(change_id),
                   "coordinators": {h.row.province_en: o.id if o else None for h, o in plan}},
        reason=reason,
    )
    return change_id


def update(db: Session, changes: list[dict], user: User) -> uuid.UUID:
    """Apply ``[{province_id, coordinator_user_id, expected_coordinator_user_id}]``
    atomically. Raises :class:`AssignmentError` (422) for an unknown province, a
    repeated province or an ineligible account, and :class:`StaleChange` (409)
    when any expected owner is no longer current. The caller commits."""
    provinces = {h.province.id: h for h in _provinces(db, coordinator_accounts(db), lock=True)}
    seen: set[int] = set()
    stale: dict[int, int | None] = {}
    plan: list[tuple[Held, User | None]] = []
    for change in changes:
        key = change["province_id"]
        held = provinces.get(key)
        if held is None:
            raise AssignmentError("Unknown province")
        if key in seen:
            raise AssignmentError(f"{held.row.province_en} appears more than once")
        seen.add(key)
        owner = _eligible(db, change["coordinator_user_id"])
        if change["expected_coordinator_user_id"] != held.owner_id:
            stale[key] = held.owner_id
        elif owner.id != held.owner_id:
            plan.append((held, owner))
    if stale:
        raise StaleChange(stale)
    return _commit_plan(db, plan, user)


def set_person(db: Session, account: User, province_ids: list[int], actor: User) -> None:
    """Make ``account``'s provinces exactly these: the ones added come from
    whoever had them, the ones taken away have nobody until they are given to
    someone. For a person's own page, and for an account that stops being a
    coordinator (no provinces). The caller commits."""
    wanted = set(province_ids)
    plan = []
    for held in _provinces(db, coordinator_accounts(db), lock=True):
        if held.province.id in wanted:
            if held.owner_id != account.id:
                plan.append((held, account))
        elif held.owner_id == account.id:
            plan.append((held, None))
    _commit_plan(db, plan, actor)
    # Grants without ownership, left from before a province had one owner.
    account.provinces = list(db.scalars(select(Province).where(Province.id.in_(wanted))))


def rename(db: Session, account: User) -> None:
    """The mapping follows when a coordinator who has provinces is linked to
    another name. The caller commits."""
    if account.kpi_person_name is None:
        return
    for held in _provinces(db, coordinator_accounts(db), lock=True):
        if held.owner_id == account.id:
            _name_row(db, held.row, account.kpi_person_name)


def _name_row(db: Session, row: ProvinceMapping, name: str) -> None:
    if row.pso_coordinator != name:
        kpi_mapping.correct(
            db, row, cra_region=row.cra_region, pso_coordinator=name, regional_manager=row.regional_manager,
        )


def revert(db: Session, change_id: uuid.UUID, user: User) -> uuid.UUID:
    """Restore the coordinators before ``change_id``, as a new change.

    Raises ``LookupError`` for an unknown change and :class:`AssignmentError`
    when a previous coordinator can no longer be given a province.
    """
    entries = db.execute(
        select(ProvinceAssignmentHistory).where(ProvinceAssignmentHistory.change_id == change_id)
    ).scalars().all()
    if not entries:
        raise LookupError(str(change_id))
    provinces = {h.province.name: h for h in _provinces(db, coordinator_accounts(db), lock=True)}
    plan = []
    for entry in entries:
        held = provinces.get(entry.province_fa)
        old = entry.old_coordinator_user_id
        if held is None or old is None or old == held.owner_id:
            continue
        plan.append((held, _eligible(db, old)))
    return _commit_plan(db, plan, user, reason=f"Reverted change {change_id}")


# --------------------------------------------------------------- history --
def history(db: Session, limit: int = 50) -> list[dict]:
    """Changes, newest first: ``[{change_id, by, at, changes: [...]}]``."""
    heads = db.execute(
        select(
            ProvinceAssignmentHistory.change_id,
            func.max(ProvinceAssignmentHistory.changed_at).label("at"),
            func.max(ProvinceAssignmentHistory.id).label("last_id"),
        )
        .group_by(ProvinceAssignmentHistory.change_id)
        .order_by(func.max(ProvinceAssignmentHistory.changed_at).desc(),
                  func.max(ProvinceAssignmentHistory.id).desc())
        .limit(limit)
    ).all()
    if not heads:
        return []
    entries = db.execute(
        select(ProvinceAssignmentHistory)
        .where(ProvinceAssignmentHistory.change_id.in_([h.change_id for h in heads]))
        .order_by(ProvinceAssignmentHistory.cra_region, ProvinceAssignmentHistory.id)
    ).scalars().all()
    grouped: dict[uuid.UUID, list[ProvinceAssignmentHistory]] = {}
    for e in entries:
        grouped.setdefault(e.change_id, []).append(e)

    people = _names(db, {e.old_coordinator_user_id for e in entries}
                    | {e.new_coordinator_user_id for e in entries})
    actors = _first_names(db, {e.changed_by for e in entries})
    english = dict(db.execute(select(ProvinceMapping.province_fa, ProvinceMapping.province_en)
                              .where(ProvinceMapping.effective_to.is_(None))).all())
    out = []
    for head in heads:
        group = grouped.get(head.change_id, [])
        by = group[0].changed_by if group else None
        out.append({
            "change_id": str(head.change_id),
            "by": actors.get(by, "System") if by else "System",
            "at": head.at,
            "changes": _by_region(group, people, english),
        })
    return out


def _first_names(db: Session, ids: set[int | None]) -> dict[int, str]:
    """Who made a change, as the page's meta line names them ("by Vahid")."""
    ids = {i for i in ids if i}
    if not ids:
        return {}
    users = db.execute(select(User).where(User.id.in_(ids))).scalars()
    return {u.id: u.first_name or u.full_name for u in users}


def _by_region(entries: list[ProvinceAssignmentHistory], people: dict[int, str],
               english: dict[str, str]) -> list[dict]:
    """One change's provinces, those of a region that moved together as one line."""
    lines: dict[tuple, dict] = {}
    for e in entries:
        line = lines.setdefault((e.cra_region, e.old_coordinator_user_id, e.new_coordinator_user_id), {
            "cra_region": e.cra_region, "provinces": 0, "names": [],
            "old": people.get(e.old_coordinator_user_id),
            "new": people.get(e.new_coordinator_user_id),
        })
        line["provinces"] += 1
        line["names"].append(english.get(e.province_fa, e.province_fa))
    return list(lines.values())
