"""The activity list, its "N new" count, and the villages behind it
(UEP-43b, UEP-78)."""
from __future__ import annotations

from collections.abc import Iterable
from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import jalali
from app.models.workitem import Village
from app.services.activity import counting as C
from app.services.activity import feed as F
from app.services.activity import periods as P
from app.services.activity import query as Q
from app.services.activity.summary import label_of
from app.services.performance.periods import tehran_day

FEED_PAGE = 30
_QUERY_CHUNK = 5000

#: Village id -> its code, its name and the work item of its site.
Villages = dict[int, tuple[str | None, str | None, int]]


def _villages(db: Session, events: Iterable[F.Event]) -> Villages:
    ids = sorted({v for e in events for v in e.village_ids})
    found: Villages = {}
    for at in range(0, len(ids), _QUERY_CHUNK):
        for vid, *rest in db.execute(
                select(Village.id, Village.village_code, Village.village_name, Village.work_item_id)
                .where(Village.id.in_(ids[at:at + _QUERY_CHUNK]))):
            found[vid] = tuple(rest)
    return found


def _letter(event: F.Event) -> str | None:
    return event.letter_no.strip() if F.is_real_letter(event.letter_no) else None


def _shared(members: list[F.Event], lens: str, people: F.Directory) -> str:
    """The one owner of a letter's villages, or how many there are."""
    names = {Q.owner_of(e, lens, people) for e in members}
    return label_of(lens, names.pop()) if len(names) == 1 else f"{len(names)} {lens}s"


def _item(members: list[F.Event], people: F.Directory, villages: Villages) -> dict:
    latest = members[0]
    ids = dict.fromkeys(v for e in reversed(members) for v in e.village_ids)
    return {
        "key": latest.key, "type": latest.type, "authority": latest.authority, "at": latest.at.isoformat(),
        "site_code": latest.site_code, "work_item_id": latest.work_item_id, "letter": _letter(latest),
        "contractor": _shared(members, Q.LENS_CONTRACTOR, people),
        "province": _shared(members, Q.LENS_PROVINCE, people),
        "by": people.name(latest.coordinator_user_id),
        "villages": [{"id": v, "code": villages[v][0], "work_item_id": villages[v][2]} for v in ids],
    }


def activity(db: Session, user, query: Q.Query, before: str | None = None) -> dict:
    """The newest 30 activities (older than ``before``), and what the whole
    list holds. ``latest_key`` is where "N new" starts counting, also for a
    period with nothing in it yet."""
    access, query = Q.allowed(db, user, query)
    people = F.Directory(db)
    events = C.chosen(Q.period_events(db, people, access, query.period), query, people)
    items = F.letters(events)
    older = [m for m in items if before is None or m[0].key < before]
    page = older[:FEED_PAGE]
    villages = _villages(db, (e for members in page for e in members))
    return {
        "items": [_item(members, people, villages) for members in page],
        "latest_key": items[0][0].key if items else F.key_of("", 0, Q.tehran_start(query.period.start)),
        "has_more": len(older) > FEED_PAGE, "total": len(items), "counts": C.figures(C.owners(events)),
    }


def newer(db: Session, user, query: Q.Query, since: str) -> dict:
    """How many activities are newer than ``since``. Reads only the days
    since, inside the period."""
    access, query = Q.allowed(db, user, query)
    people = F.Directory(db)
    start = max(tehran_day(F.key_time(since)), query.period.counted_from)
    today = P.tehran_now().date()
    events = Q.events_in(db, people, access, start, today + timedelta(days=1))
    items = F.letters(C.chosen(events, query, people))
    return {"count": sum(members[0].key > since for members in items)}


def _village_row(event: F.Event, village: int | None, people: F.Directory, villages: Villages) -> dict:
    at = event.at.astimezone(jalali.TEHRAN)
    code, name = villages[village][:2] if village else (None, None)
    return {
        "date": at.date(), "time": f"{at:%H:%M}", "type": event.type, "authority": event.authority,
        "village_id": code, "village_name": name, "site_id": event.site_code, "letter": _letter(event),
        **{lens: label_of(lens, Q.owner_of(event, lens, people)) for lens in Q.LENSES},
    }


def village_rows(db: Session, events: list[F.Event], people: F.Directory) -> list[dict]:
    """One row per village and activity, newest first. A drive test of a site
    with no village keeps its row."""
    villages = _villages(db, events)
    return [_village_row(e, v, people, villages) for e in events for v in (e.village_ids or (None,))]
