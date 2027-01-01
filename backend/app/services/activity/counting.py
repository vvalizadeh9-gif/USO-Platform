"""How Activity counts (UEP-43b, UEP-78): one rule for the cards, the table
and the list, so they cannot disagree.

* DT done counts **sites**; filed, approved and rejected count **villages**,
  once per authority and period even if recorded twice.
* The latest record of the period owns the village (or site): when two
  contractors file one village, it is counted once, for the later one.
"""
from __future__ import annotations

from collections import Counter

from app.models.acceptance_workflow import AUTHORITY_CRA, AUTHORITY_ICT
from app.services.activity import feed as F
from app.services.activity import query as Q

METRICS = ("dt", "filed", "ict", "cra")

#: What is counted once: ``(type, authority, site or village)``.
Unit = tuple[str, str | None, int]


def units(event: F.Event) -> list[Unit]:
    if event.type == F.T_DT:
        return [(F.T_DT, None, event.work_item_id)]
    return [(event.type, event.authority, v) for v in event.village_ids]


def owners(events: list[F.Event]) -> dict[Unit, F.Event]:
    """Every counted unit and the record that owns it (events newest first)."""
    found: dict[Unit, F.Event] = {}
    for event in events:
        for unit in units(event):
            found.setdefault(unit, event)
    return found


def figures(counted: dict[Unit, F.Event]) -> dict[str, int]:
    n = Counter((type_, authority) for type_, authority, _id in counted)
    filed_ict, filed_cra = n[F.T_FILED, AUTHORITY_ICT], n[F.T_FILED, AUTHORITY_CRA]
    return {
        "dt": n[F.T_DT, None],
        "dt_villages": sum(len(e.village_ids) for (type_, _a, _i), e in counted.items() if type_ == F.T_DT),
        "filed": filed_ict + filed_cra, "filed_ict": filed_ict, "filed_cra": filed_cra,
        "ict": n[F.T_APPROVED, AUTHORITY_ICT], "ict_rejected": n[F.T_REJECTED, AUTHORITY_ICT],
        "cra": n[F.T_APPROVED, AUTHORITY_CRA], "cra_rejected": n[F.T_REJECTED, AUTHORITY_CRA],
    }


def of_type(event: F.Event, type_: str | None) -> bool:
    """An approval brings its rejections along, so one list tells the whole
    answer of an authority."""
    if type_ is None:
        return True
    if type_ in (F.T_DT, F.T_FILED):
        return event.type == type_
    return event.type in (F.T_APPROVED, F.T_REJECTED) and event.authority == type_.upper()


def of_work(event: F.Event, work: str) -> bool:
    """Of one tab of the page: drive test, or one authority."""
    if work == "all":
        return True
    return event.type == F.T_DT if work == "dt" else event.authority == work.upper()


def of_step(event: F.Event, step: str | None) -> bool:
    """Exactly what one number of a row counts."""
    if step in ("ict", "cra"):
        return event.type == F.T_APPROVED and event.authority == step.upper()
    return step is None or event.type == step


def chosen(events: list[F.Event], query: Q.Query, people: F.Directory) -> list[F.Event]:
    """The events behind one number: of its kind, and of its member. Work a
    later record took over is not the member's any more."""
    out = [e for e in events if of_type(e, query.type) and of_work(e, query.work) and of_step(e, query.step)]
    if not query.filters:
        return out
    held = owners(out)
    return [e for e in out if Q.matches(e, query.filters, people)
            and all(Q.matches(held[u], query.filters, people) for u in units(e))]
