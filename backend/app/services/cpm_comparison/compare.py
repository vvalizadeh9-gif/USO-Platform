"""Two CPM sheets, and what differs between them. No database here.

A site that got its real ID, or another type, is one site that changed, not one
that went and one that came; the same for a village that moved to another site.
"""
from __future__ import annotations

from collections import Counter, defaultdict
from collections.abc import Callable, Hashable, Iterator
from dataclasses import dataclass, field

from app.models.cpm_comparison import ADDED, MOVED, REMOVED, SITE, TYPE, VALUE, VILLAGE
from app.services import cpm_columns as C
from app.services.cpm_comparison.sheet import CpmSheet, Place, SiteKey, VillageKey

_KIND_ORDER = {kind: at for at, kind in enumerate((ADDED, TYPE, MOVED, REMOVED, VALUE))}


@dataclass(slots=True)
class Change:
    entity: str
    kind: str
    place: Place
    field: str | None = None
    old: str | None = None
    new: str | None = None
    note: str | None = None
    #: The place in the file before, where it had one.
    was: Place | None = None


@dataclass(slots=True)
class Total:
    before: int = 0
    added: int = 0
    removed: int = 0
    moved_in: int = 0
    moved_out: int = 0
    now: int = 0


@dataclass(slots=True)
class Difference:
    #: (entity, type, province) -> its numbers
    totals: dict[tuple[str, str, str | None], Total] = field(default_factory=lambda: defaultdict(Total))
    changes: list[Change] = field(default_factory=list)


@dataclass(slots=True)
class _Pairs:
    """The places of both files, side by side."""

    both: list[tuple[Place, Place]] = field(default_factory=list)
    gone: dict[Hashable, Place] = field(default_factory=dict)
    came: dict[Hashable, Place] = field(default_factory=dict)

    def match(self, same: Callable[[Place], Hashable | None]) -> list[tuple[Place, Place]]:
        """Pair what went with what came where ``same`` agrees, each once."""
        waiting: dict[Hashable, list[Hashable]] = defaultdict(list)
        for key, place in self.came.items():
            waiting[same(place)].append(key)
        found = []
        for key, place in list(self.gone.items()):
            about = same(place)
            if about is not None and waiting.get(about):
                found.append((self.gone.pop(key), self.came.pop(waiting[about].pop(0))))
        self.both += found
        return found


def _pair(old: dict, new: dict) -> _Pairs:
    return _Pairs(
        both=[(place, new[key]) for key, place in old.items() if key in new],
        gone={key: place for key, place in old.items() if key not in new},
        came={key: place for key, place in new.items() if key not in old},
    )


def _pair_villages(old: dict[VillageKey, Place], new: dict[VillageKey, Place]) -> tuple[_Pairs, list]:
    pairs = _pair(old, new)
    pairs.match(lambda p: (p.site_code, p.village_code))  # its site took another type
    return pairs, pairs.match(lambda p: p.village_code)


def _pair_sites(old: dict[SiteKey, Place], new: dict[SiteKey, Place], moved: list) -> tuple[_Pairs, dict[SiteKey, Place]]:
    """``moved``: the villages that moved. A "No Site ID" site is its village:
    where the village went to a new site, that site is the ID it got."""
    pairs = _pair(old, new)
    pairs.match(lambda p: p.site_code)
    went_to = {(a.site_code, a.site_type): b for a, b in moved if C.is_unnumbered(a.site_code)}
    for key, village in went_to.items():
        now = (village.site_code, village.site_type)
        if key in pairs.gone and now in pairs.came:
            pairs.both.append((pairs.gone.pop(key), pairs.came.pop(now)))
    return pairs, went_to


def _count(out: Difference, entity: str, pairs: _Pairs) -> None:
    def of(place: Place) -> Total:
        return out.totals[(entity, place.type, place.province)]

    for place in pairs.gone.values():
        of(place).before += 1
        of(place).removed += 1
    for place in pairs.came.values():
        of(place).added += 1
        of(place).now += 1
    for was, now in pairs.both:
        of(was).before += 1
        of(now).now += 1
        if (was.type, was.province) != (now.type, now.province):
            of(was).moved_out += 1
            of(now).moved_in += 1


def _differs(old: str | None, new: str | None) -> bool:
    return old != new and (C.normalize_persian(old) or "").casefold() != (C.normalize_persian(new) or "").casefold()


def _changed(entity: str, was: Place, now: Place) -> Iterator[Change]:
    if was.type != now.type:
        note = f"Was {was.site_code}" if was.site_code != now.site_code and entity == SITE else None
        yield Change(entity, TYPE, now, old=was.type, new=now.type, note=note, was=was)
    if entity == VILLAGE and was.site_code != now.site_code:
        yield Change(entity, MOVED, now, old=was.site_code, new=now.site_code,
                     note=f"Moved from {was.site_code}", was=was)
    for name, new in now.values.items():
        if _differs(was.values.get(name), new):
            yield Change(entity, VALUE, now, field=name, old=was.values.get(name), new=new, was=was)


def _site_note(code: str, types: Counter) -> str | None:
    return "This site has another type too" if types[code] > 1 else None


def _sorted(changes: list[Change]) -> list[Change]:
    """What came first, then what changed; the lines of one place together."""
    first: dict[tuple, int] = {}
    for c in changes:
        key = (c.entity, c.place.site_code, c.place.site_type, c.place.village_code)
        first[key] = min(first.get(key, 9), _KIND_ORDER[c.kind])
    return sorted(changes, key=lambda c: (
        c.entity, first[(c.entity, c.place.site_code, c.place.site_type, c.place.village_code)],
        c.place.province or "", c.place.site_code, c.place.site_type, c.place.village_code or "", _KIND_ORDER[c.kind],
    ))


def compare(old: CpmSheet | None, new: CpmSheet) -> Difference:
    """What ``new`` changed. Without a file before it, only its size."""
    out = Difference()
    if old is None:
        for entity, places in ((SITE, new.sites), (VILLAGE, new.villages)):
            for place in places.values():
                out.totals[(entity, place.type, place.province)].now += 1
        return out

    villages, moved = _pair_villages(old.villages, new.villages)
    sites, went_to = _pair_sites(old.sites, new.sites, moved)
    types = Counter(code for code, _type in new.sites)
    for entity, pairs in ((SITE, sites), (VILLAGE, villages)):
        _count(out, entity, pairs)
        out.changes += [Change(entity, ADDED, p, note=_site_note(p.site_code, types) if entity == SITE else None)
                        for p in pairs.came.values()]
        for key, place in pairs.gone.items():
            now_in = went_to.get(key) if entity == SITE else None
            out.changes.append(Change(entity, REMOVED, place, was=place,
                                      note=f"Its village is now in {now_in.site_code}" if now_in else None))
        for was, now in pairs.both:
            out.changes += _changed(entity, was, now)
    out.changes = _sorted(out.changes)
    return out
