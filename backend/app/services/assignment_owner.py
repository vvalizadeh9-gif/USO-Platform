"""The assignment owner: the one coordinator who gives sites to contractors, for
health checks and drive tests, in every province (UEP-114).

Being the owner is a personal exception on ``assign_all_provinces``, so the
access cache, the audit trail and ``/me/access`` need nothing new. Admin >
Access cannot give it (services/access_admin.py): only :func:`choose` writes
it, and a partial unique index refuses a second owner. The PM always assigns,
owner or not. Callers commit.
"""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.access import Feature
from app.core.deps import COORDINATOR
from app.models.access import LEVEL_EDIT, AccessVersion, UserFeatureOverride
from app.models.reference import User
from app.services import access_admin
from app.services.province_assignment import coordinator_accounts

KEY = Feature.ASSIGN_ALL_PROVINCES
CHOSEN = "Chosen as the assignment owner"
REPLACED = "No longer the assignment owner"


class NotACoordinator(ValueError):
    """Only an active coordinator can be the owner."""


def owner(db: Session) -> User | None:
    return db.execute(
        select(User)
        .join(UserFeatureOverride, UserFeatureOverride.user_id == User.id)
        .where(UserFeatureOverride.feature_key == KEY, UserFeatureOverride.level == LEVEL_EDIT)
    ).scalar_one_or_none()


def overview(db: Session) -> dict:
    """The owner, and every coordinator who could be, by name."""
    now = owner(db)
    people = sorted(coordinator_accounts(db), key=lambda u: u.full_name.casefold())
    return {
        "owner_id": now.id if now else None,
        "coordinators": [
            {"id": u.id, "full_name": u.full_name, "provinces": sorted(p.name for p in u.provinces)}
            for u in people
        ],
    }


def _candidate(db: Session, user_id: int) -> User:
    user = db.get(User, user_id)
    if user is None or not user.active or user.role.name != COORDINATOR:
        raise NotACoordinator("The assignment owner must be an active coordinator.")
    return user


def choose(db: Session, user_id: int | None, actor: User) -> None:
    """Make this coordinator the owner in place of the present one; None leaves
    the assigning to the PM."""
    chosen = None if user_id is None else _candidate(db, user_id)
    # Two people choosing at the same moment take turns; the later one wins.
    db.execute(select(AccessVersion.id).with_for_update()).all()
    now = owner(db)
    if now == chosen:
        return
    if now is not None:
        release(db, now, actor)
    if chosen is not None:
        access_admin.write_override(db, chosen, KEY, level=LEVEL_EDIT, reason=CHOSEN, actor=actor)


def release(db: Session, user: User, actor: User) -> None:
    """Take the ownership from this person, if they have it: replaced, given
    another role, or no longer able to sign in."""
    access_admin.remove_override(db, user, KEY, actor=actor, reason=REPLACED)
    db.flush()
