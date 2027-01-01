# Roles Performance API

All routes are read-only, under `/api/v1/kpi`, and each one runs
`require_kpi_access` and `resolve_scope` (`services/kpi.py`). Response
models are in `app/schemas/roles_performance.py`. ARCHITECTURE.md section 5b
has the definitions behind every number.

## Contract rules

* A Shamsi month is `{year, month, label_fa}`. `label_fa` is the Persian name
  with Persian digits (`مهر ۱۴۰۵`).
* Every Month count carries `now`, `ref`, `delta`, `lower_is_better`,
  `recorded` and `ref_recorded`. The screen reads `now` only; the comparison
  is kept for the export.
* A value that was not recorded (approvals, full config and the problematic
  flows before Mehr 1405) is `null` with `recorded: false`. It is never `0`.
* Asking for a scope the caller may not see is a **403**, never an empty
  result.

## Who may call what

| Route | PM | Viewer | RM / Coordinator / Contractor | Admin |
|---|---|---|---|---|
| `GET /month`, `/month.xlsx` | yes | yes | 403 | 403 |
| `GET /area`, `/area.xlsx` | any scope | any scope | own scope only | 403 |
| `GET /lenses` | every option | every option | own only | 403 |
| mapping and link writes | yes | **403** | 403 | 403 |

`/performance`, `/performance.xlsx`, `/compare` and `/compare.xlsx` were
removed in UEP-09 and answer 404.

## Scope parameters

`lens` and `key` choose whose figures are shown. PM and Viewer may send any
of them, and with neither they get the whole country. Everyone else may omit
both (they get their own scope) or send their own.

| `lens` | `key` |
|---|---|
| `country` | (none) |
| `rm`, `coordinator` | the person's name as the mapping spells it |
| `region` | the CRA region |
| `contractor` | the contractor's name |
| `province` | the Persian province name (the English one is accepted too) |

## `GET /kpi/month?month=YYYY-MM&by=all|owners|coordinator|contractor|rm`

`month` defaults to `default_month`: the **last closed month**, or the running
month while the last closed month is before `recorded_from` (until 1 Aban
1405). The payload's `month` says which month was used. A month that has not
started is a 422.

```json
{
  "month": {"year": 1405, "month": 7, "label_fa": "مهر ۱۴۰۵"},
  "ref_month": {"year": 1405, "month": 6, "label_fa": "شهریور ۱۴۰۵"},
  "running": true, "day": 10, "days_in_month": 30, "ref_day": 10,
  "by": "owners",
  "sections": [
    {"key": "delivery", "title": "Project delivery",
     "block": {"value": 5, "unit": "sites"},
     "rows": [
       {"key": "dt_done", "label": "DT done", "unit": "sites",
        "now": 2, "ref": 1, "delta": 1, "lower_is_better": false,
        "recorded": true, "ref_recorded": true,
        "villages": {"now": 14, "ref": 10, "delta": 4, "...": "..."},
        "owners": null,
        "owners_by": {
          "contractor": [{"name": "RP-Alpha", "now": 1, "...": "..."},
                         {"name": "RP-Beta", "now": 0, "...": "..."},
                         {"name": "Unattributed", "now": 1, "...": "..."}],
          "rm": ["..."],
          "coordinator": ["..."]
        }}
     ]}
  ],
  "recorded_from": {"year": 1405, "month": 7, "label_fa": "مهر ۱۴۰۵"},
  "current_month": {"year": 1405, "month": 7, "label_fa": "مهر ۱۴۰۵"},
  "first_year": 1404,
  "undated_on_air": 1,
  "last_cpm_import": "2026-10-01T08:00:00Z"
}
```

* `by=owners` (the screen) fills `owners_by` on every recorded row: three
  lists in one call, loading the ownership once. Each list is sorted high to
  low and **sums to the row's `now`**. Credit goes to whoever owned the
  province on the event date. "Unattributed" comes last and appears only when
  non-zero. Owners who could have been credited but had nothing are listed at
  0 (contractors with a live site; regional managers and coordinators who held
  a province at any point in the month), so the screen can say who had none.
* `by=coordinator|contractor|rm` (the export) fills `owners` with one such
  list, without the zero entries. `by=all` fills neither.
* `current_month` and `first_year` bound the month picker.
* The previous-month figures (`ref`, `delta`) cut the running month at today's
  day of the month and the previous month at the same day; a closed month is
  compared whole against whole. Only the export shows them.
* `villages` is set on the two rows counted in both units (on air, DT done).
* `undated_on_air` is the number of on-air sites that carry no date at all.
  They count today but in no month.

## `GET /kpi/area?lens=&key=&breakdown=province|region|contractor|coordinator|rm`

Today's standing of one scope, and every member of one breakdown with the
same five measures, so the screen can rank them against national.

```json
{
  "scope": {"lens": "country", "key": "Whole country", "...": "..."},
  "as_of": "2026-10-01T08:00:00Z",
  "read_only": false,
  "totals": {"villages": 38,
             "onair": {"count": 38, "rate": 100.0},
             "dt": {"count": 34, "rate": 89.5},
             "full": {"count": 1, "rate": 2.6},
             "ict": {"count": 8, "rate": 23.5},
             "cra": {"count": 1, "rate": 2.9}},
  "national": {"onair": 100.0, "dt": 89.5, "full": 2.6, "ict": 23.5, "cra": 2.9},
  "breakdown": "province",
  "breakdowns": ["province", "region", "contractor", "coordinator", "rm"],
  "rows": [
    {"name": "Tehran", "gaps_key": "تهران", "villages": 12,
     "measures": {"onair": {"count": 12, "rate": 100.0}, "...": "..."},
     "low_sample": false}
  ],
  "low_sample_threshold": 10
}
```

* Denominators: `onair`, `dt` and `full` are a share of villages; `ict` and
  `cra` are a share of DT-done villages.
* `breakdowns` is what the screen offers. PM and Viewer: all five, minus the
  scope's own kind. Regional managers and coordinators: `province`, `region`,
  `contractor`. Contractors: `province`, `region`. `breakdown` defaults to the
  first offered. Asking for one the role may not have is a **403**
  (`coordinator`/`rm` for anyone but PM and Viewer; `contractor` for a
  contractor).
* `rows` come in a stable order, unowned rows last (Unknown province,
  Unmapped province, Unassigned); the screen sorts them by gap to national.
  `low_sample` is fewer than 10 DT-done villages. `gaps_key` opens the row in
  Lifecycle Gaps (`null` for an unowned row).
* Every figure is a fold of the same (province, contractor) cells, so a scoped
  area equals the sum of its provinces and the rows add up to `totals`.

## `GET /kpi/lenses`

For PM and Viewer the response has three parts:

* `options`: every person, contractor, region and province;
* `past`: people and regions who owned provinces once and own none now;
* `labels.province`: the English label for each Persian province name.

Anyone else gets their own lens and key only.

## Insights endpoints (UEP-48)

Roles performance became the flat Insights menu (docs/design/insights.md). The
routes above keep their contracts; these are new.

### `GET /kpi/status?scope=` (UEP-43a, UEP-76)

* `chain`: the steps, each with `villages`, `sites` and `tile` (`unit`, `count`,
  `of`), the share `tile_pct` is made of. A contractor has no `on_air`.
* `columns`: `dt`, `ict`, `cra`, each with `pending` and `rows`. A row has
  `reason`, its `label` on screen, `state` (`og` ongoing or waiting, `pr` problem
  or rejected, `ns` not started or not sent), `villages`, `sites` and `ages`
  (`lt_1m`, `m1_3`, `m3_6`, `gt_6m`, `no_date`; sites for `dt`, villages otherwise).
* `groupings`: what this user may group by.

`/kpi/status.xlsx` is every village in the scope, one row each.

### `GET /kpi/status/holders?group_by=&expand=&scope=`

"Who holds it": what is left by `province` (default), `region`, `contractor`,
`coordinator` or `rm`. Each row has `dt` (sites), `ict` and `cra` (villages) and
`states`, each split by `og`, `pr` and `ns`; `totals` equals Status's three
columns. With `group_by=province`, `expand=<province>` answers that province's
contractor rows instead. PM and Viewer get every grouping, a coordinator or RM
`province` and `contractor`, a contractor `province` only (and no `expand`).
Another grouping is a **403**.

### `GET /kpi/status/national?group_by=&scope=`

"Against national": per row and measure (`onair`, `dt`, `ict`, `cra`, `full`)
`unit`, `count`, `of` and `pct`, and the same for the country in `national`,
which is `null` for a contractor. `low_sample_threshold` is the smallest base
that is compared. Same groupings as holders. The country's figures equal the
totals of `/kpi/status` for the whole country.

### `GET /kpi/status/panel?f=key:value&f=…&scope=`

The details panel for any figure on Status. `f` is repeated. Exactly one `col`
is needed: a stop (`dt`, `ict`, `cra`) or a chain step (`assigned`, `on_air`,
`dt_done`, `ict_approved`, `cra_approved`, `both_approved`). The others narrow
it: `reason` (a row's `label`), `age` (a key of `ages`), `province`, `region`,
`contractor`, `coordinator`, `rm`. A key given twice means either value. It
returns `unit`, `villages`, `sites` (the count of the figure clicked) and
`sections`, one per key that still splits the selection.

`/kpi/status/panel/villages?limit=&offset=` is the selection's villages
(`{total, rows}`, 100 at a time) and `/kpi/status/panel/villages.xlsx` all of
them, once each. A file needs the Exports permission.

### Rollout today (UEP-55), under `/api/v1/kpi/rollout`

`GET /kpi/rollout` (PM and Viewer, whole country) returns `month`, `strip` (four tiles: `now`, `ref`, `delta` in percent or null, `series` of six months, null where not recorded, `sites` and `plan`, see below), `funnel` (`steps` with villages, sites, `pct` of `base`, `this_month`; `bottleneck`), `provinces` (`number` and `rate`, each `max`, `top`, `bottom`; `all` and `regions`, see below) and the caller's `subscribed`. Counts come from `status.stage_counts`. `GET` and `PUT /kpi/rollout/subscription` with `{subscribed}` read the caller's Monday email and turn it on or off.

UEP-101 added:

- `strip[].sites`: the sites behind `now`. On air and drive test are dated by site; for ICT and CRA it is every site with a village approved this month.
- `strip[].plan`: `{month, due, unit}`, this month's Internal PIP, the part of it due by today (prorated by day, rounded down) and its unit: `sites` for drive test, `villages` for ICT and CRA. Null for on air, where no plan is set (never 0), and for a reader without the Internal PIP feature.
- `provinces.all` and `provinces.regions`: `{key, name, dt_done, ict, cra}` in villages, for each province and each CRA region of KPI mapping. Only drive-tested villages count, as on the Map.

### Month book, under `/api/v1/month-book`

| Route | Who | What |
|---|---|---|
| `GET /months` | PM, Viewer | the strip: every month from 1404 with its value per measure and its state (`frozen`, `backfilled`, `open`) |
| `GET /{YYYY-MM}` | PM, Viewer | one month: the frozen payload (or the live one while open), the note, the lock line |
| `GET /{YYYY-MM}.pdf` | PM, Viewer with Exports | the one-page PDF |
| `PUT /{YYYY-MM}/note` | PM | the PM note of a frozen month; audited `month_book.note_changed` |
| `POST /{YYYY-MM}/reopen` | PM | recompute a frozen month, with a `reason`; the old payload goes to history; audited `month_book.reopened` |

A malformed month is a 422; a month before Farvardin 1404 or after the running month is a 404.

### User activity, under `/api/v1/admin/activity`

`GET /summary?range=7|30|custom&from=&to=` (`days`, and for each active person
`cells`, actions per day, `signins` per day, `last_seen` and `ago` in days; a
custom range is at most 92 days, else 422) and
`GET /feed?user_id=&from=&to=` (the total, the kinds of work, and the newest 200
actions in plain words). Feature `user_activity`: PM only (UEP-124).

### Retired

`/insights/acceptance-baskets` and `/insights/acceptance-baskets/cell` answer
**410 Gone**.

## Exports

`/kpi/month.xlsx` and `/kpi/area.xlsx` take the same parameters as their
screen. They are built from the same payload, and the first sheet has one
row per row (`X-Row-Count`). The Month workbook keeps the previous month and
the change. The Area workbook lists each breakdown member's villages and the
five measures (count and rate), and a Scope sheet with the totals and
national. Files above 20,000 rows are streamed.

## Deprecated

`GET /kpi/summary`, `/kpi/contractors` and `/kpi/export.{xlsx,pdf}` served
the old KPI & Performance page. They are marked `deprecated` in OpenAPI, keep
working for one release, and are then removed.
