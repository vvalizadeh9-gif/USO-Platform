"""Ranking (UEP-44): the items a person is ranked on and what each is worth.

The six items and their starting points are defined here once. The table
``ranking_point_rules`` holds only what was seeded or changed; a missing row
reads as its starting points, so a fresh database ranks the same as a
migrated one.
"""
from __future__ import annotations

from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.deps import ADMIN, PM
from app.models.ranking import RankingPointRule
from app.models.reference import User

MIN_POINTS, MAX_POINTS = -10, 20
#: Who may change the points. Everybody else reads them.
EDITORS = (PM, ADMIN)


@dataclass(frozen=True)
class Item:
    key: str
    label: str
    points: int


ITEMS: tuple[Item, ...] = (
    Item("dt", "Drive-tested", 1),
    Item("ot", "On time", 1),
    Item("ict", "ICT", 2),
    Item("cra", "CRA", 2),
    Item("both", "Both", 5),
    Item("rej", "Rejected", -2),
)
ITEM_KEYS = tuple(i.key for i in ITEMS)


def can_edit(user: User) -> bool:
    return user.role.name in EDITORS


def get(db: Session) -> list[dict]:
    """Every item, in board order, with what it is worth now."""
    stored = {r.item_key: r for r in db.execute(select(RankingPointRule)).scalars()}
    out = []
    for item in ITEMS:
        row = stored.get(item.key)
        out.append({
            "item_key": item.key,
            "label": item.label,
            "points": item.points if row is None else row.points,
            "enabled": True if row is None else row.enabled,
        })
    return out


def enabled_keys(rules: list[dict]) -> set[str]:
    return {r["item_key"] for r in rules if r["enabled"]}


def validate(change: dict) -> None:
    """Raise ``ValueError`` for an unknown item or a value out of range."""
    if change["item_key"] not in ITEM_KEYS:
        raise ValueError(f"Unknown item {change['item_key']!r}")
    if not MIN_POINTS <= change["points"] <= MAX_POINTS:
        raise ValueError(f"Points must be from {MIN_POINTS} to {MAX_POINTS}")


def update(db: Session, user: User, changes: list[dict]) -> None:
    """Save every change (flushed, not committed: the caller audits and commits)."""
    for change in changes:
        validate(change)
    for change in changes:
        row = db.get(RankingPointRule, change["item_key"])
        if row is None:
            row = RankingPointRule(item_key=change["item_key"], points=change["points"],
                                   enabled=change["enabled"])
            db.add(row)
        row.points, row.enabled, row.updated_by = change["points"], change["enabled"], user.id
    db.flush()
