"""What CPM says about one village's ICT or CRA approval.

CPM writes it twice: a Status column in words, and one cell per technology.
Where they differ the **Status column decides**: "WF Letter" is not approved
although its cells name the technologies, and "Pending" is waiting although
its cells hold 0. A 0 in a technology cell is a blank, never a rejection.
"""
from __future__ import annotations

from collections.abc import Iterable, Mapping

from app.services import acceptance_tokens as tokens

APPROVED, REJECTED, PENDING = "Approved", "Rejected", "Pending"
_BLANK_NUMBERS = frozenset({"0", "0.0"})


def is_blank(cell: str | None) -> bool:
    """An empty cell; CPM's formulas write 0 for one."""
    return cell is None or cell.strip() in _BLANK_NUMBERS


def cell_verdict(cell: str | None, tech: str) -> str:
    """One technology cell read on its own."""
    if is_blank(cell):
        return PENDING
    if tokens.is_positive(cell, tech):
        return APPROVED
    return REJECTED if tokens.normalize(cell) in tokens.REJECTED_TOKENS else PENDING


def status_verdict(status: str | None) -> str | None:
    """The Status column's verdict; None when it is blank. Only a plain
    approval approves and only a reject ("Reject - ReDrive") rejects; Pending,
    Remain, WF Letter, Partial and the rest are waiting."""
    if is_blank(status):
        return None
    if tokens.is_positive(status):
        return APPROVED
    word = tokens.normalize(status) or ""
    return REJECTED if word.startswith("reject") or word in tokens.REJECTED_TOKENS else PENDING


def verdicts(
    status: str | None, cells: Mapping[str, str | None], requested: Iterable[str],
) -> dict[str, str]:
    """The verdict per technology that this row states. A technology it says
    nothing about is left out, so what UEP already holds stays."""
    stated = {tech: cell_verdict(cell, tech) for tech, cell in cells.items() if not is_blank(cell)}
    overall, requested = status_verdict(status), list(requested)
    if overall is None or not requested:
        return stated
    if overall == APPROVED:
        return stated | dict.fromkeys(requested, APPROVED)
    # Part of the village may be approved; all of it cannot be.
    partly = {tech for tech in requested if stated.get(tech) == APPROVED}
    if len(partly) == len(requested):
        partly = set()
    return stated | {tech: APPROVED if tech in partly else overall for tech in requested}
