# Signal — UEP design system v1.0

Signal is UEP's design system: **Untitled UI** structure (scales, shadows, component anatomy, React Aria behaviour) with the **MTN Irancell** theme. Light theme only for now. Tokens: `signal-tokens.css` (prefix `--sg-`).

## 1. Principles
1. **One signal per screen.** Each page has one thing that must be noticed first. Brand yellow marks it; nothing else competes.
2. **Colour has one meaning.** Yellow = brand / primary action / you are here. Red = late. Orange = due soon. Green = approved only. Grey = everything calm. App colours live on icon tiles only.
3. **Numbers before words.** Figures are large, tabular and clickable; every number opens the list behind it.
4. **Say it once.** A figure appears in one place per screen. No triple counts.
5. **Fit the frame.** Work pages fit 1366×768 with no page scroll; long lists scroll inside their card.
6. **Accessible by default.** Text ≥ 4.5:1, UI parts ≥ 3:1, 2px white + 2px brand-700 focus ring, 40px controls, motion off under reduced motion.

## 2. Foundations
| | Rule |
|---|---|
| Font | Inter (Latin), Vazirmatn (Persian). Weights 400 / 500 / 600 / 700. `font-variant-numeric: tabular-nums` on every figure. |
| Type scale | xs 12/18 · sm 14/20 (body) · md 16/24 · lg 18/28 (card title) · xl 20/30 · display-xs 24/32 (page title) · display-sm 30/38 (metric) · display-md 36/44 · display-lg 48/60 (hero figure, −0.96 tracking). Nothing below 12px, and on work pages (Home, queues) nothing below 14px: 14 body, 16 item labels, 20 counts, 12 only for table headers. |
| Space | 4px grid: 4 8 12 16 20 24 32 40 48 64. Card padding 20–24, gap between cards 24. |
| Radius | Controls 8, cards 12, panels and modals 16–20, badges and avatars full. |
| Shadow | Cards `xs` + 1px `border-secondary`. Raised menus `lg`. Modals and side panels `xl`. Buttons `xs` + skeuomorphic inset. |
| Icons | Untitled UI line icons, 20px (16 in badges), stroke 1.67, `currentColor`. App tiles keep their filled app glyph in white on the app colour. |
| Motion | `--sg-ease` cubic-bezier(.2,0,0,1). 120ms hover, 200ms open/close, 320ms one page-load sequence. Never decorative loops. |

## 3. Colour roles
- Canvas `bg-canvas` #F2F3F5 (chosen 19 Dec), cards `bg-primary` (white), subtle fills `bg-secondary` (gray-50).
- Text: primary gray-900, secondary gray-700, tertiary gray-600, quaternary gray-500 (minimum for any text).
- Brand: solid fill brand-500 `#FFCC00` with **gray-900 text** (never white on yellow). Brand text, links and focus ring = brand-700 `#8A6A00`.
- Status: late error-600, due soon warning-600, on time gray-600, no date gray-300, approved success-600. Soft fills use the -50 step with the -700 text.

## 4. Components (Untitled UI anatomy)
- **Button**: sizes sm 36 / md 40 / lg 44 / xl 48. Primary = brand-500 fill, gray-900 text, skeuomorphic inset. Secondary = white, 1px gray-300, gray-700 text. Tertiary = text only. Destructive = error-600. One primary button per view.
- **Badge**: pill, 12/18 medium, 2px 8px, soft fill + 700 text (+ optional 6px dot). Trend badge: ↑/↓ arrow + %; colour follows meaning (worse = error, better = success), never direction.
- **Input / select**: 40px, 8px radius, 1px `border-input`, shadow-xs, 14px text, label 14 medium gray-700 above, hint 14 gray-600 below.
- **Card**: white, 12px radius, 1px gray-200, shadow-xs. Header 18/28 semibold + optional supporting 14 gray-600 + actions right. Divider gray-200.
- **Metric**: label 14 medium gray-600 → value display-sm 600 → trend badge + "vs last week" 14 gray-600.
- **Nav (side bar)**: 64px collapsed / 240px open, white, 1px right border. Item 40px, 8px radius, 16 semibold gray-700; active = gray-50 fill + brand-500 4px leading bar.
- **Header**: 64px, page title display-xs semibold, supporting text 14 gray-600, actions right (search 40px with ⌘K hint, secondary buttons, one primary).
- **Tabs**: button-border (segmented, gray-50 track, white selected with shadow-sm) or underline (brand-500 2px).
- **Table**: header 12 medium gray-600 on gray-50, rows 72px (two lines) or 52px, divider gray-200, hover gray-50.
- **Side panel (slideout)**: 400–480px, shadow-xl, overlay gray-950 at 70% + 8px blur.
- **Empty state**: featured icon (48px, gray-100 ring), 16 semibold title, 14 gray-600 text, one action.
- **App tile**: rounded square 8px (32/40/48), app colour fill, white glyph. The only place app colours appear.

## 5. Page patterns
- **Work page** (Home, queues): header → one signal strip → content grid (cards) → right panel.
- **Dashboard** (Insights): header with filters → metric row → one hero chart → supporting cards.
- **Form** (sign-in, upload): single column 360–500px, label-above fields, primary button full width.

## 6. Checklist before shipping a page
- [ ] Only `--sg-` semantic tokens, no raw hex.
- [ ] One primary button and one yellow focal element.
- [ ] Every figure tabular, every clickable number has an accessible name.
- [ ] Contrast checked (text 4.5:1, UI 3:1); focus visible on every control.
- [ ] Fits 1366×768 without page scroll (work pages).
- [ ] Loading skeleton, empty, error and filtered states designed.
- [ ] Reduced motion respected.
