"""UEP-62: the link an ICT package is downloaded from.

For signed-in PM and Submissions owner only (the endpoint checks), valid 7
days, can be turned off. UEP-83: a link is for a whole batch or for chosen
villages, exactly one of the two. There is one live link per batch, and one per
set of villages; making a new one turns the old one off. A village link holds
the villages it was made with, whatever happens to them later. A batch link is
turned off when its draft changes, so it never opens other villages.
"""
from __future__ import annotations

import secrets
from datetime import date, datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.core import jalali
from app.models.reference import User
from app.models.submission import (
    SubmissionBatch,
    SubmissionPackageLink,
    SubmissionPackageLinkVillage,
)

DAYS = 7


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _aware(at: datetime) -> datetime:
    return at if at.tzinfo else at.replace(tzinfo=timezone.utc)


def made_on(link: SubmissionPackageLink) -> date:
    return _aware(link.created_at).astimezone(jalali.TEHRAN).date()


def is_live(link: SubmissionPackageLink) -> bool:
    return link.revoked_at is None and _aware(link.expires_at) > _now()


def live(db: Session, batch: SubmissionBatch) -> SubmissionPackageLink | None:
    link = db.execute(
        select(SubmissionPackageLink)
        .where(SubmissionPackageLink.batch_id == batch.id, SubmissionPackageLink.revoked_at.is_(None))
        .order_by(SubmissionPackageLink.id.desc()).limit(1)
    ).scalar_one_or_none()
    return link if link and is_live(link) else None


def live_for_villages(db: Session, village_ids: list[int]) -> SubmissionPackageLink | None:
    """The live link made for exactly these villages."""
    member = SubmissionPackageLinkVillage
    sizes = (
        select(member.link_id)
        .join(SubmissionPackageLink, SubmissionPackageLink.id == member.link_id)
        .where(SubmissionPackageLink.revoked_at.is_(None), SubmissionPackageLink.expires_at > _now())
        .group_by(member.link_id)
        .having(func.count() == len(set(village_ids)))
    )
    same = (
        select(member.link_id)
        .where(member.link_id.in_(sizes), member.village_id.in_(village_ids))
        .group_by(member.link_id)
        .having(func.count() == len(set(village_ids)))
    )
    return db.execute(
        select(SubmissionPackageLink).where(SubmissionPackageLink.id.in_(same))
        .order_by(SubmissionPackageLink.id.desc()).limit(1)
    ).scalar_one_or_none()


def revoke(db: Session, batch: SubmissionBatch) -> int:
    return db.execute(
        update(SubmissionPackageLink)
        .where(SubmissionPackageLink.batch_id == batch.id, SubmissionPackageLink.revoked_at.is_(None))
        .values(revoked_at=_now())
    ).rowcount


def turn_off(db: Session, link_id: int) -> SubmissionPackageLink:
    link = db.get(SubmissionPackageLink, link_id)
    if link is None:
        raise HTTPException(404, "Link not found")
    link.revoked_at = link.revoked_at or _now()
    db.flush()
    return link


def _add(db: Session, link: SubmissionPackageLink) -> SubmissionPackageLink:
    db.add(link)
    db.flush()
    return link


def _new(user: User, **target) -> SubmissionPackageLink:
    return SubmissionPackageLink(token=secrets.token_urlsafe(32), created_by=user.id,
                                 expires_at=_now() + timedelta(days=DAYS), **target)


def create(db: Session, user: User, batch: SubmissionBatch) -> SubmissionPackageLink:
    revoke(db, batch)
    return _add(db, _new(user, batch_id=batch.id))


def create_for_villages(db: Session, user: User, village_ids: list[int]) -> SubmissionPackageLink:
    old = live_for_villages(db, village_ids)
    if old is not None:
        old.revoked_at = _now()
    members = [SubmissionPackageLinkVillage(village_id=vid) for vid in dict.fromkeys(village_ids)]
    return _add(db, _new(user, villages=members))


def resolve(db: Session, token: str) -> SubmissionPackageLink:
    link = db.execute(
        select(SubmissionPackageLink).where(SubmissionPackageLink.token == token)
    ).scalar_one_or_none()
    if link is None:
        raise HTTPException(404, "Link not found")
    if not is_live(link):
        raise HTTPException(410, "This link has expired or was revoked")
    return link


def out(link: SubmissionPackageLink | None) -> dict | None:
    return link and {"id": link.id, "token": link.token, "expires_at": _aware(link.expires_at)}
