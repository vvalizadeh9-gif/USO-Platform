# Insights (UEP-48)

Insights answers "where does the programme stand, who holds what is left, and
what did each month deliver". Before UEP-48 it had six menu items, and Roles
performance had six tabs inside it: eleven views, several answering the same
question. UEP-48 makes it one flat list of eight pages (Vahid, 10–11 Dec 2026).

## The menu

| # | Rail item | Route | The question it answers | Feature |
|---|---|---|---|---|
| 1 | Drive test | `/reports/drive-test` | Where is the drive test, month by month? (UEP-45, UEP-122) | `insights_drive_test` |
| 2 | Acceptance | `/reports/acceptance` | Where are ICT and CRA, month by month? (UEP-46, UEP-123) | `insights_acceptance` |
| 3 | Status | `/reports/status` | Why is the rest not done, who holds it, and who is behind the country? (UEP-76) | `insights_status` |
| 4 | Map | `/reports/map` | Which province or CRA region is behind, at which step? (UEP-77) | `insights_map` |
| 5 | Activity | `/reports/activity` | What did each one do in these days? (UEP-78, UEP-124) | `insights_activity`, Admin only |
| 6 | Ranking | `/reports/ranking` | Who is ahead of their peers, by grade, percentage and quantity? (UEP-79, UEP-124) | `insights_ranking` |
| 7 | Month book | `/reports/month-book` | What did each month deliver, frozen as it was? | any KPI page, PM and Viewer |
| 8 | Lifecycle gaps | `/reports/gaps` | Where are villages stuck between the drive test and the two approvals, and who holds them? (UEP-80) | `lifecycle_gaps` |
| 9 | Budget | `/reports/budget` | How far did the allocated budget of each year get, what is missing, and what moved to another year? (UEP-92, `pages/budget/`) | `insights_budget`; its Sources tab `budget_sources` |

Admin gets **User activity** (`/admin/activity`, feature `user_activity`, PM
only since UEP-124). The province-owner mapping ("Exports") moved to Data as **Province
owners** (`/admin/province-owners`, feature `kpi_mapping`). Acceptance baskets is
retired: its page is gone, its endpoints answer 410, and its feature row stays
(labelled retired) so existing grants keep loading. Overview (Pulse) is paused
and not built.

Every old `/reports/kpi/<tab>` link redirects with its query: `daybook` (and
`/reports/daybook`) to `/reports/activity`; `status`, `ranking`, `map` to their new route; `area` to
`/reports/status?tab=national` with `lens`/`key` folded into `scope`; `month` to
`/reports/month-book`; `mapping` to `/admin/province-owners`.

## Architecture

```
frontend/src/pages/insights/
  status/     StatusPage, Totals, Filters, WhyView, HoldersView + HoldersTable,
              NationalView, DetailsPanel, useStatusView (the URL), model.js
  map/        MapPage, CoverageMap, MapScale, PlaceCard, PlacesList, MapDetails,
              useMapView (the URL), useMapExport, mapPdf.js, coverageMap.js
              (selection, bands), placeNames.js (where each name stands)
  monthbook/  MonthBookPage, model.js
  activity/   ActivityPage, DidTable, DidList, board.js (the URL and the
              rules), useActivityFeed; model.js is the phone's
  ranking/    RankingPage, RankingFilters, RankingBoard, PersonPanel,
              GradeGuide, useRankingView (the URL), useSlide, model.js
  gaps/       GapsPage, GapCard, GapTile, Together, GapPanel, model.js
frontend/src/pages/admin/activity/   ActivityPage, Heatmap, SideCards, model.js
frontend/src/components/insights-kit/ the shared parts of the redesigned pages
frontend/src/components/insights/    CountUp, QueryTabs, useInsights,
                                     insightsModel
frontend/src/styles/insights.css     the .ins scope (palette in uep-tokens.css)

backend/app/services/performance/status.py    the entries, the totals, the reasons
backend/app/services/performance/groupings.py who may group by what; the holders of a village
backend/app/services/performance/holders.py   Who holds it
backend/app/services/performance/national.py  Against national
backend/app/services/performance/panel.py     the details panel and its villages
backend/app/services/performance/village_rows.py  one row per village, for the list and the files
backend/app/services/performance/ranking_grade.py  the grade rule, pure
backend/app/services/performance/ranking_board.py  Ranking: counts, plans, places
backend/app/services/performance/ranking_export.py its Excel files
backend/app/services/month_book/              compute, store, freeze, PDF
backend/app/services/user_activity.py         Admin › User activity
backend/app/core/activity_labels.py           audit action -> plain words
```

Every page reads the server's scope (`services/kpi.resolve_scope`): PM and
Viewer see the whole country and may pick any scope, a coordinator or RM sees
their own provinces, a contractor their own work, and anyone else gets a 403.
Nothing on the screen computes a measure; `model.js` files hold only display
rules (sorting, tinting, labels) and are unit tested.

### Why the holders table and the panel are one fold

Status is already a list of `Entry` (one village sitting in one row of one
column, `services/performance/status.py`). `groupings.tagger` gives each entry
its province, CRA region, contractor, coordinator and RM (today's ownership,
as Status and Area use), and that list is folded:

* **Who holds it** groups it by one of those five keys;
* **the details panel** takes one stop or chain step, filters it by any of them
  (plus reason and age) and groups what is left by each of the others.

So the table, the panel, the "Why not done" cards and the Excel list cannot
disagree: they count the same entries. A village is in one entry per column
(UEP-76): with several open problems, the fix opened first is its reason and
the others are named in the file, so every list adds up to its total.

Acceptance (UEP-75) is the first page in the UEP design system's own frame:
`components/insights-kit/InsightsPage` (band, top bar, title row, filters) beside
`shell/InsightsSideBar`, light only. Its parts take plain data and know nothing
of acceptance; what the numbers mean is in `pages/reports/accDashboard/model.js`.
Status (UEP-76) is the second and the Map (UEP-77) the third. The Map reuses
Status' details panel, so a number on the map and the villages behind it are one
count. Its PDF is drawn from the same selection as the screen by `mapPdf.js`,
which is loaded only on the first PDF. Rules: `docs/design-system.md`, "Insights pages".

The Drive test dashboard (UEP-122) has cards of its own in
`pages/drivetest/dashboard/`: what they show is worked out in `board.js`, the
months and the details panel in `model.js`, which the phone's report shares. It
takes the frame, `MonthPlot`, `usePageScope` and `useBoardKeys` from the kit.
`GET /drive-test/dashboard` also names the contractors that have the ongoing
sites (`pending.contractors`, ages under `og:<contractor id>`) and says when the
last CPM file came in (`data_from`); the drill takes `on_air_month`. With one contractor in force every period
carries a `basket` (`backend/app/services/dt_basket.py`): start + new − tested −
moved = end, the end is the next month's start, and the open month ends at
Pending. A site without an assignment date is in the basket from its on-air
month; a site tested before its first assignment too.

The Acceptance dashboard (UEP-123) is drawn with the same board:
`pages/reports/accDashboard/board.js` works out what its cards show, `model.js`
has what the phone's report shares.

Every other page uses the Design C page header (UEP-47). Tabs, grouping, month,
range and filters live in the query string, so a link or a reload opens the
same view. The map ramps (one hue
in four steps: blue on air, green done, orange pending; names picked for 4.5:1 on
each step) are in `uep-tokens.css` and checked by `coverageMapBands.test.js`. Motion (count-ups, growing bars, line draw,
staggered cards) is off under `prefers-reduced-motion`.

### Placement decisions made while building

* Home's "Chase team baskets" card now opens Status › Why not done (Vahid,
  11 Dec).
* The Viewer's landing page is Status (it was Roles performance).
* User activity sits in the Admin app and, for the PM, also in Data.
* Reopen has no button yet; it is API only, so a reopen stays a deliberate act.
* The Home region summary's area links open Status › Against national.

## Definitions

No count changes meaning. Each figure is the one `definitions.py`,
`drive_test_analytics` and the UEP-46 acceptance rules already define.

* **Waiting since.** Drive test: from launch (not started), the live
  assignment (with contractor) or the start of the problem spell (problematic),
  as Status has defined since UEP-43a. ICT and CRA: from the case date, the
  filing date or the last rejection (UEP-46), or the DT date when no case exists.
* **Oldest wait.** In a row: the days since the longest-waiting village in the
  row started waiting. A village with no start date has no age and is left out
  of the oldest wait, never counted as 0.
* **Age bands.** Under 1 month (0–29 days), 1 to 3 months (30–89), 3 to 6
  months (90–179), Over 6 months (180 and more). A village with no start date
  falls in "No start date", shown only when it is not zero, so the bands always
  add up to the total.
* **Who holds it.** Drive test not done counts sites; ICT and CRA not
  approved count villages. A village waiting for both ICT and CRA is counted in both columns,
  because it is two pieces of work for two authorities. Within a column a
  village is counted once.
* **State.** Every reason is ongoing or waiting (`og`), a problem or a rejection
  (`pr`), or not started or not sent (`ns`). A contractor's handed-in drive test
  is `ns`: it is no longer waiting for the contractor.
* **The panel.** Its total is the same count as the figure clicked, and every
  section adds up to it. Drive test counts sites, everything else villages.
* **Against national.** Each measure is the share its total shows
  (`status.share`): On air = sites on air of all sites, Drive test done = sites
  done of the on air sites, ICT, CRA and Both approved = villages of the
  drive-tested villages. The rates of `/kpi/area`, which Home reads, keep their
  own base (villages). A group whose base is under `LOW_SAMPLE_DT_DONE` (10) is
  shown in grey, last, and not compared. "Short of national" is how many more it
  needs to reach the country's rate, rounded up. A contractor gets no national
  figure (UEP-37).
* **Files.** Always one row per village: `/kpi/status.xlsx` is every village in
  scope, `/kpi/status/panel/villages.xlsx` the open selection.

## Month book freeze rules

* A Shamsi month is **frozen at its end** (23:59 Tehran time on its last day)
  and **never recalculated**: `month_book_snapshots` keeps exactly what the page
  shows (tiles, PIP, running totals, the Month owner splits, who delivered it,
  coordinators) as JSON, with `schema_version`.
* The hourly daily-jobs loop freezes the month that has just closed, once: a
  row that exists is never touched. Each freeze is audited `month_book.frozen`.
* Months closed before the deploy are rebuilt once from today's data with
  `python -m app.scripts.backfill_month_book`. Those rows carry
  `backfilled: true` and the page says "Rebuilt on <date>", not "Frozen".
* The running month is computed live and marked "Open".
* The only thing in a frozen month that can change is the **PM note** (one per
  month, PM only, every edit audited `month_book.note_changed`).
* **Reopen** (PM only, with a reason) recomputes a frozen month after a real
  data correction. The old payload is kept in `month_book_snapshot_history`,
  and the reopen is audited `month_book.reopened`.
* Tiles count each measure in its own unit, as Month does: On air and DT done in
  sites (villages beside them), ICT, CRA and Fully accepted in villages. The PIP
  is the approved contractor PIP of the matching stream (DT, ICT, CRA,
  Acceptance); On air has no PIP.
* **Who delivered it** credits each contractor with the site's contractor
  (`facts.SiteNow.contractor`, as Month). Points use the Ranking rules in force
  when the month is frozen.
* **Coordinators:** *Filed* is ICT and CRA filings submitted in the month and
  *Validated* is filings validated in the month, each credited to the
  coordinator who owned the village's province on that day (`ownership.py`).

## User activity

* Actions are `audit_logs` rows with a user, other than sign-in and sign-out
  rows. Sign-ins are `LOGIN_SUCCESS` rows. Days since the last sign-in come
  from `users.last_login_at`. `login_attempts` is not read: it holds only
  failed sign-ins and is pruned.
* A day counts when the person did something or signed in. A square has the
  color of its number of actions, in fixed steps (1, 6, 16, 31); only a sign-in
  has a mark of its own. Opening a page is not recorded.
* A quiet person was not in UEP for 7 days or more. Last in UEP is the newest
  sign-in or action.
* Each action gets plain words and a kind of work (drive test, health check, ICT
  and CRA, files and reports, other) from `core/activity_labels.py`.
* The range is 7 days, 30 days or a custom range of at most 92 days, in Tehran
  days. A person's list holds the newest 200 actions of it.
