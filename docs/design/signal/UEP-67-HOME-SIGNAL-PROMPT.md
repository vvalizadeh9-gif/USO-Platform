# UEP-67: Home on Signal (Untitled UI + MTN Irancell)

Restyle Home to the approved preview. **Frontend only. No API, no backend, no logic change.**
Preview (the spec): https://claude.ai/artifact/T3ukJoSmbPCyawXLgctfEH, file `uep-landing/home-signal/index.html` (read its CSS and JS, it is the source of truth).
Rules: `docs/design/signal/SIGNAL.md`, tokens `docs/design/signal/signal-tokens.css`. Agent: `signal-designer`.

## Scope
Home page content and its header: `pages/Home.jsx`, `pages/home/*` (HomeOverview, WorkCard, AppsPanel, DrillPanel, RegionSummary), `styles/home.css`. Do NOT touch the shell rail or other pages. Both variants (work and region) use the same parts.

## 1. Tokens and type
- Copy `signal-tokens.css` to `src/styles/` and import it once. Home CSS uses only `--sg-*` (no hex, no `--uep-*` colours).
- Inter + Vazirmatn (already self-hosted in `fonts.css`). Drop IBM Plex on Home.
- Sizes: nothing below 14px on Home. 14 body, 16 item labels, 20 counts, 30 and 48 figures. Tabular numbers.
- Light only. Palette = **Light** (Vahid chose it, 19 Dec): canvas per Vahid's pick of the preview Background switch (default `--sg-bg-secondary` gray-50; options Whiter #FFFFFF, Darker #F2F3F5, Darkest #E9EAEB), white cards, plain `--sg-*` tokens, no overrides. The preview's Background switch is for comparing only and must not ship.

## 2. Layout (1366x768, no page scroll, one column below 1100px)
Header 64px: greeting (first name, else just "Good evening"), date, stale-data badge, search, Export (unchanged behaviour). Body: left column (cards), right Apps panel 296px.
- **Overview row**: To do card (2.8fr, white like the others), Waiting on others, Done this week.
  - To do: big figure (48/56), trend badge, status bar, legend (3 buttons: Late, Due soon, On time; each count + share %; hide a status with 0), hint line. Rename "Due in 1 week" to **Due soon**. Keep the filter logic, `aria-pressed`, Esc, the chip, and `todo-bar`/`todo-number`/`waiting`/`done-number` test ids.
  - Trend badge colour follows meaning: fewer To do = green, fewer Done = red; never by arrow direction.
  - Bar segments: min width 8px, clip-path reveal on load.
- **Your work**: cards keep their data and rows. Each count sits in a box (40px high, 8px radius, `--sg-bg-secondary` + 1px `--sg-border-secondary`, width from the longest number in the card, 2 chars minimum). Late shows as red text under the label ("224 late"), not as a pill. Card header: app tile 32, title, open button. No "N to do" in the header, no status strip. Acceptance card with nothing of its own shows "Nothing waiting on you here." above Waiting on others. PIP block as in the preview.
- **Apps panel**: list rows (tile 40, name 16, one-line description 14), grouped, app colours on tiles only. The count badge becomes a red dot where any item is late; keep it a button (`badge-*` test id, same drill-down) with `aria-label` "<App>: N pending, show list".
- **Stale data**: header badge "CPM data is N days old" (warning style) when `cpm_imported_at` is older than 14 days; none otherwise. The footer inside the Apps panel keeps health, CPM date, updated time.

## 3. Motion (all off under `prefers-reduced-motion`)
Easing `cubic-bezier(.23,1,.32,1)`; UI changes <= 250ms. One load sequence: header line sweep, title words rise, cards and rows stagger (45-80ms), bar clip-path reveal, count-up (reuse `useCountUp`), trend badge pop. Filter: counts swap with a short blur-in, a highlight slides between legend items, chip scales in from 0.9. Late dots breathe. Hover only on fine pointers: card shadow, chevron nudge 3px, app tile grows 40 to 44px by real width/height (never `transform: scale`, it blurs the icon). **No transform or scale on any element that contains text** (it blurs while pressed); press feedback is a background change only. Hover/press backgrounds are `--sg-gray-100` / `--sg-gray-200` (gray-50 was too faint).

## 4. Accessibility
Text 4.5:1, parts 3:1 (verify the Warm To do card and badges). Focus ring `--sg-ring`. Targets 40px. Legend buttons stay real buttons. Sub-14px text nowhere.

## 5. Done when
- `npm test` and lint pass; update `Home.test.jsx` / `HomeRedesign.test.jsx` only for renamed labels (Due soon) and the dot badge.
- Playwright screenshot at 1366x768 matches the preview, `scrollHeight <= 768`, for PM, a work-owner and a Regional manager (mock API, see ux-review notes).
- No other page changes visually. CHANGELOG entry: UEP-67 with User note, Rules, Deploy: frontend only.
