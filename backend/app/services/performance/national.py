"""Status › Against national: everybody on one measure, beside the country
(UEP-76).

Every rate is a tile's share (:func:`status.share`), so the whole country's
bar is the total above it: on air = sites on air of all sites, drive test =
sites done of the on-air sites, ICT, CRA and both = villages of the
drive-tested villages. ``/kpi/area`` and :data:`definitions.RATES`, which
Home reads, keep their own basis (villages).
"""
from __future__ import annotations

from collections import defaultdict

from sqlalchemy.orm import Session

from app.services.performance import definitions as D
from app.services.performance import facts as F
from app.services.performance import groupings as G
from app.services.performance import status as S
from app.services.performance.ownership import UNATTRIBUTED

#: The measures, keyed as ``?measure=`` has always named them, to the chain
#: step each one is.
MEASURES = {"onair": "on_air", "dt": "dt_done", "ict": "ict_approved",
            "cra": "cra_approved", "full": "both_approved"}


def _measures(villages: list[F.VillageNow], own: bool) -> dict[str, dict]:
    """``{measure: {unit, count, of, pct}}`` of one group of villages."""
    counts = S.stage_counts(villages, own)
    bases = {key: base for key, base, _ in S.chain_steps(own)}
    return {
        measure: S.share(counts, step, bases[step])
        for measure, step in MEASURES.items() if step in bases
    }


def payload(db: Session, user, scope_text: str | None, group_by: str) -> dict:
    """One row per member of ``group_by`` in the scope. ``national`` is None
    for a contractor, who is shown no figure of another company (UEP-37)."""
    G.require(user, group_by)
    s = S.build(db, user, scope_text)
    tag = G.tagger(db)
    members: dict[str, list[F.VillageNow]] = defaultdict(list)
    for v in s.villages:
        members[tag(v.site.province_fa, v.site.contractor)[group_by]].append(v)
    rows = [
        {"key": key, "label": G.label(group_by, key), "named": key != UNATTRIBUTED,
         "measures": _measures(villages, s.own)}
        for key, villages in members.items()
    ]
    return {
        "as_of": s.today.isoformat(),
        "group_by": group_by,
        "national": None if s.country is None else _measures(s.country, own=False),
        "rows": sorted(rows, key=lambda r: r["label"].casefold()),
        "low_sample_threshold": D.LOW_SAMPLE_DT_DONE,
    }
