# UEP design system: Unity shapes, MTN colours

Locked by Vahid on 21 December 2026 with the sign-in page. Every UEP page redesigned from now on uses this. It replaces the Plex/Carbon, Untitled UI and Signal looks.

- Live example: https://claude.ai/artifact/QLDWxBd4UWcxdQkjnaPMzy
- Tokens: `unity-tokens.css` (same folder)
- Sign-in source: `../login-unity/`

## Rules
1. Desktop only, light theme only.
2. Yellow is for one large area or the current item. Never yellow text on white, never white text on yellow.
3. The main button is ink with white text. One main button per view.
4. Links are bold ink with no underline. Hover adds a soft yellow background.
5. Red and green only mean error and success, always with an icon or words.
6. Few colours. A new colour needs a reason.

## Compact size (UEP-103, approved by Vahid, 27 December 2026)

The size standard of every page on a computer, for every user, with no setting. It replaces the sizes written in older parts of this file, the 90% page rule (UEP-96) and "nothing below 14px". Phones and the sign-in page keep their own sizes.

| Part | Size |
|---|---|
| Text | 13px; small labels and units 12px, never less |
| Card title | 16px |
| Page title | 22 / 28 |
| Large numbers | about 24px |
| Rows, buttons, fields, filters | 32px high |
| Side bar | 200px, one line per page, rows 32px |
| Boxes, padding, icons | about four fifths of the older sizes |

- **Text shrank less than boxes.** A column or field that holds words is sized for its words (about 0.93 of the older width), not scaled with the padding.
- **Semibold** only for titles, the current choice and the main numbers. Buttons and names are medium.
- **A target is at least 24px high,** also where it looks smaller.
- **A chart does not stretch** to fill a tall screen.

## Colour
| Use | Value | Contrast |
|---|---|---|
| MTN yellow | `#FFCC00` | ink on it 11.5 |
| Pale layer / halo / soft / soft hover | `#FFE88F` / `#FFE07A` / `#FFF6D1` / `#FFEDAA` | ink on soft 16.0 |
| Ink | `#1A1A1A` | white on it 17.4 |
| Secondary text | `#5C5C57` | 6.7 on white, 5.8 on `#EEEEEA` |
| Field outline | `#85857D` | 3.7 on white, 3.5 on `#F7F7F4` |
| Divider / disabled / fill | `#E6E6E1` / `#EEEEEA` / `#F7F7F4` | |
| Error / success | `#C02A30` / `#0B7A5B` | 5.8 / 5.3 on white |

## Type
Poppins 600 for titles, Inter 400/500/600 for everything else, Vazirmatn for Farsi. Self-hosted, never from a CDN.

| Role | Size / line |
|---|---|
| Page title on the band | clamp(34px, 2.8vw, 44px), 36px on short screens / 1.15, spacing -0.025em |
| Card title | 22 / 28, spacing -0.01em |
| Body, fields, buttons | 16 / 24 |
| Lead text | 14 / 24 |
| Labels, links, notices, footer | 14 / 20 |

On sign-in only the links under the card are 13px, the rest is 14px or more. Countdown and table figures use tabular numbers.

## Shape and layers
- Corners: 12 small, 12 fields and buttons, 24 cards, 32 band.
- The Unity signature is the layered yellow band: a pale layer, inset 40px each side, shows 18px below it.
- White card with one soft shadow. No borders on cards, no gradients.

## Components
- **Main button:** 44px, corner 12, ink. Hover `#3B3B38`, pressed black, arrow moves 3px. Disabled `#EEEEEA` with secondary text. Busy: a yellow line runs along the bottom. Done: green with a tick.
- **Field:** 44px, corner 12, fill `#F7F7F4`, 1px outline, icon on the left, label above. Focus: white, 2px ink outline, 4px halo. Error: 2px red outline and the message below with an icon.
- **Checkbox:** 18px, corner 7, ink when ticked.
- **Notice:** soft yellow, corner 16, icon, bold title and one line.
- **Card footer:** fill `#F7F7F4`, 13px, links on both sides.
- **Focus ring:** 3px ink, 2px offset, on everything that can be focused.
- **Icons:** one set, always beside words or with a label. In the app this is the existing `Icon` component.
  - **An app** has a full-colour icon (`art/AppArt.jsx`), with no tile behind it: Home, side bar heading, app launcher, phone.
  - **A page** has a one-colour line icon with a solid badge at the bottom right for the action (`art/pageIcons.js`). One object, one meaning: test car = drive test, heartbeat clipboard = health check, ministry = ICT, scales = CRA. A tower only where the page is about the site itself.
  - **Controls** (arrows, close, search and the like) stay Phosphor bold (`insights-kit/glyphs.js`).

## Motion: calm but alive
- Entrance once per page: titles and cards rise 4px in 0.18s together, bars grow in 0.24s. One easing that starts at once, `cubic-bezier(.23,1,.32,1)`; never one that starts slowly. Grey boxes come only when an answer takes longer than 0.22s. Durations: `--uep-mo-*` in `uep-tokens.css`.
- Between views: the new view rises like a card. Never start it from a class that is taken away later: it would play twice.
- New figures: a bar goes from its old length to the new one, when the answer is there. It never grows again from zero.
- Side panels: in from the side 0.24s, out again 0.15s (`useLeave`). Buttons: down and up in 0.12s, one rule in `shell.css`.
- Messages: `WorkToast` only, at the foot of the page in the middle.
- Only `transform` and `opacity` move (`useGlidingPill`, `GrowBar`). A new press goes on from where the eye sees the thing, it never waits for the move before.
- Nothing moves in the background of a work page (UEP-124). Home alone has the moving lines of the sign-in page, in its yellow band, with a pause button this browser remembers (UEP-127).
- **Home is alive, and true:** it reads itself every minute, says how old its figures are, names a task that came in for five seconds, and the digits roll. It never shows an event that did not happen.
- Motion that runs for more than 5 seconds needs a pause button. Reduced motion turns all of it off.
- Changing page on a computer is one view transition (`shell/pageTurn.js`): the old page stays until the next one is drawn, at most 0.32s, then fades in 0.18s over it, and the side bar slides in 0.26s. It is the page's one entrance: the page's own entrance does not play after it.
- A page seen before opens with its last answer while the new one is read (`lib/readMemory.js`). A list page passes a `memo` name to `useLoad`; a write in the tab, sign-out or an access change forgets everything.
- Not allowed: bounce, shake, floating objects, 3D scenes, lifting on hover.

## Backgrounds already rejected
3D village, drawn towers or networks, hexagon cells, radio arcs, radio wave, ovals, warm light, slanted folds, horizon curve, and a fully still page. On 1 January 2027 also: gradients ("1 + 7"), a warm grey `#e3e1dc`, a white or black top bar, a live map of Iran and large numbers on the yellow.

## Work pages (decided on Home, 21 December 2026)
Example: https://claude.ai/artifact/QaiPjYrGaGxYVwgRHRn5wG, source `../home-unity-9/`.

- **Sizes are fixed.** A page does not scale with the screen: no zoom, no `transform: scale`. The sizes are those of "Compact size" below.
- Content is at most 1720px wide, 32px sides, equal columns with 16px gaps.
- **Type (Home, made smaller on 22 December):** greeting Poppins 600 26/34, section heading 15/24, card name 16/22, counts 20/32 tabular. Row names Inter 700 14/20, sub text 13/18, late label 12/20.
- **Check every page at 1536x730 and 1280x585:** that is what a 1920x1080 laptop gives at Windows 125% and 150%.
- **Controls (Home):** 36px high. App tiles 38px, corner 10. Cards corner 20, boxes 12, small labels 8.
- **Ground** behind white cards: `#F1F1ED`.
- **Status:** late is `#C02A30`, as a dot or a label on `#FDECEC`. Due soon is a ring in `#8F4E00`. On time is `#5C5C57`. Red is only for the viewer's own late work, grey for work others hold.
- **Clear box on the band:** white at 34%, 1px white line, corner 16. The chosen item turns white.
- **Card:** white, no pastel header, the app's icon, a round arrow button, thin lines between rows. No boxes inside cards.
- **App colours** are in the app icons themselves (`art/AppArt.jsx`), 34px on Home.

## Insights pages (decided on the Drive test page, 22 December 2026)

**Start every next screen from this section.** Copy the frame, then fill it with the new page's own content.

- Live example: https://claude.ai/artifact/U8DDfZqxaJGdsrS5XoQfMR
- Code: `frontend/src/components/insights-kit/` (the frame, filters, cards, charts and details drawer), `src/shell/InsightsSideBar.jsx`, `src/styles/insights-kit.css`, tokens `--uep-ik-*`. A page joins by adding its route to `FRAMED_PAGES` in `src/shell/framedPages.js` and rendering `InsightsPage`. The month chart, month card and filters are shared too (`TrendCharts`, `MonthCard`, `ListFilters`, `usePageScope`). Pages: Drive test (UEP-74), Acceptance (UEP-75, UEP-123), Status (UEP-76), Map (UEP-77), Activity (UEP-78), Ranking (UEP-79), Lifecycle gaps (UEP-80).

### Rules Vahid set
1. A newcomer understands a card in one look. If it needs a sentence, change the drawing.
2. Clean and simple wins. One kind of number on a chart, the rest in the tooltip.
3. Size a box from its content. Nothing is large only to fill space.
4. No extra data: no counts in filter lists, no percentages on the totals, no summing-up sentence.
5. Show all the parts, never "top 4 of 6".
6. The numbers of a card always add up, and match the totals.

### Frame
| Part | Value |
|---|---|
| Side bar | white, 192px at every screen size and on every page (`--uep-side-w`). Rows 36px (`--uep-side-row`), corner 10, name Inter 500 14/20 in `#5C5C57` (600 ink when current), icon 20px |
| Side bar of Insights for who starts on Rollout today, the Viewer (UEP-101, UEP-102) | Everybody else has the white side bar above. MTN yellow at the top, one band with the page. 192px as well (`--uep-ik-side-told`). Pages in white cards under the question they answer, each with a yellow 36px icon tile, its name and a line of what it shows (`QUESTIONS` in `shell/pageGroups.js`). Current page: ink with a yellow tile. From seven pages the cards share the height. Styles: `insights-side.css` |
| Group caption | a heading: Inter 700 14/20 in ink, 14px above it |
| Current page | solid `#FFCC00` with ink text. Hover on the others: `#F7F7F4` |
| App name | the app's icon in full colour, 26px, Poppins 600 16/24 |
| Band | `#FFDA48` (halfway between the yellow and its pale layer), `#FFF6D1` layer 18px below, inset 14px, bottom corners 32. Height: top bar + 132px. Home and sign-in keep `#FFCC00` |
| Waves | the locked lines. Here they move once, under 5 seconds, then rest, so there is no pause button |
| Top bar | 64px (56 on screens up to 800px high): search 360px (320 on laptops) with Ctrl K, then Export, notifications, account. Icon buttons 40px, corner 12, hover `#FFE88F` |
| Title row | 48px: page title Poppins 600 32/40 (28/36 up to 1340px), filters on the right |
| Content | max 1720px, sides 32, gaps 16 (20 on large screens), 28 to 56px free at the bottom |
| Ground | `#F1F1ED` |

Large screen here means at least 1500px wide and 900px high.

### Filters and lists
- Always visible in the title row. Never behind a button.
- Two choices: both shown as words. The chosen one is a solid ink pill, corner 16.
- More choices: field 40px, corner 16, white at 50%, arrow on the right. A changed filter turns white. Pointed at or open: white with a 2px ink line. An x clears all.
- List: white card 8px below, corner 24, 1px line, 8px padding. Rows 40px, corner 12, **names only**, tick and `#FFF6D1` on the chosen one. Keyboard: arrows, Home, End, letters, Enter, Esc.
- Tabs inside a card: same pill at 36px, corner 12. No tray behind them.

### Cards
- White, corner 24, shadow `0 10px 24px -12px #1A1A1A1F`, padding 12/20/16 (16/24/20 on large screens). Title Poppins 600 20/28.
- Legend beside the title: 12px marks, corner 4, 14px grey text.
- Arrow button that opens details: round, 40px, white with a soft shadow, solid ink on hover.
- Chosen row or column: `#FFF6D1`. A chosen filter from another card is a small chip with an x in the title row.

### Colour in data: four, no more
| Colour | Meaning |
|---|---|
| Blue `#1E40AF` (pale `#9DB2E6`) | on air |
| Green `#0B7A5B` | tested, done |
| Yellow `#E0A100` | ongoing |
| Red `#C02A30` (pale `#F3C0C3`) | problem, missed, gap |

Pending and "now" are ink. Not started is grey `#85857D`. A start value is `#C4C4BC`, a basket `#D4D4CE`. Colour always comes with a name.

### Totals (KPI cards)
- One row, 120px high (132 on large screens). Name 14/20 semibold, number Poppins 600 24px (28), unit in grey, villages 14px below, then the progress line. Tile 40px (44), 36 up to 1340px.
- **No percentages.** The progress line shows the share.
- Parts of one total share one very pale yellow card (`#FFFAEA`) and are written as a sum: Pending = Ongoing + Problematic + Not started. When the parts do not add up to the total (a past year), the card is white with no signs.
- Icons are Home's app icons with a small badge, on a pale tile.
- Numbers and lines move from the old value to the new one. Pointing at a part lights its share in its total.

### Month chart
- One column per month, 34px wide, corner 6, a slim 8px bar beside it for the second value. The missed part is pale red on top, with the missed number in red above. The plan is a smooth 2.5px ink line, dotted grey after the open month.
- The open month is judged by its plan by today.
- No axis and no grid. Everything else is in the dark tooltip, on hover and on keyboard focus.
- Gap view: two 3px lines since the project began, a red band between them (10% to 28%), the gap of every month written inside, names at the line ends.

### Steps card: what we had, what came in, what went out, what is left
- Four bars: start grey, added blue with +, taken off green with −, now ink. Thin lines carry the level from one bar to the next.
- Bars 24px (28), corner 6, chart at most 176px (208) high, numbers Poppins 600 20/28 above the bars, names 14px semibold below.
- When the totals dwarf the changes, the totals are cut short and carry a white slash.

### One line each: a ranked list
- Name (112px), bar, number. Largest first, every part shown.
- Bar 18px on laptops, 24px on large screens, corner 6. **No grey track behind it.** Number Inter 600 16px, right aligned.
- A row is a button that filters the card beside it.

### Waiting time
- One column per age band, up to 38px wide, corner 6, stacked by status with 3px gaps, total above, band name below, legend at the bottom.

### Motion
As in "Motion" above, once. A filter change moves the numbers, and the bars from the old length to the new one. Reduced motion turns all of it off.

### Rejected, do not repeat
Rings and donuts as main charts, bright tiles, percentages on totals, filter pop-ups, counts in lists, large number cards, grey track behind thick bars, boxes inside cards, more than four data colours.

### Drive test (UEP-122): the newer look
Confirmed by Vahid on 31 December 2026. **Where it differs from the rules above, it is the newer rule**; a page keeps the older look until it is redrawn. Code: `pages/drivetest/dashboard/`, `styles/dt-board.css`, tokens `--uep-db-*`.

- **Order:** totals, one big chart, one thin strip for the chosen month, one card of what waits. Content 1180px wide (1440 from 1700px), 12px gaps, everything on the same 1/3 and 2/3. It fits one screen from 1366x650; the chart takes the free height, 300px at most. `noPageScroll` and `dtDashboard` check it.
- **Colour is meaning:** blue `#14536F` on air, yellow `#FFCC00` drive-tested, orange `#DF5426` problematic or behind the plan, slate `#8EA4AF` waiting, pale slate `#D3DCE0` not started. The longer the wait, the darker the shade.
- **Totals:** colour mark and name, number, percentage at the right, villages below, one bar per card. Drive-tested is a share of on air; Pending and its parts are measured against drive-tested, and the parts add up. The words "of ..." stand once per card. No icons, no lines between tiles, no movement when pointed at. A past year has no share, sum or bar for the parts, which are of now.
- **Tabs in a card** (`TabCard`): names with a yellow line under the chosen one. A tab changes only its own card. Arrow keys move between tabs.
- **Chart:** two bars a month and a black mark for the plan (faint in months to come). The distance from the plan is written on the chosen month only, the others say it in the tooltip. Gap: two lines, a pale band and the gap of every month, the chosen one larger. No Gap for a contractor's own account.
- **Month strip:** Open + On air − DT = Close as small blocks, beside "47 behind", what was planned by today and where the month ends at this pace (from day 5). For one contractor: its basket, with New, and Moved when there is any. Villages have no plan.
- **What waits:** Problematic by reason, Ongoing by contractor. One bar a line, cut into up to 1 month, 1 to 2 months, over 2 months, and no date when there is any. More than six lines: the five largest and "Others".
- **Header:** the date of the data beside the title, and one Filters button (`ListFilters`) that says what is chosen, or the year.
- **Leave out:** a percentage that is always 100, a column that repeats the bar, what Activity already shows.

### Acceptance (UEP-123): the newer look, what differs from Drive test
Confirmed by Vahid on 31 December 2026. Code: `pages/reports/accDashboard/`, `styles/acc-board.css`; the board, tiles, tabs, strip and `PairPlot` are Drive test's.
- It counts villages only, with no switch; sites are in the details panel.
- Blue is drive-tested, yellow accepted, orange rejected ("must be fixed"), slate no answer yet ("to follow up"). Every percentage is of drive-tested; they add up, and what rounds to 0 is written "<1%".
- A switch beside the title (ICT + CRA, ICT, CRA) changes the whole page. No Gap.
- Last card: with both, "Approvals missing", four lines, ICT above CRA. With one, the tabs Rejected (by reason) and No answer yet (by contractor). Waiting in up to 1 month, 1 to 3, over 3 months. No date is hatched.
- ICT by province, CRA by CRA region, in the filters and in the details.
- Narrow screens: from 1180px down the page scrolls and the cards stack. Under 768px the phone has pages of its own, see Phones.

### The other Insights pages (UEP-124): the newer look everywhere
Status, Map, Activity, Ranking, Lifecycle gaps, Contractors, Budget and Admin's User activity. `InsightsPage` with the class `is-calm`; the rules stand at the end of `insights-kit.css`, the colours are `--uep-lk-*`. Vahid's decisions, 31 December 2026 and 1 January 2027:
- **Background** (UEP-127, in place of 1 + 7): one even grey `#dde2e7` on all pages (`--uep-hm-ground`), no gradient, no band. A white field in the top bar has a thin edge (`--uep-hm-ground-edge`). Home alone has the yellow band of the sign-in page: round lower corners (24px, the one place that is rounder than 8px), a paler layer 12px below it, and the cards on its edge. No greeting on Home.
- **MTN logo:** `assets/mtn.svg`, traced from the real one. Never draw it by hand. On Home beside the word UEP, and pale, 84px, at the foot of the side bar.
- **Orange only for what needs a look.** Contractors is blue greys.
- **Map:** names only, no totals, no "behind" sentence, no column for what is short. Four colours cut between the lowest and the highest place. Done is green, pending orange.
- **Activity shows what they did**: never what waits, never a judgement.
- **Ranking:** A 90, B 80, C 70, D below; by share, then by quantity. Say which day a change is measured against.
- **User activity shows use, not performance**: quietest first, no ranks, no warnings, for the PM only.
- **Lists of the work pages** have one row size, that of *To assign*: 13px, no large number. A count stands in the line.

### Status (UEP-76): what differs
- Yellow is ongoing or waiting, red a problem or a rejection, grey not started or not sent, in every chart.
- The totals carry percentages, each a share of the step before; the three approvals share one card because they share one base.
- The scope is two lists: the kind, then the member (`SelectField` with `placeholder` and `startOpen`).
- Page styles: `src/styles/status.css`.

## Tables and comparisons (decided on the Status page, 22 December 2026)

Code: `frontend/src/pages/insights/status/` (`HoldersTable`, `NationalView`).

- **Table:** rows 40px, no lines between them, a pale hover. One thin line under the header and one above the total. Header and total stay in view, only the rows scroll.
- **Header:** 14px semibold, unit in grey beside it. It sorts; the arrow shows only on the sorted column. Largest first.
- **Numbers in a table** are a bar and a number: bar 18px, split by state with 2px gaps, number Inter 600 16px on the right. A sub-row has a 10px bar.
- **Against a national rate:** green bar = done, 2px ink line = national, pale red = the gap, percentage in red when behind. At most eleven rows per column, then a second and third column. Too few to compare: grey, last.
- **List inside a card title:** the same field as the filters, on the pale fill, at the right end.

## Not decided yet
Forms inside work pages. Decide them on the next page and add them here.

## Phones (UEP-93, 24 December 2026)

Code: `frontend/src/phone/`, styles `styles/phone.css` (prefix `pn-`, tokens `--uep-pn-*`). A phone is a screen under 768px, or a touch screen under 480px high (`phone/phoneOs.js`).

- **See and export only.** A page for work says "Open this on the computer". Never a computer page made narrow: a phone page is drawn for the phone, from the same figures and the same models.
- **Frame.** Yellow band with the title, the page, a white bar with Home, Explorer and Insights. Lists, sites and details have no bar, only a way back.
- **One screen.** A page with figures fits from 360x640. Only lists scroll, and one part of a page at most (`kit/Run`). Large text and a phone on its side may scroll.
- **Reports** are pages side by side: their names all fit under the title, a swipe or a press turns them. Months are rows, rankings are tables, choices are `Pick` (the phone's own picker) or `Words` (up to three or four short ones).
- **Nothing left out.** Everything the computer's report shows is on one of its pages or one press away.
- **Text** 14px and up. **Targets** 44px; rows of a chart 26px, when the same rows are in a list as well.
- **Icons** are the computer's own drawings and tiles.
- **iPhone and Android** differ in the back arrow, the bar and the shape of the sheets (`data-os`), nothing else.
- **Back** closes the top layer first: sheet, details, page of a report, report. Every layer is an entry of the history (`shell/history.js`).
- **Loading** is bones in the shape of the page. **Old figures** say so in one line: "No connection. Figures of 14:05".
- **Motion:** a page slides 0.3s, a sheet rises 0.25s; none when motion is reduced.

## KPI cards and status colours (closed by Vahid, 22 Dec 2026)

Live example: https://claude.ai/artifact/U8DDfZqxaJGdsrS5XoQfMR. Code: `../dt-unity-14/` (`kpis.js`, `progress.js`, `STATUS_ICON` in `icons.js`).

- One row, 136px high. On air and Drive-tested are white cards. Pending and its parts share one very pale yellow card (#FFFAEA), written as a sum: Pending = Ongoing + Problematic + Not started. For a past year the card is white and has no signs, because the parts are always as of today.
- Every card: tile, name, number of sites (main), number of villages (second), percentage of sites, slim progress line with a marker at the exact value.
- One grid for all six: same tile (44px, 42 up to 1500px wide, 38 up to 1340px), same number size (27, 26, 24), name capitals at the top edge of the tile, digits on its bottom edge.
- Icons are built from the Home app icons (mast, map pin, calendar, document, with a small badge) on Home's pale tile. No new drawing style.
- Colour lives only in the icon and the progress: on air #1E40AF, drive-tested #0B7A5B, pending #DBA400 (icon #855B00), ongoing #C96A10, problematic #A81E2B, not started #64748B. Always with a name, never colour alone.
- Motion: numbers and lines move from the old value to the new one; pointing at a part lights its share in its total. Off with reduced motion.

## Month chart (closed by Vahid, 22 Dec 2026)
Live example: https://claude.ai/artifact/U8DDfZqxaJGdsrS5XoQfMR, code in `dt-unity-22/` (`trend.js` kit, `drawings.js`).
- Card: title left, pill tabs right ("Each month", "Gap, cumulative"), legend row under the title. No sentence that sums up the chart.
- Keep it calm: one kind of number on the chart. Everything else is in the dark tooltip, on hover and on keyboard focus.
- Each month: tested column 34px wide, `#0B7A5B`, corners 6; slim on air bar 8px beside it, `#9DB2E6`; missed part on top `#F3C0C3` with the missed number in red above it.
- Plan: a smooth 2.5px ink line from Farvardin to Esfand, dotted grey after the open month. The open month is judged by its plan by today.
- Contractor: no on air. A grey column `#CCD3DC` is the basket on day 1 of the month, tests fill it from the bottom. No gap tab.
- Gap, cumulative (MTN): two 3px lines since the project began, on air `#1E40AF` and drive-tested `#0B7A5B`. The band between them is red, stronger towards today (10% to 28%), with the total gap of every month written inside in `#8F1D24`. Line names stand at the line ends. No axis, grid or legend.
- Chosen month: pale yellow column (`#FFCC00` at 16%), month name bold.
- Motion: columns grow and lines wipe in once, on load; a filter moves them to their new length. None with reduced motion.

---

# Pages not yet on the design system above

UEP-72 moved Sign-in and Change password to the system above. Every other page
still follows the foundation below until it is redesigned; where the two
differ, the system above wins for a page that has moved. Section 1 below is
about those other pages, not about the rules above.

## UEP design foundation

The look every new UEP page is built on, starting with Sign-in. The values live
in `frontend/src/styles/uep-tokens.css` (the source of truth) and are mirrored
for script in `frontend/src/design/tokens.js`; `tokens.test.js` fails if the
two disagree. Change a token there, then here.

Since UEP-13 this is the **only** design system: every page is on it. The
older "Cobalt" system (its `:root` block in `app.css`, Inter, Lucide icons and
`design-system-cobalt.md`) is retired. Tokens the Cobalt pages needed that UEP
had no name for were moved into `uep-tokens.css` under "Migrated from the
retired Cobalt block".

**Guardrails.** `npm run lint` runs ESLint (no `lucide-react` import, no hex
colour literal and no `'NNpx'` inline style in components) and stylelint
(`.stylelintrc.json`: no hex outside `uep-tokens.css`; `border-radius` and
`font-family` take tokens or `inherit` only). Radii are 4 / 8 / 12 / 999
(`--uep-radius-sm`, `-tile`/`-control`, `-card`, `-pill`); type sizes are the
`--uep-fs-*` steps. `e2e/designSystem.spec.js` checks every page's computed
fonts, colours and icons and keeps a screenshot baseline per page.

**No hard-coded colours or sizes in components.** Every value is a `--uep-*`
token. **Nothing is fetched from the internet at run time**: fonts and icons are
bundled from `node_modules` and served by UEP itself.

---

## 1. Rules

1. **Two blues.** Bright cobalt (`--uep-accent`) means *click me*: primary
   buttons, links, the active rail item, the focus ring, the logo tile. Deep
   cobalt (`--uep-brand-deep`) means *this is UEP*, and is for large brand
   surfaces only (a future splash or email header), never
   buttons or small elements. Never fill a large area with bright cobalt.
2. **Green is for Approved only.** `--uep-approved` marks the Approved status
   and nothing else.
3. **Nothing lighter than `--uep-text-3`.** Text has to stay comfortable for
   years of daily use.
4. **Flat by default.** Shadows only on popovers and menus, and on card hover.
5. **One icon set only** (Phosphor bold), through `Icon` or `Glyph`.
6. **Motion is optional.** Every non-essential animation stops under reduced
   motion.

## 2. Colour

| Token | Value | Use |
|---|---|---|
| `--uep-accent` | `#1D4ED8` | The only "click me" colour |
| `--uep-accent-hover` | `#1E40AF` | Primary button hover |
| `--uep-accent-tint` | `#E8EEFC` | Selected/active backgrounds, avatar |
| `--uep-accent-on-tint` | `#DCE6FD` | Secondary text on accent fills |
| `--uep-brand-deep` | `#0F1F4B` | Large brand surfaces only |
| `--uep-brand-wave` | `#93B2FF` | Decorative wave lines on brand-deep |
| `--uep-on-accent`, `--uep-on-brand` | `#FFFFFF` | Text on those fills |
| `--uep-text` | `#14171F` | Primary text |
| `--uep-text-2` | `#3B4250` | Secondary text |
| `--uep-text-3` | `#4B5260` | Captions, metadata (the lightest allowed) |
| `--uep-page` | `#F5F6F8` | Page background |
| `--uep-surface` | `#FFFFFF` | Cards, panels, header |
| `--uep-border` | `#E3E6EC` | Default 1px borders |
| `--uep-border-strong` | `#C9CFD9` | Inputs, secondary buttons, hover borders |
| `--uep-divider` | `#EEF0F3` | Row dividers, neutral pills |
| `--uep-danger` / `--uep-danger-tint` | `#B42318` / `#FDECEC` | Errors, late; Rejected pill |
| `--uep-approved` / `--uep-approved-tint` | `#146C2E` / `#E7F5EC` | **Approved only** |
| `--uep-filed` / `--uep-filed-tint` | `#5B21B6` / `#F1ECFB` | Filed / submitted |

App identity (tiles: white icon on the colour; tint for card headers):

| App | Tile token | Tile | Header tint |
|---|---|---|---|
| Drive test | `--uep-app-drive-test` | `#0F766E` | `#EDF6F5` |
| Acceptance | `--uep-app-acceptance` | `#6D28D9` | `#F3EFFC` |
| Monthly plan | `--uep-app-monthly-plan` | `#B45309` | `#FBF3EA` |
| Insights | `--uep-app-insights` | `#0369A1` | — |
| Data | `--uep-app-data` | `#475569` | — |
| Admin | `--uep-app-admin` | `#57534E` | — |
| Home (launcher only) | `--uep-app-home` | `#14171F` | — |

## 3. Typography

- **Inter** 400/500/600 for the whole UI (`--uep-font-sans`, falling
  back to Segoe UI). SIL OFL, from `@fontsource/inter`.
- **Vazirmatn** 400/500/600 for Persian data only: Shamsi dates (Persian
  digits) and village names (`--uep-font-persian`). Already self-hosted in
  `styles/fonts.css`.
- Scale (`--uep-fs-*`): 12 caption · 13 small · **14 body** · 15 · 16 card
  title · 18 section · 24 page title · 26 greeting · 28 (`--uep-fs-signin-title`, kept for page heads and figures) · 32 KPI. The sign-in
  title is fluid (`--uep-fs-signin-display`, 38–64px).
- Line height `--uep-lh-ui` 1.45. Headings of 22px and up track tighter:
  `--uep-tracking-heading` −0.02em, the sign-in title −0.025em.

## 4. Shape, spacing, elevation, focus

- Radius, one scale since UEP-126: **8** cards, side panels, lists · **6**
  buttons, fields, menus, tiles · **4** labels, checkboxes, small marks · **2**
  bars of charts · `--uep-radius-pill` 999 for dots, switches and faces. Every
  `--uep-*-r-*` and `--uep-*-radius-*` token holds one of these; larger corners
  named elsewhere in these documents are older. The phone keeps its own
  (`--uep-pn-r-*`).
- Spacing (`--uep-space-N`, N in px): 4 · 8 · 12 · 16 · 20 · 24 · 32 · 40 · 48
  · 56 · 64.
- Popovers and menus: `--uep-shadow-popover`. Card hover: border to
  `--uep-border-strong` plus `--uep-shadow-card-hover`.
- Focus: inputs get an `--uep-accent` border plus `--uep-focus-ring`; buttons
  and links get a 2px accent outline at 2px offset.

## 5. Icons: one line set, Phosphor bold

Every line icon in UEP is Phosphor bold (MIT), so a page, a tool or a status has
the same drawing everywhere: side bars, launcher, search and page content.
`components/insights-kit/glyphs.js` holds the paths. `<Glyph name>` draws them on
the framed pages and `<Icon name="user" size={18} />` anywhere else, in
`currentColor`. `Icon` also knows the older names below, kept as names only, and is
hidden from assistive technology unless given a `label`. Sizes: 16, 18 or 20
inline; 20 in side bars. An app's own icon is the two-tone drawing in
`components/AppGlyph.jsx`, on Home, in the side bars and in the launcher.
A page's icon is its `icon` in `shell/appRegistry.js`, and nowhere else.

| Purpose | Name |
|---|---|
| Home | `home` |
| Drive test | `cell-tower` |
| Acceptance | `certificate--check` |
| Monthly plan | `calendar` |
| Insights | `chart--column` |
| Data | `data--base` |
| Admin | `settings` |
| App launcher | `switcher` |
| Search | `search` |
| Notifications | `notification` |
| Dropdown | `chevron--down` |
| Row arrow | `chevron--right` |
| Back | `arrow--left` |
| Username | `user` |
| Password | `password` |
| Sign in | `login` |
| Show / hide password | `view` / `view--off` |
| New security question | `renew` |
| Caps Lock warning | `warning--alt` |
| On air / tower (Explorer) | `cell-tower` |
| Drive test date, DT done step | `car` |
| Site contractor | `tools` |
| DT contractor | `portfolio` |
| Requested technology, health check step | `connection-signal` |
| Province | `location` |
| Hadaf villages | `building` |
| Assigned step | `task--complete` |
| Acceptance step | `certificate--check` |
| Aging: total, current step, longest, oldest pending | `time`, `hourglass`, `meter`, `pending` |
| Status mark: approved, pending, rejected | `checkmark`, `time`, `close` |

Add an icon by adding its Phosphor bold path to `glyphs.js`. Never mix in another set.

## 6. Motion (IBM Carbon motion)

| Token | Value | For |
|---|---|---|
| `--uep-dur-fast` | 150ms | Hover, focus, press |
| `--uep-dur-pop` | 160ms | Menus, launcher |
| `--uep-dur-enter` | 320ms | Page entry |
| `--uep-dur-slow` | 900ms | Sparkline draw, progress fill, brand reveal |
| `--uep-ease-productive` | `cubic-bezier(0.2, 0, 0.38, 0.9)` | |
| `--uep-ease-entrance` | `cubic-bezier(0, 0, 0.3, 1)` | |
| `--uep-ease-expressive` | `cubic-bezier(0.16, 1, 0.3, 1)` | |

- Page entry: fade up 8px over 320ms.
- Press: buttons scale to 0.98.
- Hover and focus: 150ms.
- Menus and launcher: scale from 0.98 plus fade, 160ms, origin at the anchor
  corner.
- Animate `transform` and `opacity` only.

**Lists and cards rising in.** A list or a card plays its entrance once, when
the page opens; a filter, a sort, a new page or coming back does not play it
again. Popovers and chips fade and slide 4px in 160ms, a bulk bar 220ms. No
count-ups.

**Full-height pages: one scroll region (UEP-11a Part A).** In a column that
fills the height under the shell, every fixed row (title row, tool bar, header
row, footer) is `flex: none`, and the single region that scrolls is
`flex: 1 1 auto; min-height: 0; overflow: auto`. `styles/work.css` applies it
to every `.uw-page` and `.uw-card`. A row that only scrolls sideways is still
a fixed row: left at `flex-shrink: 1` it collapses to its scrollbar.

**Exits are faster than entrances (UEP-12).** Something leaving takes about
half the time it took to arrive and accelerates out (`--uep-ease-exit`,
`cubic-bezier(0.3, 0, 1, 1)`); entrances decelerate (`--uep-ease-standard`).
A panel that animates out stays mounted until it has gone, `inert` and
`aria-hidden`.

| Token | Value | For |
|---|---|---|
| `--uep-header-search-width` / `-open` | 480px / 640px | The header search at rest / focused |
| `--uep-header-search-height` | 36px | Its height (`--uep-search-height`, 34px, stays the launcher's filter) |
| `--uep-search-fill` / `-fill-hover` | `--uep-divider` / `#E6E9EE` | The filled field |
| `--uep-search-radius` | 8px | The field |
| `--uep-shadow-search` | `0 16px 40px rgba(20,23,31,.12), 0 2px 6px rgba(20,23,31,.06)` | The results panel |
| `--uep-surface-sunken` | `#FAFBFC` | The panel's footer |
| `--uep-dur-search-move` | 240ms | Width change, panel enter |
| `--uep-dur-search-fade` | 160ms | Colour changes, hint swap |
| `--uep-dur-search-exit` | 120ms | Panel exit |
| `--uep-dur-search-hi` | 120ms | Active-row highlight slide |
| `--uep-ease-exit` | `cubic-bezier(0.3, 0, 1, 1)` | Exits only |

`--uep-search-max` was removed. Search tiles reuse the app hues; the Insights
tile tint is `--uep-search-tile-insights`, an alias of `--uep-cra-soft` (the
same blue), not a new colour.

**Reduced motion.** `lib/motionPreference.js` writes
`<html data-uep-motion="reduce|full">` from the system's
`prefers-reduced-motion`, and stylesheets key off that attribute. **Review
flag:** add `?motion=reduce` (or `?motion=full`) to any URL to force a mode;
it is remembered in that browser until `?motion=system`.

## 7. Sign-in (UEP-26, UEP-72)

Look, sizes and motion: the UEP design system at the top of this file. This
section is what is particular to the page.

Always light: `.uep-signin` sets `color-scheme: light` and points the shared
tokens at `--uep-signin-*`, which have no `body.dark` values. The stylesheet is
`styles/signin.css`, shared by Change password. The waves and their pause button are shared
with other pages that have a yellow band: `components/band/`, `styles/band.css`
and `--uep-band-*`. The big title is decorative; the card's `<h1>` is the page
heading.

Steps (`pages/Login.jsx`, views in `pages/auth/`): **username** (Continue, no
server call), then **password** (account chip with "Not you?", Caps Lock hint,
show/hide). A remembered username opens on the password step. A 429 shows the
lockout box, a ring that empties once a second and an m:ss countdown from
`Retry-After`, and disables the fields and button. "Forgot password?" and "Need
access?" open the **help panel** inside the card, with the contact set in Admin ›
Sign-in page, rendered as text. `/login?help=1` opens it; `/forgot-password` and
`/request-access` redirect there. **Change password** opens in the card at
`/login?view=change`; its fields and rules (`PasswordChangeFields`,
`usePasswordChange`) are the ones `/change-password` uses.

Fits 1366×768 and up with no page scroll (`max-height: 800px` tightens the title
and card); on smaller windows and phones the page scrolls. It is the one page a
phone and a computer share. Under reduced motion
nothing animates, the arcs stay and the pause button is hidden. A successful
sign-in shows green, opens the yellow circle and navigates within 900ms.

**The UEP mark** is a golden telecom tower with its signal (`components/UepMark.jsx`),
in the style of the app icons, with no tile behind it: golden in white and dark
places, `ink` on the yellow bands, and a simpler drawing up to 28px. The sign-in draws its waves in.
`assets/uep-mark.svg` (browser tab) and `public/icons/` (phone) are the same drawing;
change them together. Inputs use
`--uep-signin-input-edge` (#85857D, 3.5:1 on the field).

## 8. App shell and Home (UEP-02)

Navigation model and registry: [design/navigation.md](design/navigation.md).
Home and `GET /me/home`: [design/uep-home.md](design/uep-home.md).

| Component | File | Key tokens |
|---|---|---|
| Phone frame | `phone/PhoneShell.jsx` | `--uep-pn-*` |
| Header search | `shell/GlobalSearch.jsx` | `--uep-header-search-*`, `--uep-search-*`, `--uep-dur-search-*`, `--uep-ease-exit`, `--uep-shadow-search` |
| App launcher | `shell/AppLauncher.jsx` | `--uep-launcher-width`, `--uep-backdrop`, `--uep-dur-pop` |
| Account menu | `shell/AccountPopover.jsx` | `--uep-account-width`, `--uep-dur-pop` |
| App rail | `shell/AppRail.jsx` | `--uep-rail-width`, `--uep-accent-tint` (active) |
| App tile | `shell/AppTile.jsx` | `--uep-app-*` |

- The launcher and account menu pop from their corner in 160ms, close on Esc
  or a backdrop click, trap focus while open and return it to the opener.
  Arrow keys move between launcher tiles.
- Home: page enter 320ms; KPI tiles stagger 60ms; sparklines draw in 900ms
  after 250ms, the area fading in after the line; the PIP bar fills in 800ms;
  card hover 200ms; press scales to 0.98. All of it stops under
  `prefers-reduced-motion` or `html[data-uep-motion='reduce']`.
- KPI deltas are `--uep-danger` only when the change is bad, otherwise
  `--uep-text-3`. Never green.

## Card headers inside one app (UEP-04)

When every card on a page belongs to the same app, the header is white: padding 12px 16px, a 1px `--uep-divider` rule under it, and a 28px app tile (radius 7) holding a white 16px icon. Use Home's tinted header band only when the cards stand for different apps.

Implementation: `Section` in `pages/drivetest` draws the tile from an icon name (`tile`, default `cell-tower`); the colour comes from `styles/dt-dashboard.css`. Inside a page that belongs to one app, figures are `--uep-text`, cobalt is the data colour for "done", `--uep-danger` is only for something bad, and nothing is green or teal in a chart.

## KPI strip

Home and the Drive Test dashboard (until UEP-74) shared one strip (`styles/kpi-strip.css`, `components/KpiSpark.jsx`): a white container holding four transparent tiles. Each tile has a label, a 32px figure, a 12px change line and a 28px sparkline that draws in over 900ms, after which its 8% area fades in. The change line uses `--uep-danger` only when the change is bad, and a flat month reads "No change". Home lifts its first tile as the hero; the dashboard has no hero.

**Home keeps this standard size.** The Drive Test dashboard uses the **dense dashboard variant** (UEP-04a), scoped under `.dt-page` in `styles/dt-dashboard.css` so Home is never affected:

- Four equal columns (`repeat(4, minmax(0, 1fr))`, 6px gap). Tile padding `10px 16px 8px`.
- A 28px figure (600, −0.02em, line-height 1.15) and a 24px sparkline.
- Exactly one line under the figure (12px, 500, `--uep-text-3`, a fixed 18px line box): On air shows "+N this month" (or "No change this month"), from the same series as its sparkline; DT done and Pending show their change and "% of on air".
- The visual is pinned to the bottom of the tile (`margin-top: auto`), so every sparkline, and the Pending by status stack, ends on the same line. Pending by status lists three 20px rows (swatch, name, count, a fixed 34px share) over a 6px stack and is no taller than the other tiles.

## Chart interaction (standard for every UEP chart)

- **The readout replaces the floating tooltip (UEP-04a).** No tooltip ever covers the data. The key row under the card header is one flex row (wrapping when narrow, `8px 16px` padding, a 1px `--uep-divider` bottom border): the key on the left, the readout on the right. The readout is a pill (1px `--uep-border`, radius 8, `--uep-page`, `4px 10px`, 12px, no wrap) showing the month and year in Persian script (600, "· so far" for an open month), then each series as an 8px dot, its running total (600, `--uep-text`) and that month's change (`--uep-text-3`; `--uep-danger` only when the change is bad, with a visually hidden word). Its values are the same points the chart and its table draw.
- **Hover:** a 1px `--uep-border-strong` rule at the month and 8px white dots with a 2px stroke on each line. The readout follows the hovered month; with nothing hovered or focused it shows the latest month.
- **Keyboard:** the plot is one tab stop (`tabindex="0"`, `role="group"`) whose label explains the arrow keys. ← and → move a month; Home and End jump to the first and last. The readout is a polite live region, so the month moved to is announced, and focus shows the accent ring 4px out.
- **Axis labels:** the current month is always labelled, in `--uep-text` 600. Other month labels are thinned, counting back from the current month, so none overlap at the narrowest card width.
- **View as table:** a toggle (`aria-pressed`) swaps the plot for a table of the same derived points, newest first. The table has a sticky header on `--uep-page`, scrolls inside its card and has a visually hidden caption.

## Neutral data colour

`--uep-neutral-data` (#9AA1AE) is used for "Not started" and for folded or uncategorized data, never for a status. `--uep-track` (#F1F2F5) is the bar track.

## Explorer (UEP-81)

Explorer is a framed page (`shell/framedPages.js`) with the shell's side
bar (UEP-125: All sites, then the stages, `shell/explorerStages.js`; a stage
keeps the other filters), its own top bar with its own search, and white cards, light only.
The frame, lists, cards and drawers are the insights kit's (`insights-kit.css`);
`styles/explorer-pages.css` (`.xp-*`) holds only what the kit does not have.

- **Moving background.** On the pages without a side bar (Home, Explorer) the
  waves of the band keep moving, so there is a Pause button in the top bar. On
  the Insights pages they still stop after 5 seconds. Pause also stops the
  signal on the journey and the pulse of the open step and of the map.
- **Entrances play once**, when a page or a panel opens. Never after a filter,
  a sort, more rows, coming back, or a letter closed on top of the history.
- **Stage.** Six marks and the stage in words: ink for done, yellow for the
  open one, red with "4 days late" over its time limit, green for Accepted.
- **Journey.** Four steps joined by a line with its days, then a fork into ICT
  and CRA. These are always two lines, whatever their state. One block per
  village: green approved, red rejected, grey waiting.
- **Letters and history** share one side panel: 760px for a letter, 480px for
  the history. Going from the history to a letter and back does not move the
  sheet and keeps the place.
- Only the tables and the panel scroll, from 1280x720 up; no word is cut.
  `e2e/explorer.spec.js` holds this at five sizes. Dates are Gregorian.

## Roles Performance: measure list and deviation bar (UEP-09)

Month and Area share one layout: a **measure list** on the left (288px, 224px below 1320px; `--uep-measure-list`, `--uep-measure-list-tight`) and the selected measure's breakdown on the right. The page never scrolls; only the owner columns, the ranking and, on short screens, the pipeline scroll inside their cards.

- **Measure list** (`MeasureList.jsx`): groups under a 24px icon tile (`--uep-accent-tint`), an uppercase 12px title and the unit. A row is a button; the selected one is solid `--uep-accent` with `--uep-on-accent` text (muted parts on `--uep-accent-on-tint`), one at a time, `aria-pressed`. Headline rows: name 600, figure 20px `--uep-weight-bold`. Others: 34px, secondary ink. Area's five measures are equal 60px rows; Total villages is an information row on `--uep-page`, not a button.
- **One accent.** Colour marks the exception only. Month's share strip (14px, `--uep-share-strip`): leader `--uep-accent`, second `--uep-rank-second`, the rest `--uep-border-strong`, Unattributed hatched grey and last. Where fewer is better, the top two are `--uep-text` / `--uep-text-3`, never red. No green on this page.
- **Deviation bar** (`RankBar.jsx`, 10px, `--uep-rank-bar`): `--uep-track` with a 1px `--uep-border` inset; `--uep-neutral-data` up to the lower of rate and national; the difference solid `--uep-accent` when better, or `--uep-danger-stripe`/`--uep-danger-tint` stripes with a `--uep-danger-edge` inset when worse; a 2px `--uep-text` tick at national. The fill grows over `--uep-dur-grow` with `--uep-ease-grow`, the difference `--uep-grow-follow` later; off under reduced motion. Every bar has a spoken label ("Qazvin 40%, national 51%, 11 points behind"), and every gap is also signed text.

## Rail late pill, buttons (UEP-32)

### Rail tiles and the late pill

Rail items lead with a 24px tile (radius 6) in the page's colour (`--uep-ict`,
`--uep-cra`, `--uep-app-acceptance`) and a white icon, label 14, count on
the right. Pages may name a `section` (Filing, Validation): a 12/600 caption.
The count is neutral (12/500 `--uep-text-2`) and turns into a red pill
(`--uep-danger-tint` / `--uep-danger`, 12/600, radius 4, `title="N late"`)
when the page has late items (Home's `late` per queue).

### Buttons and shadows

Buttons 34px (small 28), radius 8, 13/500. Secondary: white, 1px
`--uep-border-strong`, `--uep-shadow-1`. Primary: cobalt with a 1px cobalt
shadow and a faint inner top light. Press scale .98 (100ms); focus
`--uep-focus-ring-32` (3px cobalt at 22%). `--uep-shadow-3` is for menus and
full screen. Scroll bars are thin with a transparent track
(`--uep-scrollbar-thumb`).

## Insights pages (UEP-50)

Every Insights page uses the UEP-49 chrome tokens through the scoped palette in
`uep-tokens.css` (`.dtx`, `.ins`, `.rp`), so light and dark follow
`body.dark`. Rules:

- Type: Inter, weights 400 and 600, sizes 12/14/16/20/32 only.
- Headline numbers use `components/StatTile.jsx` (label, dot, value, sub, side,
  bar, delta, onClick). No page draws its own tile.
- Cards 16px radius, padding 16/18; rows 36px with an 8px-radius hover fill.
- Data colours: on air grey, done/approved teal, pending red-to-grey
  (`--uep-ins-*`).
- Motion: `--uep-m-*` tokens; one reduced-motion rule in `styles/insights.css`.

## Work pages (UEP-82)

Pages where people fill or decide something (Acceptance; the next apps follow).
They stand in the frame of the Insights pages, always light. Parts:
`components/work-kit/`, styles `styles/work-kit.css` (prefix `wk-`).

- **Layout.** List card left, form card right: 440px, 408 up to 1500 wide, 384 up
  to 1340, 480 from 1700. The page never scrolls; the list and the form scroll
  inside their cards. Below 1000px the form stands under the list.
- **Type.** Nothing below 14px. Farsi names in Vazirmatn inside `<bdi>`.
- **Numbers** (`NumberStrip`, `ShareBar`) filter the list; a second press on
  the chosen one shows all.
- **List** (`SortList`): rows 52px, header in view, chosen row soft yellow, 80
  rows drawn at a time.
- **Field** (`Field`, `PickField`, `DateField`, `FileField`): 40px, corner 12,
  label above. Error: 2px red and the reason in words under the field. The first
  field with an error gets the focus.
- **Footer** (`WorkCard`): always in view, says what the save will do, one ink
  button. It is never disabled for a missing field.
- **Several actions on one item:** `GlidingTabs` on top of the form.
- **Leaving typed work** asks first (`useLeaveGuard`). A message after a save, or
  with Undo: `WorkToast`.
- **Files of a letter** (`components/letter-files/`): PDF, picture, email and
  Excel, also in Explorer. Each app hands over its own `source` of the files.

| What | Motion |
|---|---|
| Filter or sort | rows glide to their place (`useRowGlide`) |
| Decided rows | slide out, 320ms: right for yes, left for back |
| Another village | the form rises 10px |
| Tabs, numbers, share bar | highlight glides, count runs, bar grows |

Nothing replays while typing or on a refetch. Reduced motion turns all of it off.

### Drive test app (UEP-83)

`pages/dtapp/`, styles `styles/dt-app.css` (prefix `dta-`). It replaces the
pipeline strip, the assign panels and the review panel of UEP-06 and UEP-31.

- **Card.** One item is chosen from the start, so the card is never empty: the
  contractors on the Assign pages, the site on the others. A batch or a letter
  opens in the same place.
- **Ticks** decide several rows at once; the card then speaks about all of them.
- **Dates.** `ShamsiDateField`: typed or chosen from a calendar, future days off.
  Arrow keys move by day and week, Page Up and Down by month.
- **Site history** (`SiteStory`): newest first, one block per round. Red only for
  a rejection, green only for DT done and In Mojri.
- **Side sheet** for what is beside the task: history, share, owner, letter text.
- **A narrow window** shows the list, then the card; a wide list scrolls sideways
  inside its own card. A phone does not have these pages (Phones).

| What | Motion |
|---|---|
| Decided rows | slide out, 320ms |
| Another site or batch | the card rises 10px |
| Assign | the number of the chosen contractor runs to its new value |

### Monthly plan

- **One board for both PIPs.** A column for each stream, a sum over its people:
  the Internal PIP in ink, the Contractor PIP in yellow. The sum bar is made of
  its people, and pointing at one lights that person's row.
- **A number and its bar are one control.** The bar is the work a person holds,
  the mark their usual month; type the number or drag the bar.
- **One button for the step the month is at.** Assign, then answers, then
  nothing: the PM's number is the approval. A comment opens under its row with
  Keep and Set.
- **A person's own page is three cards**, one for each stream, with one button
  under them, and the running month at the foot of each card.
- Red only for a month that will miss its PIP and a Contractor PIP under the
  Internal PIP.
- Parts: `pages/monthlyplan/Board.jsx`, `parts.jsx`; styles
  `styles/monthly-plan.css` (`pb-`, and `pl-` for History).
