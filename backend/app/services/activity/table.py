"""The page's table (UEP-124): what each one did, step by step.

The same counted units as the cards of :mod:`summary`, for one tab of work,
with two things more for each member: how much they did on each of the last
days, and when they last did something. It never says what waits, and it
never judges: a day without work is a day without work.
"""
from __future__ import annotations

from collections import Counter, defaultdict
from datetime import date, timedelta

from sqlalchemy.orm import Session

from app.services.activity import counting as C
from app.services.activity import feed as F
from app.services.activity import periods as P
from app.services.activity import query as Q
from app.services.activity import summary as S
from app.services.performance.periods import tehran_day

#: The small columns of a row, and how far back the last work is looked for.
DAYS, LOOK_BACK = 14, 90


def _size(unit: C.Unit, event: F.Event) -> int:
    """Villages. A drive test of a site with no village is still work."""
    return max(len(event.village_ids), 1) if unit[0] == F.T_DT else 1


def _per_day(events: list[F.Event], lens: str, people: F.Directory) -> dict[str, Counter]:
    """Member -> day -> villages done that day, each once a day."""
    by_day: dict[date, list[F.Event]] = defaultdict(list)
    for event in events:
        by_day[tehran_day(event.at)].append(event)
    out: dict[str, Counter] = defaultdict(Counter)
    for day, done in by_day.items():
        for unit, event in C.owners(done).items():
            out[Q.owner_of(event, lens, people)][day] += _size(unit, event)
    return out


def table(db: Session, user, query: Q.Query) -> dict:
    """One row per member of the lens, with the period's figures."""
    access, query = Q.allowed(db, user, query)
    people = F.Directory(db)
    today = P.tehran_now().date()
    last, first = query.period.last(today), P.recorded_start()
    days = [last - timedelta(days=n) for n in reversed(range(DAYS)) if last - timedelta(days=n) >= first]
    start = min(query.period.counted_from, max(last - timedelta(days=LOOK_BACK - 1), first))
    events = [e for e in Q.events_in(db, people, access, start, last + timedelta(days=1)) if C.of_work(e, query.work)]
    counted = C.owners([e for e in events if tehran_day(e.at) >= query.period.counted_from])
    # A rejection is the answer of an authority, not work of the member.
    work = [e for e in events if e.type != F.T_REJECTED]
    per_day = _per_day([e for e in work if tehran_day(e.at) >= days[0]], query.lens, people)
    latest: dict[str, str] = {}
    for event in work:  # newest first
        latest.setdefault(Q.owner_of(event, query.lens, people), event.at.isoformat())
    return {
        "period": query.period.as_dict(today), "lens": query.lens, "lenses": list(access.lenses),
        "work": query.work, "days": [d.isoformat() for d in days], "totals": C.figures(counted),
        "rows": [{**row, "days": [per_day[row["key"]][d] for d in days], "last": latest.get(row["key"])}
                 for row in S.rows(db, query.lens, access, people, counted)],
    }
