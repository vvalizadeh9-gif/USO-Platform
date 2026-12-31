"""The Acceptance dashboard (UEP-46): totals per stream, the month series,
where the remaining is, how long it has waited, and the details drill.

Nothing here defines a figure. The universe and its scope are
``AcceptanceAnalytics.rows()`` (the same rows ``/overview`` and ``/sites``
count), the verdicts are ``acceptance_workflow``'s, the month a village
cleared a stream is ``acceptance_plan.approval_period`` and the plans stay in
``GET /acceptance/progress``. This module adds the site count, the
remaining breakdown and the as-of cut.

Rules agreed with Vahid on 9 Dec 2026 (UEP-46 §0):

* **Streams.** ``village`` (Fully accepted: queue bucket ``closed``), ``ict``
  and ``cra`` (that authority's verdict). Every DT-done village is exactly
  one of approved, waiting or rejected in each stream, so the three always
  add up to DT done (``_remaining_split`` for Fully accepted).
* **No answer yet (UEP-123).** ICT / CRA: one state for the reader, whether an
  answer waits to be validated in UEP (``ir``) or none was entered (``nf``);
  the two only differ in the date the wait starts from. Fully
  accepted: waiting for both, ICT approved and waiting for CRA, CRA approved
  and waiting for ICT. Rejected: by ICT, by CRA, by both.
* **Rejection reason.** The category on the authority's case, "Uncategorized"
  when it has none.
* **Sites follow their worst village.** A site is approved only when every
  DT-done village on it is; otherwise rejected beats waiting, and inside a
  state the older wait wins. Each site is counted once, through one
  representative village, so site figures add up the way village ones do.
* **Waiting age.** No answer entered: from the DT date. To validate: from the date
  the case entered its state. Rejected: from the last rejection (same).
  Fully accepted waiting ages from the DT date (how long it has been
  eligible); its rejected from the latest rejection.
* **Past years** rebuild DT done and approved from their dates (undated ones
  are an opening balance, as in ``acceptance_progress``). Waiting and
  rejected cannot be rebuilt (filings have no dated history on the case), so
  the split is today's and the response says so, as on Drive Test (UEP-45).
* **ICT by province, CRA by region (UEP-123).** What is cut by place in the
  ``cra`` stream is cut by CRA region, everything else by province.
* **One selection (UEP-75).** The details panel, its village list and the
  Excel file all read ``select()``, and so do a past year's totals. A past
  year's approved villages are always among those drive-tested by its end, so
  Accepted and Remaining add up to Drive-tested there too.
"""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date
from typing import Callable, Iterable

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import jalali
from app.core.deps import CONTRACTOR
from app.models.acceptance_case import AcceptanceCase, AcceptanceRejectionCategory
from app.models.monthly_plan import STREAM_ACCEPTANCE, STREAM_CRA, STREAM_ICT
from app.models.reference import Contractor, Province
from app.models.workitem import Village
from app.services import acceptance_plan
from app.services import acceptance_workflow as flow
from app.services.acceptance_analytics import APPROVED, REJECTED, AcceptanceAnalytics
from app.services.cpm_columns import cpm_label
from app.services.cra_regions import region_by_province
from app.services.data_date import cpm_imported_at
from app.services.dt_dashboard import FIRST_YEAR, contractor_options, year_end

Period = tuple[int, int]

STREAMS: dict[str, str] = {"village": STREAM_ACCEPTANCE, "ict": STREAM_ICT, "cra": STREAM_CRA}

OK, WAITING, REJ = "ok", "wt", "rj"
STATE_LABELS = {OK: "Approved", WAITING: "No answer yet", REJ: "Rejected"}

#: Sub-states, mildest first inside each state (the order a site's worst
#: village is picked by, and the order the rows read).
SUB_LABELS: dict[str, str] = {
    "ok": "Approved",
    "ir": "No answer yet",
    "nf": "No answer yet",
    "w_cra": "No answer from CRA",
    "w_ict": "No answer from ICT",
    "w_both": "No answer from either",
    "r_one": "Rejected",
    "r_cra": "Rejected by CRA",
    "r_ict": "Rejected by ICT",
    "r_both": "Rejected by both",
}
_SUB_RANK = {key: i for i, key in enumerate(SUB_LABELS)}
_STATE_RANK = {OK: 0, WAITING: 1, REJ: 2}

UNCATEGORIZED = "Uncategorized"
NO_REGION = "No region"

#: Age bands: (upper bound in days, key, label).
AGE_BANDS: tuple[tuple[int | None, str, str], ...] = (
    (14, "le_2w", "≤ 2 wk"),
    (28, "w2_4", "2–4 wk"),
    (61, "m1_2", "1–2 mo"),
    (91, "m2_3", "2–3 mo"),
    (183, "m3_6", "3–6 mo"),
    (None, "gt_6m", "> 6 mo"),
)
NO_DATE, NO_DATE_LABEL = "no_date", "No start date"
AGE_LABELS = {**{key: label for _, key, label in AGE_BANDS}, NO_DATE: NO_DATE_LABEL}

#: Panel sections whose rows keep this order instead of largest first.
_FIXED_LABELS: dict[str, dict[str, str]] = {
    "state": STATE_LABELS, "sub": SUB_LABELS, "age": AGE_LABELS,
}

ROOTS = ("dtdone", "approved", "remaining", "waiting", "rejected")
#: The roots a year cut can be rebuilt for (waiting and rejected are today's).
DATED_ROOTS = ("dtdone", "approved", "remaining")
DRILL_KEYS = ("state", "sub", "reason", "province", "region", "contractor", "cat", "age")


# ------------------------------------------------------------------ counting
@dataclass
class Tally:
    """Villages, and the sites whose representative village is among them."""

    sites: int = 0
    villages: int = 0

    def add(self, rep: bool) -> None:
        self.villages += 1
        self.sites += int(rep)

    def plus(self, other: "Tally") -> "Tally":
        return Tally(self.sites + other.sites, self.villages + other.villages)

    def minus(self, other: "Tally") -> "Tally":
        return Tally(self.sites - other.sites, self.villages - other.villages)

    def as_dict(self) -> dict[str, int]:
        return {"sites": self.sites, "villages": self.villages}


@dataclass
class _Buckets:
    by: dict = field(default_factory=lambda: defaultdict(Tally))

    def add(self, key, rep: bool) -> None:
        self.by[key].add(rep)

    def get(self, key) -> Tally:
        return self.by.get(key, Tally())


@dataclass(frozen=True)
class Status:
    """One DT-done village's place in one stream."""

    state: str
    sub: str
    reason: str | None
    since: date | None

    def severity(self) -> tuple:
        # Older waits are worse: a missing date sorts as the oldest.
        age = -(self.since.toordinal() if self.since else 0)
        return (_STATE_RANK[self.state], _SUB_RANK[self.sub], age)


@dataclass(frozen=True)
class Selection:
    """Which DT-done villages a figure is about, before the panel's filters.

    ``year`` cuts a past year at its end; ``period`` keeps the approvals (or,
    for ``dtdone``, the drive tests) of one Shamsi month. Both are optional and ``period`` wins.
    """

    stream: str
    root: str
    year: int | None = None
    period: Period | None = None
    filters: tuple[tuple[str, str], ...] = ()


@dataclass(frozen=True)
class Selected:
    """Rows of ``AcceptanceDashboard.done`` by index, and who stands for a site."""

    rows: list[int]
    reps: list[bool]

    def tally(self) -> Tally:
        return _tally(self.rows, self.reps)


@dataclass(frozen=True)
class _Dates:
    """One village's months in one stream (None = not there, or no date)."""

    dt: Period | None
    approved: bool
    ok: Period | None


@dataclass(frozen=True)
class _Case:
    state: str
    since: date | None
    reason: str | None


def age_band(since: date | None, today: date) -> str:
    if since is None:
        return NO_DATE
    days = (today - since).days
    return next(key for bound, key, _ in AGE_BANDS if bound is None or days <= bound)


def authority_status(row, authority: str, cases: dict) -> Status:
    """ICT / CRA tab: the authority's verdict, split per §0."""
    verdict = getattr(row.unit, authority.lower())
    case = cases.get((row.unit.village_id, authority))
    if verdict == APPROVED:
        return Status(OK, "ok", None, None)
    if verdict == REJECTED:
        since = case.since if case and case.state == "rejected" else None
        reason = (case.reason if case and case.state == "rejected" else None) or UNCATEGORIZED
        return Status(REJ, "r_one", reason, since)
    status = getattr(row.unit, f"{authority.lower()}_status")
    if status == flow.STATUS_PENDING:
        return Status(WAITING, "ir", None, case.since if case else None)
    return Status(WAITING, "nf", None, row.work_item.dt_date_gregorian)


def village_status(row, cases: dict) -> Status:
    """Fully accepted tab: the queue bucket and both verdicts, per §2."""
    unit = row.unit
    if unit.bucket == flow.BUCKET_CLOSED:
        return Status(OK, "ok", None, None)
    ict_no, cra_no = unit.ict == REJECTED, unit.cra == REJECTED
    if ict_no or cra_no:
        sub = "r_both" if ict_no and cra_no else "r_ict" if ict_no else "r_cra"
        dates = [
            c.since for a, refused in (("ICT", ict_no), ("CRA", cra_no))
            if refused and (c := cases.get((unit.village_id, a))) and c.since
        ]
        return Status(REJ, sub, None, max(dates) if dates else None)
    sub = "w_cra" if unit.ict == APPROVED else "w_ict" if unit.cra == APPROVED else "w_both"
    return Status(WAITING, sub, None, row.work_item.dt_date_gregorian)


# ------------------------------------------------------------------ service
class AcceptanceDashboard:
    """The dashboard's figures for one caller, place and contractor.

    ``province_ids``: one province, or the provinces of one CRA region.
    """

    def __init__(self, db: Session, user, province_ids: set[int] | None = None,
                 contractor_id: int | None = None) -> None:
        self._db = db
        self._user = user
        self.province_ids = province_ids
        self.is_contractor = user.role.name == CONTRACTOR
        self.contractor_id = None if self.is_contractor else contractor_id
        self._analytics = AcceptanceAnalytics(
            db, user,
            province_ids=province_ids,
            contractor_id=self.contractor_id,
        )
        self._today = jalali.tehran_today()
        self._loaded = False
        self._approvals: dict[tuple[int, str], tuple[bool, Period | None]] = {}

    # ---- loading
    def _load(self) -> None:
        if self._loaded:
            return
        rows = self._analytics.rows()
        self.onair = [r for r in rows if r.onair]
        self.done = [r for r in rows if r.dt_done]
        cases = self._cases([r.unit.village_id for r in self.done])
        self.status: dict[str, list[Status]] = {
            "village": [village_status(r, cases) for r in self.done],
            "ict": [authority_status(r, "ICT", cases) for r in self.done],
            "cra": [authority_status(r, "CRA", cases) for r in self.done],
        }
        self.rep = {k: self._representatives(v) for k, v in self.status.items()}
        self._regions = region_by_province(self._db)
        self._cpm = self._cpm_status([r.unit.village_id for r in self.done])
        self._loaded = True

    def _cpm_status(self, village_ids: list[int]) -> dict[tuple[int, str], str]:
        """CPM's ICT / CRA Status cell per village, as a category label."""
        out: dict[tuple[int, str], str] = {}
        for start in range(0, len(village_ids), 5000):
            chunk = village_ids[start : start + 5000]
            for vid, ict, cra in self._db.execute(
                select(Village.id, Village.cpm_ict_status, Village.cpm_cra_status)
                .where(Village.id.in_(chunk))
            ):
                for authority, text in (("ICT", ict), ("CRA", cra)):
                    if text:
                        out[(vid, authority)] = cpm_label(text)
        return out

    def _cases(self, village_ids: list[int]) -> dict[tuple[int, str], _Case]:
        out: dict[tuple[int, str], _Case] = {}
        for start in range(0, len(village_ids), 5000):
            chunk = village_ids[start : start + 5000]
            rows = self._db.execute(
                select(AcceptanceCase.village_id, AcceptanceCase.authority, AcceptanceCase.state,
                       AcceptanceCase.state_since, AcceptanceRejectionCategory.label)
                .outerjoin(AcceptanceRejectionCategory,
                           AcceptanceCase.category_id == AcceptanceRejectionCategory.id)
                .where(AcceptanceCase.village_id.in_(chunk))
            )
            for vid, authority, state, since, label in rows:
                out[(vid, authority)] = _Case(state, since, label)
        return out

    def _representatives(self, statuses: list[Status]) -> list[bool]:
        """Which DT-done row stands for its site: its worst village (§0.3)."""
        worst: dict[tuple, int] = {}
        for i, (row, st) in enumerate(zip(self.done, statuses, strict=True)):
            key = _site(row)
            j = worst.get(key)
            if j is None or st.severity() > statuses[j].severity():
                worst[key] = i
        flags = [False] * len(statuses)
        for i in worst.values():
            flags[i] = True
        return flags

    # ---- summary
    def summary(self, year: int | None) -> dict:
        self._load()
        cur_year, cur_month = jalali.current_shamsi_period()
        end = self._cut(year)
        return {
            "year": year,
            "as_of_today": end is None,
            "status_today_only": end is not None,
            "today": {
                "year": cur_year,
                "month": cur_month,
                "day": jalali.to_shamsi_date(self._today)[2],
                "days_in_month": jalali.days_in_month(cur_year, cur_month),
            },
            "totals": self.totals(end),
            "periods": self.series(year),
            "remaining": {k: self.remaining(k) for k in STREAMS},
            "plans_available": self.province_ids is None,
            "data_from": cpm_imported_at(self._db),
        }

    def totals(self, end: date | None) -> dict:
        on_air = _distinct_sites(self.onair)
        streams = {}
        for key in STREAMS:
            today = _Buckets()
            for rep, st in zip(self.rep[key], self.status[key], strict=True):
                today.add(st.state, rep)
            if end is None:
                dt, approved = _sum(today, OK, WAITING, REJ), today.get(OK)
            else:
                dt, approved = self._as_of(key, end)
            streams[key] = {
                "dt_done": dt.as_dict(),
                "approved": approved.as_dict(),
                "remaining": dt.minus(approved).as_dict(),
                "waiting": today.get(WAITING).as_dict(),
                "rejected": today.get(REJ).as_dict(),
            }
        return {
            "on_air": on_air.as_dict(),
            "dt_done_today": _distinct_sites(self.done).as_dict(),
            "streams": streams,
        }

    @staticmethod
    def _cut(year: int | None) -> date | None:
        """The end of a past year; None when the figures are today's."""
        current, _ = jalali.current_shamsi_period()
        return None if year is None or year >= current else year_end(year)

    def _as_of(self, key: str, end: date) -> tuple[Tally, Tally]:
        cut = jalali.to_shamsi(end)
        return (self._selected_by(key, "dtdone", cut).tally(),
                self._selected_by(key, "approved", cut).tally())

    # ---- series
    def _approval(self, row, stream: str) -> tuple[bool, Period | None]:
        """Whether this village cleared the stream, and in which month.

        Worked out once: the series asks several times about thousands of
        villages, and the answer reads every requested technology.
        """
        key = (row.unit.village_id, stream)
        if key not in self._approvals:
            approved = acceptance_plan.is_approved(row.village, stream)
            period = acceptance_plan.approval_period(row.village, stream) if approved else None
            self._approvals[key] = (approved, period)
        return self._approvals[key]

    def _placed(self, key: str, stream: str) -> tuple[_Buckets, _Buckets]:
        """DT done and approved per month (None = undated, an opening balance).

        A village sits in its own month; a site in the month of its last
        village (the month it finished), and is approved only once every
        DT-done village on it is (worst village).
        """
        dt_by, ok_by = _Buckets(), _Buckets()
        site_dt: dict[tuple, Period | None] = {}
        site_ok: dict[tuple, Period | None] = {}
        site_all_ok: dict[tuple, bool] = defaultdict(lambda: True)
        rows = list(zip(self.done, self.status[key], strict=True))
        for row, _ in rows:
            s = _site(row)
            dt = _month(row.work_item.dt_date_gregorian)
            site_dt[s] = _later(site_dt.get(s), dt)
            approved, period = self._approval(row, stream)
            site_all_ok[s] = site_all_ok[s] and approved
            if approved:
                site_ok[s] = _later(site_ok.get(s), period)
        seen: set[tuple] = set()
        for row, _ in rows:
            s = _site(row)
            first = s not in seen
            seen.add(s)
            dt_by.by[_month(row.work_item.dt_date_gregorian)].villages += 1
            if first:
                dt_by.by[site_dt[s]].sites += 1
            approved, period = self._approval(row, stream)
            if approved:
                ok_by.by[period].villages += 1
                if first and site_all_ok[s]:
                    ok_by.by[site_ok.get(s)].sites += 1
        return dt_by, ok_by

    def series(self, year: int | None) -> list[dict]:
        current = jalali.current_shamsi_period()
        if year is None:
            columns = [(y, [(y, m) for m in range(1, 13)]) for y in range(FIRST_YEAR, current[0] + 1)]
        else:
            columns = [((year, m), [(year, m)]) for m in range(1, 13)]
        placed = {k: self._placed(k, s) for k, s in STREAMS.items()}
        first = columns[0][1][0]
        dt0 = _before(placed["village"][0], first)
        cum_dt = dt0
        cum_ok = {k: _before(placed[k][1], first) for k in STREAMS}
        out = []
        for col, periods in columns:
            live = [p for p in periods if p <= current]
            dt = _total(placed["village"][0], live)
            ok = {k: _total(placed[k][1], live) for k in STREAMS}
            cum_dt = cum_dt.plus(dt)
            cum_ok = {k: cum_ok[k].plus(ok[k]) for k in STREAMS}
            is_year = isinstance(col, int)
            out.append({
                "year": col if is_year else col[0],
                "month": None if is_year else col[1],
                "label": str(col) if is_year else f"{jalali.month_name_en(col[1])} {col[0]}",
                "future": periods[0] > current,
                "is_open": current in periods,
                "dt_done": dt.as_dict(),
                "cum_dt_done": cum_dt.as_dict(),
                "approved": {k: v.as_dict() for k, v in ok.items()},
                "cum_approved": {k: v.as_dict() for k, v in cum_ok.items()},
            })
        return out

    # ---- where the remaining is (today)
    def remaining(self, key: str) -> dict:
        subs, reasons, ages, holders = _Buckets(), _Buckets(), _Buckets(), _Buckets()
        by = self._holder_key(key)
        holder_of = self._getters(key)[by] if by else None
        for i, (rep, st) in enumerate(zip(self.rep[key], self.status[key], strict=True)):
            if st.state == OK:
                continue
            band = age_band(st.since, self._today)
            keys = [st.state, st.sub] + ([f"reason:{st.reason}"] if st.reason else [])
            # A rejected village's category, as "Why rejected" lists it. Only
            # rejected: CPM can use one label for a waiting village as well.
            if st.state == REJ and key != "village":
                keys.append(f"cat:{self.category(key, i)}")
            if st.state == WAITING and holder_of:
                holders.add(holder_of(i), rep)
                keys.append(f"wt:{_key(holder_of(i))}")
            subs.add(st.state, rep)
            subs.add(st.sub, rep)
            if st.reason:
                reasons.add(st.reason, rep)
            for k in keys:
                ages.add((band, k), rep)
        return {
            "rows": self._rows(key, subs, reasons),
            "by_authority": self._by_authority() if key == "village" else None,
            "waiting_by": self._ranked(by, holders) if by else None,
            "ages": [
                {"key": band, "label": label,
                 "counts": {k: t.as_dict() for (b, k), t in ages.by.items() if b == band}}
                for band, label in AGE_LABELS.items()
            ],
        }

    def _holder_key(self, stream: str) -> str | None:
        """What an authority's open answers are listed by: the contractor, or
        the place when the page already shows one contractor."""
        if stream == "village":
            return None
        if self.is_contractor or self.contractor_id is not None:
            return _place(stream)
        return "contractor"

    def _ranked(self, key: str, holders: _Buckets) -> dict:
        labels = self._labels(key, list(holders.by))
        rows = [{"key": _key(k), "label": labels.get(k, "—"), **t.as_dict()} for k, t in holders.by.items()]
        rows.sort(key=lambda r: (-r["villages"], r["label"]))
        return {"key": key, "rows": rows}

    def _by_authority(self) -> dict:
        """UEP-70: what is left, once for ICT and once for CRA, by that
        authority's own category (CPM's status cell first, else UEP's reason).
        Approved villages are left out."""
        out = {}
        for key in ("ict", "cra"):
            groups: dict[str, _Buckets] = {WAITING: _Buckets(), REJ: _Buckets()}
            for i, (rep, st) in enumerate(zip(self.rep[key], self.status[key], strict=True)):
                if st.state != OK:
                    groups[st.state].add(self.category(key, i), rep)
            rows = []
            for state in (WAITING, REJ):
                ranked = sorted(groups[state].by.items(), key=lambda kv: (-kv[1].villages, kv[0]))
                total = Tally()
                for _, t in ranked:
                    total = total.plus(t)
                rows.append({"key": state, "label": STATE_LABELS[state], "group": state, "level": "grp", **total.as_dict()})
                rows += [{"key": f"cat:{label}", "label": label, "group": state, "level": "sub", **t.as_dict()}
                         for label, t in ranked]
            out[key] = rows
        return out

    @staticmethod
    def _rows(key: str, subs: _Buckets, reasons: _Buckets) -> list[dict]:
        def row(k: str, label: str, group: str, level: str, tally: Tally) -> dict:
            return {"key": k, "label": label, "group": group, "level": level, **tally.as_dict()}

        if key == "village":
            waiting = [row(k, SUB_LABELS[k], WAITING, "sub", subs.get(k)) for k in ("w_both", "w_cra", "w_ict")]
            rejected = [row(k, SUB_LABELS[k], REJ, "sub", subs.get(k)) for k in ("r_ict", "r_cra", "r_both")]
        else:
            waiting = [row(k, SUB_LABELS[k], WAITING, "sub", subs.get(k)) for k in ("nf", "ir")]
            ranked = sorted(reasons.by.items(), key=lambda kv: (-kv[1].villages, kv[0]))
            rejected = [row(f"reason:{r}", r, REJ, "sub", t) for r, t in ranked]
        return [
            row(WAITING, STATE_LABELS[WAITING], WAITING, "grp", subs.get(WAITING)), *waiting,
            row(REJ, "Rejected", REJ, "grp", subs.get(REJ)), *rejected,
        ]

    # ---- one selection: the panel, its village list and the Excel file
    def select(self, selection: Selection) -> Selected:
        """The villages of one figure, narrowed by the panel's filters."""
        base = self._base(selection)
        return Selected(self._narrow(selection.stream, base.rows, selection.filters), base.reps)

    def _base(self, selection: Selection) -> Selected:
        self._load()
        stream, root = selection.stream, selection.root
        if selection.period is not None:
            within = self._tested_in if root == "dtdone" else self._approved_in
            return within(stream, selection.period)
        end = self._cut(selection.year)
        if end is not None and root in DATED_ROOTS:
            return self._selected_by(stream, root, jalali.to_shamsi(end))
        statuses = self.status[stream]
        rows = [i for i, st in enumerate(statuses) if _in_root(root, st)]
        return Selected(rows, self.rep[stream])

    def _narrow(self, stream: str, rows: list[int], filters: Iterable[tuple[str, str]]) -> list[int]:
        get = self._getters(stream)
        wanted = [(get[key], value) for key, value in filters]
        return [i for i in rows if all(_key(getter(i)) == value for getter, value in wanted)]

    def _approved_in(self, stream: str, period: Period) -> Selected:
        """One month's approvals: villages in their own month, a site in the
        month its last village was approved (the chart's rule)."""
        dates = self._dates(stream)
        rows = [i for i, d in enumerate(dates) if d.approved and d.ok == period]
        sites = {
            site for site, own in self._by_site().items()
            if all(dates[i].approved for i in own) and _latest(dates[i].ok for i in own) == period
        }
        return self._stand_for(stream, rows, sites)

    def _tested_in(self, stream: str, period: Period) -> Selected:
        """One month's drive tests, a site in the month of its last village."""
        dates = self._dates(stream)
        sites = {site for site, own in self._by_site().items() if _latest(dates[i].dt for i in own) == period}
        return self._stand_for(stream, [i for i, d in enumerate(dates) if d.dt == period], sites)

    def _selected_by(self, stream: str, root: str, cut: Period) -> Selected:
        """A root as it stood at the end of *cut*; undated counts as before."""
        dates = self._dates(stream)
        wants_ok = {"approved": True, "remaining": False}.get(root)

        def tested(i: int) -> bool:
            return _by(dates[i].dt, cut)

        def accepted(i: int) -> bool:
            return dates[i].approved and _by(dates[i].ok, cut)

        rows = [i for i in range(len(dates))
                if tested(i) and (wants_ok is None or accepted(i) == wants_ok)]
        sites = {
            site for site, own in self._by_site().items()
            if all(map(tested, own)) and (wants_ok is None or all(map(accepted, own)) == wants_ok)
        }
        return self._stand_for(stream, rows, sites)

    def _dates(self, stream: str) -> list[_Dates]:
        name = STREAMS[stream]
        return [
            _Dates(_month(row.work_item.dt_date_gregorian),
                   acceptance_plan.is_approved(row.village, name),
                   acceptance_plan.approval_period(row.village, name))
            for row in self.done
        ]

    def _by_site(self) -> dict[tuple, list[int]]:
        sites: dict[tuple, list[int]] = defaultdict(list)
        for i, row in enumerate(self.done):
            sites[_site(row)].append(i)
        return sites

    def _stand_for(self, stream: str, rows: list[int], sites: set[tuple]) -> Selected:
        """Count each of *sites* once, through its worst village in *rows*."""
        worst: dict[tuple, int] = {}
        for i in rows:
            site = _site(self.done[i])
            if site in sites and (site not in worst or self._severity(stream, i)
                                  > self._severity(stream, worst[site])):
                worst[site] = i
        chosen = set(worst.values())
        return Selected(rows, [i in chosen for i in range(len(self.done))])

    def _severity(self, stream: str, i: int) -> tuple:
        return self.status[stream][i].severity()

    # ---- the details panel
    def drill(self, selection: Selection) -> dict:
        base = self._base(selection)
        stream, filters = selection.stream, selection.filters
        parent = self._narrow(stream, base.rows, filters[:-1])
        subset = Selected(self._narrow(stream, parent, filters[-1:]), base.reps)
        return {
            "root": selection.root,
            "stream": stream,
            "count": subset.tally().as_dict(),
            "parent": _tally(parent, base.reps).as_dict(),
            "sections": self._sections(stream, subset, {k for k, _ in filters}),
        }

    def _getters(self, stream: str) -> dict[str, Callable[[int], object]]:
        st = self.status[stream]
        return {
            "state": lambda i: st[i].state,
            "sub": lambda i: st[i].sub,
            "reason": lambda i: st[i].reason,
            "cat": lambda i: self.category(stream, i),
            "age": lambda i: age_band(st[i].since, self._today),
            "province": lambda i: self.done[i].province_id,
            "region": lambda i: self._regions.get(self.done[i].province_id),
            "contractor": lambda i: self.done[i].work_item.dt_sc_contractor_id,
        }

    def category(self, stream: str, i: int) -> str | None:
        """UEP-70: the ICT or CRA category of a done village (the by-authority lists' rows)."""
        if stream not in ("ict", "cra"):
            return None
        st = self.status[stream][i]
        return (self._cpm.get((self.done[i].unit.village_id, stream.upper()))
                or st.reason or SUB_LABELS[st.sub])

    def _sections(self, stream: str, chosen: Selected, used: set[str]) -> list[dict]:
        found = [self.status[stream][i] for i in chosen.rows]
        states, subs = {st.state for st in found}, {st.sub for st in found}
        left = bool(states) and OK not in states  # nothing here is accepted
        both = stream == "village"
        specs: list[tuple[str, str]] = []
        if "state" not in used and len(states) > 1 and not (both and left):
            specs.append(("state", "By status"))
        if both and left and "sub" not in used and len(subs) > 1:
            specs.append(("sub", "Where it is stuck"))
        # The category the "Why rejected" card and the file name it by.
        if states == {REJ} and not both and not used & {"cat", "reason"}:
            specs.append(("cat", "By reason"))
        if left and "age" not in used:
            specs.append(("age", "How long it has waited"))
        place = _place(stream)
        if place not in used:
            specs.append((place, "By CRA region" if place == "region" else "By province"))
        if "contractor" not in used and not self.is_contractor:
            specs.append(("contractor", "By contractor"))
        return [self._section(stream, chosen, k, title) for k, title in specs]

    def _section(self, stream: str, chosen: Selected, key: str, title: str) -> dict:
        getter = self._getters(stream)[key]
        buckets = _Buckets()
        for i in chosen.rows:
            buckets.add(getter(i), chosen.reps[i])
        labels = self._labels(key, list(buckets.by))
        rows = [{"key": _key(k), "label": labels.get(k, "—"), **t.as_dict()} for k, t in buckets.by.items()]
        if key in _FIXED_LABELS:
            order = list(_FIXED_LABELS[key])
            rows.sort(key=lambda r: order.index(r["key"]))
        else:
            rows.sort(key=lambda r: (-r["villages"], r["label"]))
        return {"key": key, "title": title, "drillable": True, "rows": rows}

    def _labels(self, key: str, values: list) -> dict:
        if key in _FIXED_LABELS:
            return _FIXED_LABELS[key]
        if key in ("cat", "reason"):
            return {v: v or UNCATEGORIZED for v in values}
        if key == "region":
            return {v: v or NO_REGION for v in values}
        model = Province if key == "province" else Contractor
        wanted = [v for v in values if v is not None]
        names = dict(self._db.execute(select(model.id, model.name).where(model.id.in_(wanted))).all()) if wanted else {}
        return {None: "No contractor" if key == "contractor" else "—", **names}

    def contractor_options(self) -> list[dict]:
        return contractor_options(self._db, self._user, dt_only=False)


# ------------------------------------------------------------------ helpers
def _place(stream: str) -> str:
    """ICT answers by province, CRA by region (UEP-123)."""
    return "region" if stream == "cra" else "province"


def _site(row) -> tuple:
    return (row.site_id, row.site_code)


def _distinct_sites(rows: Iterable) -> Tally:
    rows = list(rows)
    return Tally(len({_site(r) for r in rows}), len(rows))


def _month(d: date | None) -> Period | None:
    return jalali.to_shamsi(d) if d is not None else None


def _later(a: Period | None, b: Period | None) -> Period | None:
    if a is None:
        return b
    return a if b is None else max(a, b)


def _sum(b: _Buckets, *keys) -> Tally:
    total = Tally()
    for k in keys:
        total = total.plus(b.get(k))
    return total


def _before(b: _Buckets, first: Period) -> Tally:
    """Undated, and everything placed before *first*: the opening balance."""
    return _sum(b, *(k for k in b.by if k is None or k < first))


def _by(month: Period | None, cut: Period) -> bool:
    """Whether something had happened by *cut*; undated counts as before."""
    return month is None or month <= cut


def _latest(months: Iterable[Period | None]) -> Period | None:
    return max((m for m in months if m is not None), default=None)


def _total(b: _Buckets, periods: list[Period]) -> Tally:
    return _sum(b, *periods)


def _tally(idx: list[int], reps: list[bool]) -> Tally:
    total = Tally()
    for i in idx:
        total.add(reps[i])
    return total


def _key(value: object) -> str:
    return "" if value is None else str(value)


def _in_root(root: str, st: Status) -> bool:
    return {
        "dtdone": True,
        "approved": st.state == OK,
        "remaining": st.state != OK,
        "waiting": st.state == WAITING,
        "rejected": st.state == REJ,
    }[root]

