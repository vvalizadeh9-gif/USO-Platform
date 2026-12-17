"""UEP-62: the link the coordinator downloads a batch's ICT package from.

One live link per batch, for signed-in PM and Submissions owner only (the
endpoint checks), valid 7 days, revocable. Making a new one revokes the old.
"""
from __future__ import annotations

import secrets
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.models.reference import User
from app.models.submission import SubmissionBatch, SubmissionPackageLink

DAYS = 7


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _aware(at: datetime) -> datetime:
    return at if at.tzinfo else at.replace(tzinfo=timezone.utc)


def live(db: Session, batch: SubmissionBatch) -> SubmissionPackageLink | None:
    link = db.execute(
        select(SubmissionPackageLink)
        .where(SubmissionPackageLink.batch_id == batch.id, SubmissionPackageLink.revoked_at.is_(None))
        .order_by(SubmissionPackageLink.id.desc()).limit(1)
    ).scalar_one_or_none()
    return link if link and _aware(link.expires_at) > _now() else None


def revoke(db: Session, batch: SubmissionBatch) -> int:
    return db.execute(
        update(SubmissionPackageLink)
        .where(SubmissionPackageLink.batch_id == batch.id, SubmissionPackageLink.revoked_at.is_(None))
        .values(revoked_at=_now())
    ).rowcount


def create(db: Session, user: User, batch: SubmissionBatch) -> SubmissionPackageLink:
    revoke(db, batch)
    link = SubmissionPackageLink(batch_id=batch.id, token=secrets.token_urlsafe(32),
                                 created_by=user.id, expires_at=_now() + timedelta(days=DAYS))
    db.add(link)
    db.flush()
    return link


def resolve(db: Session, token: str) -> SubmissionPackageLink:
    link = db.execute(
        select(SubmissionPackageLink).where(SubmissionPackageLink.token == token)
    ).scalar_one_or_none()
    if link is None:
        raise HTTPException(404, "Link not found")
    if link.revoked_at is not None or _aware(link.expires_at) <= _now():
        raise HTTPException(410, "This link has expired or was revoked")
    return link


def out(link: SubmissionPackageLink | None) -> dict | None:
    return link and {"token": link.token, "expires_at": _aware(link.expires_at)}
