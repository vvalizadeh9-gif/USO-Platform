# UEP navigation model and app registry (UEP-02)

## The model (UEP-47, Design C)

The rule for every page, now and later: **the rail is the app chrome, the
header is the page.**

- **Rail (`shell/AppRail.jsx`), shown on every desktop page except Home, 208px, the same sizes as the framed pages' side bar.**
  Home has its own top bar on its band instead (UEP-73, `uep-home.md`).
  A page listed in `FRAMED_PAGES` (`shell/framedPages.js`: Insights with the Drive test dashboard, Acceptance, Explorer and Drive test)
  has the Insights side bar (`shell/InsightsSideBar.jsx`) and its own top bar, and is
  light only.
  Top: the yellow UEP mark (links to Home), the app launcher and the collapse
  button (`RailBrand.jsx`). Middle: Home, then inside an app the app's tile
  and name and its pages as rows with a line icon (section names
  in bold 14px ink) with their pending counts, grey or a red pill when
  late. Bottom,
  under a line (`RailGlobal.jsx`): notifications, a **Light | Dark**
  segmented switch (the single icon button when collapsed) and the account
  row. Below 1380px, or when collapsed with the toggle (remembered
  per browser; the user's pick wins), it is a 56px icon rail: labels are
  visually hidden but still read out, and each item shows a tooltip. The
  width slides 56 ↔ 208px in 200ms.
- **Page header (`components/PageHeader.jsx`), one row, 52px.** No other bar
  sits above it.
- **Phone (`phone/PhoneShell.jsx`, UEP-93).** Pages of its own with a bar of three:
  Home, Explorer and Insights, only those the person has (`phone/start.js`).
  `App.jsx` chooses for each address: `bothPages(computer, phone)`, or
  `computerPage(computer)` for work, which a phone answers with "Open this on
  the computer". A new page has to choose one of the two.
- **Theme (`shell/theme.js`), app-wide.** One stored pick (`uep-theme`); it
  follows the system until the user picks, and is applied as `body.light` /
  `body.dark` (never CSS `light-dark()` alone). The rail and header use the
  `--uep-chrome-*` tokens; pages read the body class (other pages' content is light until their own
  design-system ticket). Home is light only and leaves the pick stored (UEP-73).
- **Colour (UEP-49).** MTN neutrals (ink `#202020`, greys), soft charcoal in
  dark. MTN yellow only on the logo and the current rail item; red only for late. App colours only in the app icons. Pressed
  filter pills and the selected tab use neutral ink (`--uep-chrome-solid`);
  the focus ring is ink. Type is Inter at 400 and 600 only. A theme
  switch cross-fades the chrome in 150ms; all motion is off under reduced
  motion.

### Page header slots

Always in this order, left to right:

| Slot | Content | Rule |
|---|---|---|
| Title | Breadcrumb line (12px: the app from `crumbsFor()`, then `note` such as "Totals as of today", then the freshness label) over the page title (20px, 600, the page's `<h1>`) | The shell passes the crumbs through `ShellContext` (`shell/shellContext.js`); a record page still adds its own crumb with `usePageCrumb`. |
| Tabs | `tabs`: a segmented control right after the title, links (`[{ id, label, to }]`) or the page's own `<Tabs>`; `tabsEnd` after it | Optional. Inline, so a tabbed page is 52px too. |
| (legacy) | `filters`: the old inline scope controls | Still drawn so nothing breaks, with a dev console warning; each page moves to the popover in its own ticket. |
| (spacer) | | Pushes the rest right. |
| Search | `GlobalSearch`, 280px, 420px while focused, `Ctrl K` / `⌘K` hint | `Ctrl K`, `⌘K` and `/` focus it from anywhere (a page's own `/` search, like Explorer's, wins). `search={false}` only on a page with no search. |
| Filters | One button: filter icon and the scope summary, values that differ from the defaults in bold; truncates, full text in `title` | `filterSummary`, `filterGroups` (`[{ id, label, options: [{ value, label }], value, onChange }]`), `onResetFilters`. A 340px popover, aligned right: "Filters", Reset, one pill group per filter; a click applies at once. Focus moves in on open and back to the button on Esc. |
| Actions | Icon buttons (`.uep-page-header-btn`, 32px); Refresh from `freshness.onRefresh` | Export goes last. |

Controls are 32px high; type is 16px (title), 12.5px (controls) and 11.5px
(breadcrumb), never below 11px. A page that renders no `PageHeader` yet gets a
plain one from the shell (breadcrumb, the page name, search), so search is
reachable everywhere; its title is not an `<h1>` because the page keeps its
own.

## Header search (UEP-12)

Since UEP-47 the field sits in the page header's Search slot at 280px
(420px focused, 32px high); the rest of this section still describes its
results, keys and motion.

`shell/GlobalSearch.jsx` (state and keyboard), `shell/SearchOption.jsx` (a
result row), `shell/searchLook.js` (group icons and tones, matched text),
styles in `styles/shell.css`. What it finds, its routes, the 200ms debounce
and the role scoping are unchanged; only the presentation moved.

**Field.** Centred in a flex zone between the logo and the avatar.

| State | Look |
|---|---|
| Rest | 480px × 36px (`--uep-header-search-width`, `--uep-header-search-height`), radius 8, `--uep-search-fill`, no visible border (1px transparent), icon and placeholder `--uep-text-3`, a `Ctrl K` / `⌘ K` hint |
| Hover | `--uep-search-fill-hover` |
| Focused | 640px (`--uep-header-search-width-open`), white, `--uep-accent` border and `--uep-focus-ring` (the focus indicator: the input's own outline is off), cobalt icon; the hint cross-fades to `Esc`, the old one moving 3px up and the new one coming from 3px below |

Below 760px the hint is hidden and the open field takes the whole zone. Width
grows over 240ms (`--uep-ease-standard`); colours change over 160ms
(`--uep-ease-productive`).

**Results panel.** 6px under the field, as wide as the open field, radius
12, `--uep-shadow-search`; the list is at most `min(60vh, 460px)` and scrolls
inside. It enters (fade 180ms, rise from `translateY(-6px) scale(.985)` over
240ms, origin top centre) and leaves faster (120ms, `--uep-ease-exit`). It
stays mounted with `data-state="showing|hidden"` and is `inert` and
`aria-hidden` while hidden, so it never pops off mid-animation.

- Groups: "Apps and pages", "Sites", "Villages", "Provinces", "Contractors",
  "People" (12px/600). "Search all sites for “…”" is last, for roles that can
  open Explorer.
- Rows (42px): a 28px tile with the group's line icon in an app hue
  (pages and people neutral, sites Drive test teal, villages Acceptance
  violet, provinces and contractors Insights blue, "Search all sites"
  cobalt), the label with the matched text in 600 cobalt, the meta right
  after it, and a cobalt Enter arrow on the active row. Persian labels and
  meta parts are Vazirmatn inside `<bdi>`, so "کرمان · Acceptance" never
  reorders. Each option is named by its label and meta (`aria-label`).
- One `--uep-accent-tint` highlight behind the rows slides to the active row
  (120ms); it jumps when the list changes. Hover moves it; ↑ ↓ move it and
  scroll the row into view.
- Rows rise 4px and fade in (220ms, 14ms apart, first 10) when the panel
  opens and when a group first appears, such as server results landing.
  Typing within groups already shown does not replay it.
- Loading is a 2px cobalt line across the panel's top edge (900ms loop); a
  visually hidden `role="status"` says "Searching…".
- A footer lists ↑ ↓ Move · ↵ Open · Esc Close (`aria-hidden`).

**Keys.** Ctrl K / ⌘ K focuses and selects. ↑ ↓ cycle, Enter opens the active
result (or the first). **Esc** clears the text if there is any (the field
stays focused and open); on an empty field it leaves it, and the field
shrinks back.

**Reduced motion.** Width, panel, highlight and hint changes take 1ms, rows
do not stagger, and the loading line stands still at 40%.

## The registry

`frontend/src/shell/appRegistry.js` declares every app:

| Field | Meaning |
|---|---|
| `id`, `name`, `description` | Identity and the one-line description |
| `icon` | An icon name from `components/icons.js` |
| `tint` | CSS custom property for the card-header tint |
| `group` | `rollout`, `planning`, `insights` or `platform` |
| `roles` | Who sees the app (absent: everyone) |
| `pages[]` | `id`, `label`, `route`, `roles`, `queues`, `divider`, `also` |

`pages[].queues` is the page's count query: the Home queue keys whose counts
it sums (`'*'` for all of them). Counts are read from the one `GET /me/home`
response (`shell/HomeData.jsx`), so a rail count, an Apps-panel pill, a card
total and a KPI can never disagree.

`pages[].divider` draws a 1px rule under the page in the rail, setting it apart
from the queue pages below. No app uses it since UEP-16.

The Drive test app has no Dashboard in its rail since UEP-11: the Drive Test
dashboard (`/reports/drive-test`) is Insights → Dashboards, and the app opens
on its first page for the role through `appRoute` (staff and contractors: Health
check; category owners: Fix queue). Its side bar is in the next section. **Explorer** (`/explorer`) is the site list, with a page per
site (`/explorer/sites/:id`), both without the rail; `/work-items` and
`/work-items/:id` redirect there.

Since UEP-82 the Acceptance app opens on **ICT results** (`/filing/ict`; UEP-16:
Filing, `/my-work`), a team on **My basket**. The
Acceptance dashboard (`/reports/acceptance`) is Insights → Acceptance
dashboard only. Its address carries `?tab=village|ict|cra`,
`?year=1405` (default the current Shamsi year) and `?month=1405-07`.

The launcher, the Apps panel and every rail are generated from this list with
`appsFor(role)`. The rail's active page is the page whose route best matches
the URL (`locate`): same path, and the most query params in common. A page's
`also` routes make it active too, matched on their path and exact `tab`.

### Drive test side bar (UEP-83)

Drawn in the frame of the Insights pages (`shell/framedPages.js`). A page is the
URL's `?tab=`, a list on it `?view=` (`lib/dtAppAddress.js`):

| Section | Entry | Route | Views | Count |
|---|---|---|---|---|
| Health check | Assignment | `/health-check?tab=assign` | to assign, `history` (batches) | `hc_assign` |
| | Review | `/health-check?tab=checks` | `decide`, `yours`, `teams`, `moved`, `done`, `fixed` | `hc_review`, `hc_reroutes` |
| Drive test | Assignment | `/drive-test?tab=assign` | to assign, `history` (batches) | `dt_assign` |
| | Review | `/drive-test?tab=tests` | `review`, `history` | `dt_review` |
| | Submissions | `/submissions` | `ready`, `batches` (`villages` for a coordinator who only reads); `follow-up` and `no-ssv` open them filtered; a batch is `/submissions/batches/:number` | `submit_to_ict` |
| | Repeat drive tests | `/drive-test?tab=repeat` | | |
| Sites | Site history | `/drive-test?tab=history` | `sites`, `mine` | |
| Your work (contractor) | Health check | `/my-health-check` | | `hc_submit` |
| | Drive tests | `/my-drive-tests` | batches, `?tab=todo` (sites), sent | `dt_todo`, `dt_redo` |

Page names only, no page icons, in rows of 36px (UEP-120). A contractor reads what went to
ICT in Explorer; `/my-submissions` goes there.

The problem sites are views of Review since UEP-130 (`yours`, `teams`, `moved`,
`fixed`), only for the PM and the assignment owner; `remediation` and `reroutes`
go there. See `fix-queue.md`.

Older addresses go to the page they mean and keep `?q=` and late: `pool`,
`basket`, `running`, `review`, `results`, `reroutes`, `history`, `dt-assign`
and `dt-review` on Health check; `assignment`, `in-progress`, `sent-back`,
`review` and `done` on Drive test. A team sees only its Fix queue
(`/my-fix-queue`), which keeps the older look.

### Monthly plan rail

| Rail item | Route | Roles | Count |
|---|---|---|---|
| Next month | `/monthly-plan` (also `?tab=plans`, `?tab=approvals`, `?tab=internal`) | everyone with the app | `plans_approve`, `pip_answer`, `plan_submit` |
| This month | `/monthly-plan?tab=run` | PM, Coordinator, RegionalManager, Viewer | — |
| History | `/monthly-plan?tab=history` | PM, Coordinator, RegionalManager, Viewer | — |

Next month is the PM's board, a coordinator's own PIP or a contractor's own
target. See ARCHITECTURE §5h.

### Admin side bar (UEP-84)

Drawn in the frame of the Insights pages. Today, People, Contractors, SLA,
Problem categories, Reasons, Data, Sign-in page and System; the addresses are in
[docs/admin.md](../admin.md). Its one count is on Today (`admin_today`): the kinds
of thing that wait, from `GET /admin/today` (`shell/adminToday.js`), read apart from
`/me/home`.

An Admin has the Admin app and no Data app. PM and Viewer have no Admin app: the pages they
may open are listed under **Data** (`adminDuplicate` in the registry), beside
Province owners. User activity is there for the PM only (UEP-124). Old `/admin?tab=` addresses open the new page.

### Roles performance tabs (UEP-09)

Insights' *Roles performance* item opens `/reports/kpi`, which lands on the
role's first tab:

| Tab | Route | Roles |
|---|---|---|
| Month | `/reports/kpi/month` (`?month=YYYY-MM&measure=`) | PM, Viewer |
| Area / My area | `/reports/kpi/area` (`?lens=&key=&measure=`) | PM, Viewer / RegionalManager, Coordinator, Contractor |
| Map | `/reports/kpi/map` | everyone with the page |

Any other tab, including the removed `/reports/kpi/performance` and
`/reports/kpi/compare`, redirects to the role's first tab and keeps `?lens=&key=`.
A Month owner opens `/reports/kpi/area?lens=&key=`; an Area row opens
Lifecycle Gaps with `?lens=&key=`. Month reads `GET /kpi/month?by=owners`
(three owner lists per row in one call); Area reads `GET /kpi/area`, whose rows
carry `measures: {onair, dt, full, ict, cra}` with `totals` and `national`
(see docs/design/roles-performance-api.md).

### Adding an app or a page

1. Add the app (or the page) to `APPS`. Give it roles and, if it has pending
   work, the queue keys behind it.
2. Add its route in `App.jsx`, inside the shell route.
3. Add its icon to `components/insights-kit/glyphs.js` if it needs a new one, and its
   tile colour to `styles/uep-tokens.css` (and `design/tokens.js`).

The shell is not touched.

## Not mapped yet

The Action Center has no "Due soon" or "Done" view (both open the whole
board). Those pages appear once the screens exist.

## One count per queue (UEP-13)

For every queue, the Home work-card row, the app-rail badge and the page
header show the same number: the items waiting on the signed-in user, read
from the queue's `count` in `GET /me/home`. Pages with a header count
(`PageHeading`) read that field through
`useHomeData().counts`. A page that
lists more than the waiting items shows the wider list as a filter with its
own count, never under the same name (`pool_total` in an API).

| Queue key | Where | Counts |
|---|---|---|
| `hc_assign` | Health check assignment | Sites on air with no health check assigned, in the user's scope |
| `hc_review` | Health check review | Submitted health-check results nobody has reviewed |
| `hc_reroutes` | Waiting for you (Review) | Problem sites that wait for the PM or the assignment owner: sent with no team, or reported fixed and to confirm |
| `hc_submit` | HC check (contractor) | Health checks assigned to the contractor and not submitted |
| `hc_fixes` | Fix queue | Open fixes owned by the user's role |
| `dt_assign` | Drive test assignment | Confirmed-Ready sites with no official drive-test assignment |
| `dt_review` | Drive test review | Submitted drive tests awaiting the PM/Coordinator's decision |
| `dt_todo` / `dt_redo` | In progress (contractor) | Drive tests with the contractor / sent back to them |
| `ict_*` / `cra_*` | Home, digest | My Work buckets, per authority |
| `acceptance_filing` | Filing (rail and header only) | Villages in any of Filing's buckets, each once (`my_work_query.filing_predicate`); a rail-only queue (`types.RAIL_QUEUES`), sent as `rail_tickets` in `/me/home` and shown on no Home card |
| `ict_to_validate` / `cra_to_validate` | ICT / CRA validation (PM, Coordinator) | Contractor filings waiting for that authority, SLA step `validate`; the page header and Home row read the same number |
| `plans_approve` | Monthly plan › Next month (PM) | PIPs a coordinator commented on, waiting for the PM |
| `pip_answer` | Monthly plan (coordinator) | Own PIPs to confirm or comment on |
| `cpm_changes` | Data › CPM changes (Admin's Today) | CPM change requests pending validation, in scope |
| `plan_submit` | Monthly plan (contractor) | Streams of next month without a shared target or a PIP |

## Where things live (UEP-13)

- **Explorer** is its own app, first in Rollout (Drive test roles). Its two
  pages have no side bar (UEP-81): their top bar has the UEP mark (to Home), its
  own search, History, Export, Pause and the account. A site page goes back to
  the list, with its filters and its place, by the arrow before its name.
- **Insights** rail: Drive test dashboard · Acceptance dashboard · Roles
  performance · Lifecycle gaps · Exports.
- **Acceptance** side bar (UEP-82, drawn in the frame of the Insights pages):
  **Results**: ICT results (`/filing/ict`), CRA results (`/filing/cra`);
  **Validation**, PM and coordinators only: ICT validation, CRA validation. A
  team sees only My basket (`/acceptance/basket`). Fill by letter is a button on
  the results pages, not an entry. `shell/framedPages.js` lists the routes.
- Before that, the **Acceptance** rail (UEP-16): Filing (`/my-work`, tile
  `--uep-app-acceptance`, icon `edit`) · ICT validation (`/validation/ict`,
  tile `--uep-ict`) · CRA validation (`/validation/cra`, tile `--uep-cra`),
  both `task--approved` and PM / Coordinator only. No Dashboard (Insights
  keeps it) and no Letters. Old links: `/my-work?tab=filled` →
  `/validation/ict`, `/my-work?tab=all` → `/my-work`; `/acceptance` and
  `/my-acceptance` → `/my-work`; any other `/validation/*` → ICT.
- **Monthly plan**, **Admin** and **Data** draw no tab bar of their own; the
  rail is the menu and the page title is the rail label.
- Lifecycle gaps has no map tab; `/reports/gaps?tab=map` goes to Roles
  performance › Map, the only map.
- **Drive test**: the title of a page is its own name (Health check assignment,
  Drive test review), its views stand beside it (UEP-83).
