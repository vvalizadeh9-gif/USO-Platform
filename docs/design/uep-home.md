# UEP Home — design

> **UEP-130 (2 January 2027):** a fix team's Home has no apps and no cards. On the yellow: assigned in total, resolved, sent to others, in the basket, late, average days to fix. Under it the ten sites that wait longest (`GET /hc/my/fixes/home`), each opening its place in the Fix queue. Every Home first shows this person's last answer, kept in the browser tab only, and then the new one.

> **UEP-127 (1 January 2027):** the top of Home is the yellow band of the sign-in page with its moving lines. The key numbers stand straight on it, with no white box. Beside UEP: "Live, updated 20 s ago", and "1 new task, Drive test" when one comes in (`useHomeNews`, from two reads of `/me/home`). A Regional manager has no such label: the region's figures are read once.

> **UEP-124 (1 January 2027):** Home has no greeting and no date any more. Its top is the MTN logo and UEP (the page's `h1`) on yellow. Parts below that name the greeting are history.

Status: **built**. The current screen is **UEP-73**, the next section. The
UEP-49 and UEP-27 layouts below it are replaced; what UEP-27 says about the
list panel, its search, grouping and export still holds. Source brief: `uep-home-landing-prompt.md`;
approved screen: `design-previews/home/uep-home-design-reference.html`.

Home is the landing page for PM, Coordinator, Contractor and problem owners,
and is open to Regional Managers from the sidebar.
In one glance it shows how much is waiting on the user, what is late or due
soon, how each has moved over 14 days, and every app they can open. It reads the
Action Center's queue registry and adds nothing that could disagree with it.

---

## UEP-120: fewer facts on Home

What changed on the UEP-73 page below:

- **Numbers.** To do and With others, with Late and Due soon only above zero; "Nothing due
  today" when there are neither.
- **Drive test and Acceptance cards.** Acceptance has one total and then Pending ICT and Pending
  CRA; a village that waits for both is in both, and once in the total. No coloured bars inside
  the cards. Red is only for the viewer's late work.
- **Apps.** An icon and a name, in the groups Rollout, Reports and Setup.
- **A big monitor** (from 1700 x 860) takes one size up. Nothing is zoomed.

## UEP-73: Home on the UEP design system

Unity shapes and MTN colours (`docs/design-system.md`, "Work pages"). Styles:
`styles/home.css` (`uh-` page, `hd-` list panel) and the `--uep-hm-*` tokens.

- **Frame.** No side bar and no page header: `AppShell` leaves both out on
  `/home`. `HomeTopBar` holds the logo, search, pause motion, Export,
  notifications and account. On a phone the slim header and the bottom bar
  stay, and the band keeps only pause and Export.
- **Light only.** `useApplyTheme('light')` while Home is open; the user's
  stored theme is not touched and returns on the next page. The theme switch
  is in the side bar of the other pages.
- **Sizes are fixed.** Names 14px, sub text 13, counts 20, greeting 26, tiles
  38, controls 36 (smaller since 22 Dec 2026). Content is at most 1720px wide, four equal columns
  (three cards and Apps). Nothing is zoomed. With everyday numbers the page
  does not scroll at 1280x585 and 1536x730 (a 1920 laptop at Windows 150%
  and 125%), 1280x800, 1366x768, 1440x900 and 1920x1080; with many
  rows the page itself scrolls, never a card. Below 1100px Apps moves under
  the cards.
- **Numbers.** To do, Late, Due soon, On time, No date (only above 0), then
  With others in its own box above Apps. Each is a toggle that filters the
  cards. The parts add up to To do.
- **Work card.** One per group with a live queue. The app's tile, name (from
  the app registry), "N to do" and an arrow that opens the app; the viewer's
  own rows, then "Waiting on others" when there are both. Red "N late" only
  for the viewer's own work, grey for work others hold. A row opens the list
  panel with the active status. A row with nothing under the filter is left
  out.
- **Apps.** One list, one line of description. "N late" equals the late count
  on that app's card. A Regional manager gets the Insights pages as rows.
- **Hidden queue.** `hc_assign` is left out of Home and its totals
  (`HOME_HIDDEN` in `services/action_queues/types.py`); its page, side bar
  count, board and digest keep it.
- **States.** Loading, failed with Retry, no access, all caught up, nothing
  waiting (problem owners), region and no provinces linked.
- **Motion.** The entrance plays once: the 60 second refresh and a filter
  never replay it. The band's arcs move until paused. Reduced motion turns
  everything off and hides the pause button.

## Unfinished work on the cards (current, on top of UEP-73)

Home keeps showing work until it is finished, not only while somebody has to
act on it. `GET /me/home` carries `progress` for the PM, coordinators and
contractors (`services/home_progress.py`); it is None for other roles.

- **Drive test.** Every on-air site in scope whose drive test is not Done, the
  Drive test dashboard's Remaining. Each site is in exactly one step: to assign
  for health check, in health check, health check to review, problem being
  fixed, to assign for drive test, with the contractor, drive test to review.
  A contractor sees their own: health check to submit, drive test to do, sent
  back, waiting for review.
- **Acceptance.** Villages ICT and CRA have not both approved: waiting,
  rejected and filed ones alike. The same three lines for staff and
  contractors: both, ICT only, CRA only. A contractor's rejections and
  returned filings that are theirs to act on keep their own rows below.
- **Card.** Total, a bar by holder, one line per holder. Drive test also has
  "View all steps". Monthly plan uses the same layout over its own queues.
- **Nothing is added to the totals.** To do and With others are still summed
  from the queues. With others counts a village once per authority, so it can
  be higher than the Acceptance total.
- **Other queues** (submissions, validation, team baskets, Mojri tracker,
  re-routes) keep their own row under the summary.
- **Filters.** With a key number on, the cards show the UEP-73 queue rows.
- A line opens its page; a page filtered to one authority also lists the
  villages waiting on both, so its number can be higher than the line.

## 000. UEP-49: Home and side bar restyle (replaced by UEP-73)

Visual only; UEP-27 below still describes what Home shows and does.

- **Header.** The date and greeting are the 52px page header (crumb line and
  title), then search and Export (the To do summary as Excel). No `.h-greet`.
- **Layout.** Left: the overview, "Your work", the cards. Right: the Apps
  panel, 248px. Cards and the panel size to their content and scroll inside
  past the viewport. Large cards 24px radius, controls 8px.
- **Overview.** A yellow To do tile (one button: figure 32px, arrow, 7-day
  change), the status bar (14px, 3px gaps) with a 2 × 2 legend, a divider,
  Waiting on others and Done this week (32px). All three count up (700ms).
- **Work card.** App tile (32px), name, "N to do", a round neutral arrow
  that opens the app; a 4px status bar for the card's own rows. Rows: a
  40px grey count box, label (14/600), detail ("N late" in red, then the
  oldest age), chevron. The per-row strip is gone. A late count sits on the
  card colour (red on grey is under 4.5:1). A filtered-out row's text goes
  to the muted grey rather than 40 % opacity, for the same reason.
- **Plans.** Contractor PIP is a grey block: %, sites, days left, ink bar.
- **Apps panel.** 44px tiles in the app colour for every app; badges ink, red
  when late.
- **Colour and theme.** Home takes the `--uep-chrome-*` palette and follows
  `body.light` / `body.dark`. Status scale: late `#d03b2f`, due `#ec9a92`, on
  time `#5a5a5a`, no date `#cfcfcf` (dark: `#e5675b`, `#a8615a`, `#8a8f98`,
  `#4d5158`).
- **Motion.** Load rise (8px, 240ms, 50ms steps), bars grow (90ms apart),
  counts swap on a filter change (180ms, 3px), card hover lift (2px, 160ms),
  panel slide (220ms) on a 16% scrim. One reduced-motion rule in
  `uep-tokens.css` turns it all off.

## 00. UEP-27: To do, Waiting on others, numbers that open their lists (layout replaced by UEP-73)

The layout here is replaced; the list panel still works as described. §0 and
§1–9 record earlier builds; where they disagree with this section, this
section wins. Visual reference:
artifact "UEP Home Proposed", colour option *Today refined*.

### 00.1 What the page shows

| Part | Content | Click |
|---|---|---|
| Overview card | **To do** (number, change against 7 days ago, stacked bar Late / Due in 1 week / On time / No date, legend) · **Waiting on others** (number, "{n} late, {n} no date") · **Done this week** (Saturday to today, against last week) | bar part / legend / Waiting **filter the cards**; To do and Done **open the panel** |
| Work cards | One per group (Drive test, Acceptance, Plans). Rows held by the viewer, then the Mojri tracker, then "Waiting on others". Each row: name, 4 px status strip, count + unit, chevron. No card total. Plans keeps Contractor PIP. | a row opens its list (pre-filtered to the active status); PIP opens PIP by contractor (PM) |
| Apps panel | Tile grid, 3 columns; a group spans as many columns as it has apps (Planning + Insights share a row). Data and Admin are quiet white tiles. Badge "1k" style. Description is a tooltip. | tile opens the app; badge opens that app's to-do summary |
| Footer | System status, "CPM data from {date}", "Updated {time}", version | — |

Removed: the four KPI tiles and their sparklines, card totals, "SLA 14 days".

### 00.2 Rules

- **Who acts next** is `QueueDefinition.holder`, required on every queue:
  `self` (To do), `others` (Waiting on others), `reminder` (counted nowhere:
  the Mojri tracker). The spec's table, plus these calls for queues it does not
  name: *others* -- DT with contractors, Fixes open, ICT/CRA follow-up, Follow up
  with ICT; *self* -- Fixes (problem owner), re-filing, ICT corrections,
  Rejected · Contractor, Your basket, Filing (rail only).
  `test_every_queue_says_who_acts_next_and_what_its_items_are` fails a queue
  with none.
- **Status** is `sla.home_status`: **No date** first (no start date and no due
  date -- imported from CPM before 1 Mehr 1405), otherwise `item_status` with
  `HOME_DUE_SOON_DAYS = 7`. `late + due_soon + on_time + no_date == count` on
  every ticket, and To do's four parts add up to To do.
- **The board and digest are unchanged.** `is_overdue` still measures an
  undated item from the tracking epoch; `QueueSummary.overdue` is that rule.
  Home reads `QueueSummary.late`, which never counts an undated item. The DT
  pipeline strip reads Home's late too, so a step and its Home row agree.
- **Filters** (cards): a status shows each row's part of that status, `0` for
  rows someone else holds; Waiting on others shows those rows whole. Zero rows
  fade: strip to 40 %, text to `--uep-text-3` (still 4.5:1).
- **Accessibility.** The bar's parts are buttons for the mouse; a small part
  can be a few pixels wide, so the legend -- the same control at full size --
  is the keyboard and screen-reader path (WCAG 2.5.8 "equivalent"), and the
  bar is `aria-hidden` and out of the tab order. App badges draw a 20 px dot in
  a 24 × 24 button. Every clickable number has a name ("To do: 168, show
  list"). axe (WCAG 2.2 AA) runs on the page, with a filter on, and on the panel.

### 00.3 Endpoints

All scoped to the signed-in user exactly as `/me/home` is (the queue's own
fetch), and refused for a role without Home.

| Endpoint | Returns |
|---|---|
| `GET /me/home` | + ticket `holder`, `no_date`; totals `todo*`, `waiting*`, `done_this_week`, `done_last_week`, `todo_change_7d`; `cpm_imported_at` |
| `GET /me/queues/{key}/items?status=&q=&group=&page=&size=` | items sorted late → due → on time → no date, oldest first; `total`, `counts_by_status` (search applied, status not), `groups`. 404 for a queue not on the user's Home. `size` ≤ 1000 |
| `GET /me/queues/{key}/export.xlsx` | the same list, every row, a sheet per group; `EXPORTER`; audit `home.export` |
| `GET /me/home/export.xlsx?panel=summary\|done\|pip` | a summary panel, one row per line, rows built server-side; `EXPORTER`; audit `home.export` |
| `GET /me/done?period=week` | acts since Saturday, newest first (the rules `done_per_day` counts) |
| `GET /me/pip/by-contractor` | each contractor's delivered vs approved PIP this month; PM and Viewer only |

Item details (site, village, province, CRA region) come from
`action_queues/details.py`: each queue declares an `entity` kind; ids are
anchored to a work item / village in one query per kind and described in one
query per table. Lists are cached 5 s per user and queue (`count_cache`).
Export cells pass `core/spreadsheet.formula_safe` (`= + - @`, tab, CR).

### 00.4 Frontend

```
Home.jsx                 filter (toggle, Esc) · views (panel stack) · openers
├── home/HomeOverview    To do + bar + legend · Waiting · Done      (useCountUp)
├── home/WorkCard        QueueRow (strip) · MojriRow · "Waiting on others" · PIP
├── home/AppsPanel       tile grid · badge button → app summary
└── home/DrillPanel      SummaryView · ListView · DoneView · PipView
                         useDialogFocus (focus in, Esc, focus back) · useExport
```

Pure rules are in `home/homeLogic.js` (`todoParts`, `rowCount`,
`cardSections`, `ageBar`, `changeOf`, `openUrl`, ...). Status swatches use the
`hs-` classes, scoped to bar elements so they never leak to other pages.

**Open in {app}** appends `status` and `q` to the queue's own URL. The queue
pages were out of scope (spec §3 "must not change"), so a page that does not
yet read those parameters opens unfiltered.

### 00.5 Tokens

`--uep-home-late` `#B42318`, `--uep-home-due` `#E0A800`, `--uep-home-on-time`
`#9DB2E0`, `--uep-home-no-date` (hatched), plus layout and motion tokens
(`--uep-home-page-max`, `--uep-home-rail`, `--uep-home-drawer`,
`--uep-dur-home-*`). Type: only 12/13/14/16/18/20/24/26/32 px (checked by
`e2e/home.spec.js`). No green status anywhere; the one green is Excel's on
the export icon.

### 00.6 Tests

`backend/tests/test_home_drilldown.py` (holders, no date, window, sorting,
search, grouping, scope, export, formula escaping, audit, done, PIP);
`frontend/src/pages/home/HomeRedesign.test.jsx`, `homeLogic.test.js`;
`frontend/e2e/home.spec.js` (fit, font sizes, the PM journey to a file, axe).

---

## 0. The Microsoft 365 redesign

Superseded by §00 where they differ. Sections 1–9 below record the first
build.

### 0.0 Layout (UEP-12)

- **The greeting is the page header.** `section.h-greet` spans the full
  content width, above both columns.
- **One top edge, one bottom edge.** Under it, `.h-layout` is a grid of two
  columns (`minmax(0, 1fr)` and `--uep-home-apps-width`, 340px, which keeps
  every app description on one line) and three rows. The KPI strip (row 2)
  and Your work (row 3) fill the left column; the Apps panel spans rows 2-3,
  so its top is the KPI strip's top and its bottom the work cards' bottom.
- **The Apps panel never scrolls.** The shared bottom edge is the lower of
  the work cards' and the app list's. The work row is `1fr`: when a role's
  apps reach lower than its cards (a contractor with one short card, say),
  that row grows and the cards stretch down to meet the panel; when the cards
  reach lower, the panel's frame stretches (`align-self: stretch`). Contents
  stay at the top in both and are never padded or spread to fill. The page
  still fits 1440×900 and 1366×768 without scrolling.
- **Loading, error and empty** states sit in the same cells: the KPI
  skeleton or Retry in row 2 (`.h-kpis`), the card skeleton, Retry or note
  in row 3 (`.h-work`). `aria-busy` is on `.h-main`, a `display: contents`
  wrapper of both.
- **Below 1100px** the grid is one column and the panel drops under the work
  cards at its natural height.
- Tested in `e2e/home.spec.js`: at 1440×900 and 1366×768, for PM,
  coordinator and contractor, both edges line up within 1px and the greeting
  is as wide as the layout.

### 0.1 Rules

| Rule | What it means |
|---|---|
| **Status is text** | No coloured bars or dots. A row says "3 late" (red tag) or "2 due soon" (orange tag). Every number is black. |
| **No green** | Green means approved in UEP, so nothing on Home is green, including the footer's status dot (grey). |
| **No Up next** | No queue is singled out. Every card has one neutral button: Drive test → its top queue's action, Acceptance → "Open acceptance", Plans → "Approve plans" (or "Open monthly plan" with no queue). `board.up_next` was removed: Home was its only reader. |
| **Totals are the cards** | `totals.pending == Σ ticket.count`, `totals.queues == number of tickets`, `overdue == Σ late`, `due_soon == Σ due_soon`; every app badge is the sum of its tickets and carries them as `parts`. The figures are summed from the tickets the response returns, never from the whole board. |
| **SLA unchanged** | Late and due soon are the Action Center's rules, unchanged (`sla.item_status`). The product owner chose not to add a separate "backlog" status for items imported from CPM; that may come later. |

### 0.2 Which queues Home shows

Declared once, in `action_queues/types.py`:

```python
HOME_QUEUES = {
    HomeGroup.ROLLOUT: None,                              # every board queue of HC + DT
    HomeGroup.ACCEPTANCE: ("ict_pending", "cra_pending"), # the two headline queues only
    HomeGroup.PLANS: None,
}
HOME_KEEPS_EMPTY = {HomeGroup.ACCEPTANCE}  # its two rows show even at 0
```

`registry.home_queues_for(role)` reads it. The detailed acceptance queues
(follow-up, to file, to validate, re-file, corrections) stay on the Action
Center board unchanged.

**Pending ICT / Pending CRA** (`ict_pending`, `cra_pending`, unit
*villages*, `on_board=False`): My Work's "remaining" population (هدف, drive
test Done, on air; `my_work_query.base_select`, so each role's own scope)
whose ICT (or CRA) side is not Approved, counted **once per site, site type
and village code** (`sources/acceptance.one_per_village`: a village CPM lists
for 3G and 4G on the same site is one village). Their clock is that side's
own waiting clock (`my_work_query.waiting_since(authority)`: the last
acceptance activity on that side, else the DT date); the codebase records no
"entered pending" date. They are snapshotted daily like every queue but are
not on the board or in the digest, where they would count villages twice.

### 0.3 Roles and scope

| Role | Home? | Lands on | Scope label | Done today |
|---|---|---|---|---|
| PM | yes | Home | All project | yes |
| Coordinator | yes | Home | Your regions | yes |
| Regional manager | **yes (new)** | Roles Performance (Home is in the sidebar) | Your regions (their provinces, `apply_work_item_scope`) | **hidden** |
| Contractor | yes | Home | Your sites | yes |
| Problem owner | unchanged | Home | "<role> fixes" | yes |
| Viewer, Admin | no (403) | unchanged | — | — |

A Regional Manager's Home is the Acceptance card (and the month's plan).
They have no Action Center, so their KPI cells are figures, not links.
`context.home_role(user)` decides; `board_role` is unchanged.

### 0.4 Trends

Each KPI has a 14-day series (`services/home_trends.py`), oldest first,
ending today. Today's point is the live figure. An earlier day is `null`
(drawn as a gap, never as zero) when that day's `action_daily_snapshot` rows
do not cover **every** queue Home shows the user (no snapshot that day, or a
day from before a queue existed), and, for due soon, when the rows predate
the `due_soon` column (NULL). "Done" per day is
`action_queues.done.done_per_day`, read from the domain tables, so it is
known for all 14 days.

Change badges: Waiting, Overdue and Due soon compare today with 7 days ago;
Done today compares with yesterday. With no comparison point there is no
badge.

Migration `d4b6f8a1c357` adds `action_daily_snapshot.due_soon`. It is
nullable on purpose: an old row's NULL means "not known", where 0 would
claim "none were due soon".

### 0.5 Tokens (Home scope, `styles/home.css`)

| Token | Value |
|---|---|
| Page / card | `#F4F5F8` / `#FFFFFF`, edge `0 0 0 1px #DCDFE4, 0 2px 6px rgba(0,0,0,.05)` |
| Lines | header `#E1E3E8`, inside cards `#ECEDEF`, button stroke `#C9CCD1` |
| Neutral tint / row hover | `#EFF0F3` / `#F3F4F6` |
| Text | primary `#1F1F1F`, secondary `#3D3D3D` (never lighter) |
| Brand (`lib/theme.js`, overridable) | `#0F6CBD`, ink `#0C3B5E`, tint `#EBF3FC` |
| Hero tile | `linear-gradient(135deg, #0F6CBD, #4F52B2)`, white text |
| Tags | late `#B10E1C` on `#FDE7E9`; due soon `#A8420A` on `#FEEEE5` |
| Area tiles | Drive test / Rollout `#2B88D8→#0F6CBD`; Acceptance / Insights `#7B83EB→#4F52B2`; Plans / Programme office `#C94FAE→#8E2483`, each with a 5–6% header band and a 14–16% band line |
| Sparklines | `#0F6CBD` 2px over `rgba(15,108,189,.10)`; white over `rgba(255,255,255,.18)` on the hero |
| Plan bar | delivered `#0F6CBD`, remaining `#E3E6EB`, 6px |
| Radii | cards 12, hero 8, rows 8, buttons 6, tags/badges/search round |

**Type** (Fluent 2 ramp, weights 400 and 600 only, `tabular-nums`):
`'Segoe UI Variable Text', 'Segoe UI', 'Inter', system-ui`. Inter is bundled;
no web font is ever fetched. Greeting 28/36, date 14/20, KPI label 16/22,
KPI number 40/52, change badge 13/24, headings and card titles 20/28, queue
name 16/22, queue count 28/36, tags 13, row text 14/20, buttons 14/20,
captions 12–13. The Shamsi date is Vazirmatn in `<span lang="fa" dir="rtl">`.

### 0.6 Icons

`pages/home/homeIcons.jsx`: bold two-path line icons on a 24px grid, with a
grey base stroke (`#616161`) and one accent (stroke or fill) in its own
colour. The same drawing renders all white inside a colour tile. Apps pick
theirs with `app.glyph` in `lib/nav.js`, beside a sentence-case `app.label`.
`lucide-react` stays for small single-colour UI glyphs (search, arrows, the
clock in a tag). The Action Center is no longer listed among the Apps: the
KPI figures open it. Overdue opens `/action-center?view=overdue`; Due soon
and Done open the whole board, which has no such views yet.

### 0.7 The "268 in 6 queues" report

The backend could not produce it: its totals were always the sum of the
tickets it returned. The figures came from the hand-written e2e and
screenshot fixture (`e2e/fixtures.js`). Its totals were typed in (268) while
its tickets added up to 266, and its 4th Drive test row (DT assignment, 22)
sat below the card's internal scroll fold: 266 − 22 = 244 visible. The
fixture now sums its totals from its tickets, and an e2e test fails if any
card hides a row at 1440×900. The new `HOME_QUEUES` rule is what could make
the server disagree with its cards, and
`test_queues_home_does_not_show_are_not_in_its_totals` holds it.

---

## 1. Decisions

The product owner delegated these. Each one is reversible unless marked.

| # | Topic | Decision |
|---|---|---|
| 1 | Font | Home only, on **Manrope**, scoped to the Home shell through `--font-home`. Self-hosted woff2 (OFL) in `assets/fonts/`, like Inter; never Google Fonts at runtime. App-wide adoption is decided later, after Home has been seen beside the other pages. |
| 2 | Colours | New tokens (§4) are added beside Cobalt's and used by Home only. `--bg` and `--accent` stay as they are app-wide. |
| 3 | Icons | Tinted round icons are a **scoped exception** to Cobalt rule 6, for Home and its Apps panel only. It is documented the same way as the Action Center's stage-marker exception. |
| 4 | "Done" | An item **left a queue today through an action recorded against this user** (Tehran day). It is read from the actor and timestamp columns the domain tables already have (§3.3). **No new table.** A queue whose completing action records no actor is left out of "done", and the doc lists which. |
| 5 | Shell | `/home` is a **full-width shell** outside `Layout`: header, main, Apps panel, footer. Other pages keep `Layout` unchanged, and the sidebar gains a "Home" item at the top of *Today*. |
| 6 | Problem owners | Same Home. Their only queue (Fix assigned problems) gives them one card; there is no Plans card. |
| 7 | Tenant theming | Token structure only: `lib/theme.js` exports `DEFAULT_BRAND` and `applyBrand(brand)`. No loading mechanism this sprint. |
| 8 | Cards | Three fixed groups. **Drive test** = HC + DT stages. **Acceptance** = ICT + CRA. **Plans** = Plans & Data. A group is shown when the role has any queue in it, so the layout stays stable even when a card is empty. Rows use a new `short_label` on `QueueDefinition` ("HC review", "ICT filings", "CRA filings"); the registry `label` stays the board's and the button's verb. |
| 9 | SLA heading | "SLA 14 days" when every configured-SLA queue on this user's board has the same days. Otherwise "SLA per queue", with a tooltip listing each queue's days. |
| 10 | Due soon | Late items are never also due soon. For configured-SLA queues, due = `effective_start + sla_days`. For category and deadline queues, due = `due_at`. An item is due soon when `0 ≤ due − now ≤ window`. The window is `HOME_DUE_SOON_DAYS=3` in `Settings`. |
| 11 | Header | The **search pill** is honest: "Search sites" opens Work Items with its search focused, and ⌘K / Ctrl+K does the same. A real cross-entity search is its own project. The **bell is omitted** until notifications exist. **Help** links to `VITE_HELP_URL` and is hidden when that is unset. |
| 12 | Who holds it | No invented Latin initials. Under each row, up to two **owner names** (Farsi, Vazirmatn, `dir="auto"`) and "+N". They are left out when the only owner is the viewer or the "PM" role. Scope is inherited from each queue's own fetch, so a contractor only ever sees themself (and therefore no line). |
| 13 | Plan progress | The **DT stream**, for the running **Shamsi** month ("Mehr plan"). It reuses `monthly_plan.running_month()`, which is already role-scoped: a contractor sees only their own figures, and staff see their visible scope. It shows "41 of 64 sites delivered · 22 days left", where days left runs to the Shamsi month end. With no approved plan it says so; the PIP is never 0. |
| 14 | Apps | An optional `app: {group, icon, tint}` on existing `NAV_SECTIONS` items, so `navItemVisible` stays the single visibility rule. The groups are Rollout, Insights and Programme office. Coverage map and Contractor tracker are **dropped** because they don't exist. "Browse all apps" opens a drawer of every visible nav item. |
| 15 | Rule conflicts | These fix WCAG AA. `--h-faint` becomes `#6B6B76` (4.6:1, not 3.4:1). UP NEXT, avatars and group headers are at least 12px. Dots get a 1px inner ring, so each reaches 3:1 against white. Uppercase eyebrows are a documented Home exception. |
| 16 | Footer | Status comes from `GET /api/health`, polled once on load. A failure says "Service unreachable" in words with the danger dot. The version is `VITE_APP_VERSION`, injected from `package.json` at build time. |
| 17 | View reports | Goes to the first dashboard this role can see in `NAV_SECTIONS`, which is `/reports/drive-test` for all four Home roles. |
| 18 | Endpoint | A new `GET /home/summary` (§2). `BoardOut` is left untouched. |

## 2. Endpoint: `GET /home/summary`

**Why a new endpoint rather than extending `BoardOut`.**

- Extending is one fewer route. But it adds per-row owners, plan progress, snapshot deltas and done counts to a payload that the sidebar badge polls every 60s on every page. Those reads aren't free (plan progress is a pass over work items).
- A separate endpoint keeps the polled board cheap and backward compatible. Both are built from the same summaries, so they cannot disagree.
- The cost of this choice is a second schema, which is acceptable.

Same access rule as the board: `NotOnBoard` → **403** for Regional Manager, Viewer and Admin.

```jsonc
{
  "role": "PM",                       // board display role
  "scope_label": "All provinces",
  "generated_at": "2026-10-09T08:54:00Z",
  "due_soon_days": 3,
  "sla_uniform_days": 14,             // null when queues differ
  "sla_days": {"hc_review": 14, ...}, // for the tooltip
  "totals": {
    "pending": 34, "queues": 6, "overdue": 6, "due_soon": 5,
    "pending_week_delta": 4,          // null when no snapshot 7 days ago
    "overdue_week_delta": -2,
    "done_today": 6, "done_yesterday": 4
  },
  "up_next": "dt_review",             // null when nothing pending
  "groups": [{
    "key": "drive_test", "label": "Drive test",
    "tickets": [{
      "queue_key": "dt_review", "label": "Drive test review",
      "short_label": "Drive test review", "count": 9,
      "on_time": 6, "due_soon": 0, "late": 3,
      "oldest_started_at": "...", "earliest_due_at": null,
      "date_kind": "since", "url": "/drive-test?tab=review",
      "owners": ["پیشرو فن", "آرین"], "owners_more": 7
    }]
  }],
  "plan": {                            // null for problem owners / no data
    "stream": "DT", "shamsi_year": 1405, "shamsi_month": 7,
    "month_name": "Mehr", "pip": 64, "delivered": 41, "days_left": 22
  },
  "app_badges": {"/drive-test": 21, "/health-check": 6, "/my-work": 5, "/monthly-plan": 2}
}
```

- **Tickets** are zero-count-free, as on the board. Within a group they are sorted as on the board: most late, then oldest. `on_time + due_soon + late == count` always holds.
- **`app_badges`** are ticket counts summed by the path of each ticket's `url` (`/my-work?…` → `/my-work`). The frontend looks badges up by a nav item's `to`. No query runs per app.
- **Up-next rule** (`board.up_next(summaries)`): most late, then earliest `oldest_started_at`, then highest count, then registry order so ties stay deterministic. It is one function. The digest doesn't show a "next" item today; if it ever does, it calls this.

## 3. Backend

### 3.1 Files

| File | Change |
|---|---|
| `services/action_queues/types.py` | `QueueDefinition` gains `short_label`. Add `HomeGroup` and `STAGE_GROUP` (stage → group). |
| `services/action_queues/registry.py` | `short_label` for each queue. |
| `services/action_queues/sla.py` | `due_at_for(item, kind, sla_days)` and `item_status(item, kind, sla_days, now, window) -> "late" \| "soon" \| "on_time"`. `is_overdue` is re-expressed through it, with identical behaviour. |
| `services/action_queues/board.py` | `QueueSummary` gains `due_soon` and `top_owners` (default-valued, so existing callers are unchanged). `summarize` counts them. Add `up_next()`. |
| `services/action_queues/done.py` | **new**. `RULES`, one per completing act, each naming the queues it drains; `done_by_day(db, user, role, today)`. |
| `services/home.py` | **new**. Composes one summary pass, snapshot deltas, done counts, plan progress and app badges. Cached through `count_cache`, keyed like the board. |
| `schemas/home.py`, `api/home.py` | **new**. A thin router, registered in `main.py`. |
| `core/config.py` | `home_due_soon_days: int = 3`. |

**No migration.** Snapshots already exist, and "done" reads existing columns. If `EXPLAIN` on production-sized data shows the done queries scanning, the remedy is composite `(actor, timestamp)` indexes in one Alembic migration with a downgrade. That gets decided on measurement, not up front.

### 3.2 One pass

`home.summary(db, user)` builds a `QueueContext` once, fetches each of the role's queues once, and from those items derives the board summaries, the per-status counts and the owners. Plan progress is a single call to `running_month()`. Snapshot deltas are one query: this user's rows for today − 7. Done counts are about 8 grouped queries, whatever the data size. **The query count is constant in the number of sites**, and a test asserts it at two programme sizes (the pattern in `test_dashboard_query_counts.py`).

### 3.3 "Done"

**As built:** rules are defined once per *completing act*, each naming the queues it drains, not once per queue. Filing, re-filing and correcting a village are three queues but one act (a submission); a rule per queue would count it three times. The acts are the ones below.

| Queue | Done today when… |
|---|---|
| Assign sites | `HcAssignment.assigned_by = me`, `assigned_at` today |
| Review HC results | `HcTask.reviewed_by = me`, `reviewed_at` today |
| Decide re-routes | *Not counted.* `reroute_by` is the proposer; the decision records no actor. |
| Submit health checks | `HcTask.completed_at` today on my contractor's assignment |
| Fix assigned problems | `HcRemediation.closed_by = me`, `closed_at` today |
| Assign drive tests | `Assignment.assigned_by = me`, `assigned_at` today |
| Review DT results | `DriveTest.coordinator_reviewed_by` or `pm_reviewed_by = me`, that `_at` today |
| Drive-test sites / Redo | `DriveTest.submitted_at` today on my contractor's assignment |
| File / Re-file / Correct (ICT, CRA) | submission `submitted_by = me`, `submitted_at` today |
| Validate contractor filings | submission `reviewed_by = me`, `reviewed_at` today |
| Follow up with ICT/CRA | *Not counted.* The item leaves the queue when the authority answers, not by the PM's act. |
| Approve plans | `ContractorMonthlyPlan.decided_by = me`, `decided_at` today |
| Validate CPM changes | `CpmChangeRequest.decided_by = me`, `decided_at` today |
| Submit monthly plan | `ContractorMonthlyPlan.submitted_by = me`, `submitted_at` today |

"Today" and "yesterday" are Tehran calendar days (`jalali.TEHRAN`). Counts are actions, not distinct items: a plan approved and re-approved counts twice, as the person did two things.

### 3.4 Snapshot deltas

`pending_week_delta = live pending − Σ count` of this user's `action_daily_snapshot` rows for today − 7, and the same for overdue. No snapshot that day (a new user, or a cron gap) gives `null`, and the chip is not drawn. Nothing is extrapolated.

## 4. Tokens

Added to `:root` in `app.css`. The brand block is the only thing a tenant changes.

```css
/* Tenant brand: the only per-operator values (lib/theme.js DEFAULT_BRAND) */
--brand: #2563EB;  --brand-hover: #1D4ED8;  --brand-soft: #EFF6FF;
--brand-ink: #1E3A8A;  --brand-950: #172554;
/* Home neutrals and status (fixed) */
--h-ink: #111113;  --h-ink-2: #3F3F46;  --h-muted: #5F5F6B;  --h-faint: #6B6B76;
--h-canvas: #F0F0F2;  --h-line: #EAEAEE;  --h-dot: #DCDCE2;  --h-dot-ring: #B9B9C3;
--late-ink: #B91C1C;  --late-soft: #FEE2E2;  --late-dot: #E5484D;
--soon-ink: #B45309;  --soon-soft: #FEF3C7;  --soon-dot: #F5A524;
--h-radius-card: 24px;  --h-radius-hero: 18px;  --h-radius-row: 16px;
--font-home: 'Manrope', 'Vazirmatn', sans-serif;
/* Soft round icons: --tint-{blue,violet,teal,slate,red,amber}-{from,to,icon} */
```

**White-label rule.** Brand appears only on the logo, the one primary button, the Up-next highlight, the hero tile and the focus ring. Status, data and neutrals never change per tenant.

## 5. Frontend

### 5.1 Component tree

```
App.jsx  route /home  (RequireAuth, outside <Layout>)
└─ pages/Home.jsx                    data load, state machine, ⌘K
   └─ home/HomeShell.jsx             grid: header / main+aside / footer; 100dvh, no scroll
      ├─ home/HomeHeader.jsx         BrandMark, SearchPill, HelpButton?, AccountMenu (reused)
      ├─ main
      │  ├─ home/Greeting.jsx        eyebrow (Gregorian date · role), "Good morning, Mina", View reports
      │  ├─ home/KpiStrip.jsx        HeroTile + KpiCell×3 + TrendChip
      │  └─ home/YourWork.jsx        heading, SLA label, legend
      │     └─ home/WorkCard.jsx ×N  header (SoftIcon, title, ↗), body scrolls
      │        ├─ home/QueueRow.jsx  label, StatusTag, count, <ItemDots>, owners · age
      │        ├─ home/PlanProgress.jsx   (Plans card only) dot grid / meter
      │        └─ footer button  (primary only in the Up-next card)
      ├─ home/AppsPanel.jsx          groups from NAV_SECTIONS[].app, badges, Browse all → AllAppsDrawer
      └─ home/HomeFooter.jsx         status, "Data as of HH:MM", Help, Privacy, version
components/ItemDots.jsx              THE dot rule: ≤30 → dots, >30 → segmented bar
components/SoftIcon.jsx              tinted round icon (Home-scoped exception)
lib/theme.js                         DEFAULT_BRAND, applyBrand()
lib/greeting.js                      greetingFor(date), gregorianLabel(date) — Tehran time
styles/home.css                      everything under .uep-home
```

`AccountMenu` moves out of `Layout.jsx` into `components/AccountMenu.jsx` with no behaviour change, so the Home header reuses it rather than copying it.

### 5.2 States

- **Loading:** skeletons with the final geometry: a hero tile, three cells, three cards of two rows each, and the Apps panel. No layout shift (Playwright compares element boxes before and after load).
- **Empty** (`pending == 0`): the cards area becomes "Nothing waiting on you", with Done today still shown.
- **Error:** a Cobalt error banner with Retry, inside the main area. The header, Apps panel and footer still render.
- **403:** the route redirects to `homeFor(role)`, so it can only happen if roles drift. It shows "Home isn't available for your role" with a link to that landing.

### 5.3 Accessibility

- The dots and bar are `aria-hidden`. Their row link's label carries "Test review, 9 items: 6 on time, 0 due soon, 3 late, oldest 21 days".
- Tags carry an icon and words. The legend is text.
- Tab order: header → greeting → KPI → cards left to right (rows, then button) → Apps → footer.
- Focus rings use `--brand`.
- Motion: card hover lift (amendment F) and a 200ms number fade, via the existing `fadeUp`/`stagger`. Nothing moves under `prefers-reduced-motion`.

### 5.4 Fit

At 1280×800 the main column is 1280 − 64 − 300 − 24 = **892px**, so each card is about 286px wide. The dot rows wrap (11px dots, 4px gap, so 30 dots is 3 rows at most). Cards scroll their rows internally; the document never scrolls. Below 1180px wide the Apps panel moves under the cards and the main area scrolls inside `.uep-home-main`.

## 6. Routing

- `homeFor()`: `ACTION_CENTER_ROLES` → `/home`. Regional Manager, Viewer and Admin are unchanged.
- `/action-center` stays the full board.
- The sidebar gets **Home** (house icon) at the top of *Today* for the same roles.
- Every row, ↗ and footer button links to a ticket `url`. ↗ and the footer button use the card's top-ranked ticket.

## 7. Tests

**Backend (pytest)**
- `item_status` window edges: due in exactly 3d (soon), 3d+1s (on time), past due by 1s (late, not soon), and the SLA-day and due-date kinds.
- `up_next` tie-breaks: late → oldest → count → registry order, and nothing pending → `None`.
- Week deltas: a snapshot present, absent (`null`), and present with a different queue set.
- Owners per role: a contractor sees no foreign owner; a coordinator only contractors in their provinces.
- `app_badges` sum equals ticket sum, and each badge equals the sum of its tickets.
- Done counts per queue rule, Tehran midnight boundary, and someone else's act not counted.
- Query count: the same at 1× and 2× programme size.
- 403 for Regional Manager, Viewer and Admin; 200 for the four roles.
- The `/action-center/board` response is byte-for-byte unchanged (a golden test).

**Frontend (Vitest + Testing Library)**
- `ItemDots` at 30 (dots) and 31 (bar), with its aria label.
- Exactly one `.btn-primary` on the page, and it is in the Up-next card.
- The Up-next highlight follows `up_next` from the API.
- Empty, loading, error and 403 states.
- Apps filtered by role (contractor vs PM), with badges from `app_badges`.
- `greetingFor` boundaries (05:00, 12:00, 18:00 Tehran).

**E2E (Playwright, mocked API as existing specs do)**
- A PM lands on `/home`; there is no document scroll at 1440×900 or 1280×800; "Start with …" navigates to the ticket URL.
- A visual snapshot at 1440×900.

## 8. Commits

1. `sla`: per-item status and due-soon window, plus summary counts (tests)
2. `board`: the up-next rule (tests)
3. `done.py`: done rules per queue (tests)
4. `GET /home/summary`, its schema and service (tests: 403, badges, deltas, owners, query count, board golden)
5. Tokens, Manrope files, `theme.js`
6. `ItemDots` and `SoftIcon` (tests)
7. `AccountMenu` extracted from `Layout` (no behaviour change)
8. The Home page and its states (tests)
9. Routing, the nav `app` metadata, the sidebar Home item (tests)
10. E2E and the visual snapshot
11. Docs: `ARCHITECTURE.md` §5f, `design-system-cobalt.md`, `CHANGELOG.md`

## 9. Trade-offs and risks

- **Derived "done" vs an event table.** Derived needs no migration and no new write path that could be forgotten. In exchange, two queues aren't counted and the rule is per table. An event table would be exact but needs every write path instrumented. Derived is the right size for now.
- **Owner names vs the design's initials.** The design's initials can't be made truthfully from Farsi company names. Names are longer, so they truncate with an ellipsis and the full list is in the title.
- **"Mehr plan" vs "October plan".** Plans are Shamsi months, and a Gregorian label would be wrong for 22 days of every month.
- **Search pill.** It is deliberately reduced to sites and Work Items until a real search exists.
- **The 300ms target.** Board builds already list items, and plan progress is a pass over work items. Both are cached for a few seconds per user. I will measure on the largest seed available and report the real number. I cannot verify production-sized data from here.
- **The Manrope files** have to be downloaded once (OFL, from the official release) into `assets/fonts/`. I'll ask before downloading.

## UEP-02: `GET /api/v1/me/home`

The final Home and the shell read one response. It is `GET /home/summary`
(below) plus:

| Field | Meaning |
|---|---|
| `system.status` | `normal`, or `degraded` when the database does not answer |
| `system.checked_at` | When that was checked |
| `version` | The UEP version for the footer |
| `groups[].tickets[].owner_type` | `contractors`, `coordinators` or `teams`; null when nobody is named |
| `groups[].tickets[].oldest_days` | Whole days the oldest item has waited |

The summary part is cached per user (`count_cache`, emptied on every
commit); the status is checked on each call. The Acceptance card now also
carries the coordinator's `ict_to_validate` / `cra_to_validate` queues, and
empty rows are no longer kept: an empty row, and a card with none, is hidden.

The trends come from the existing nightly `action_daily_snapshot` job
(`jobs/daily_digest.py` → `action_digest.run`); until 14 days of rows exist a
sparkline draws only the days it has.
