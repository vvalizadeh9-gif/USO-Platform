"""The recoveries on a validation page (UEP-82 §2): the list that stands first,
due on the same SLA step (``validate``) as the letters under it."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime

from sqlalchemy.orm import Session

from app.models.reference import User
from app.services.action_queues import sla
from app.services.action_queues.types import PendingItem, SlaKind

from . import counts, history, recovery
from .scope import CaseRow


@dataclass(frozen=True)
class RecoveryCheck:
    """One recovery that waits. The filter fields carry the same names as a
    filing's, so one set of filters reads both."""

    row: CaseRow
    waiting_days: int
    late: bool
    has_rejection: bool = True
    letter_number: str | None = None

    @property
    def contractor_id(self) -> int | None:
        return self.row.contractor_id

    @property
    def contractor_name(self) -> str | None:
        return self.row.contractor_name

    @property
    def province_id(self) -> int | None:
        return self.row.province_id

    @property
    def province_name(self) -> str | None:
        return self.row.province

    @property
    def region_id(self) -> int | None:
        return self.row.region_id

    @property
    def site_code(self) -> str | None:
        return self.row.site_code

    @property
    def village_code(self) -> str | None:
        return self.row.village_code

    @property
    def village_name(self) -> str | None:
        return self.row.village_name


def waiting(db: Session, user: User, authority: str, sla_days: int, now: datetime) -> list[RecoveryCheck]:
    """Every recovery this user has to check, longest waiting first."""
    out = []
    for row in recovery.waiting(db, user, authority, counts.clock(db)):
        since = sla.as_datetime(row.recovery_since)
        out.append(RecoveryCheck(
            row=row, waiting_days=max((now - since).days, 0),
            late=sla.is_overdue(PendingItem(row.village_id, since), SlaKind.CONFIGURED, sla_days, now),
        ))
    return out


def rows_out(db: Session, checks: list[RecoveryCheck], sla_days: int) -> list[dict]:
    """The rows as the page shows them, late ones first."""
    cases = [c.row for c in checks]
    recoveries = recovery.of_cases(db, cases)
    rejections = history.latest_rejection(db, [r.case_id for r in cases])
    return [{
        "case_id": c.row.case_id, "village_id": c.row.village_id,
        "village_name": c.row.village_name, "village_code": c.row.village_code,
        "site_code": c.row.site_code, "province": c.row.province, "contractor": c.row.contractor_name,
        "tech": c.row.tech,
        "category": c.row.category_code, "reason": c.row.category_label,
        "owner_role": c.row.basket_role, "owner": c.row.basket_owner,
        "late": c.late, "due_days": sla_days - c.waiting_days,
        "rejected": rejections.get(c.row.case_id), "recovery": recoveries.get(c.row.case_id),
    } for c in sorted(checks, key=lambda c: not c.late)]
