// The icons on the totals: Home's app icons (map pin, mast, document, calendar) with
// a small badge, in two tones of the card's own colour (UEP-75). The badge is
// cut out with the tile's colour, `--ik-tile`.

const PALE = 0.36
const DAYS = [[7, 15], [13.7, 15], [20.4, 15], [7, 22.2], [13.7, 22.2], [20.4, 22.2]]

const Pin = () => (
  <>
    <path className="ik-ground" opacity={PALE} d="M2.5 19.5 11 16.5l10 3.5 8.5-3v10L21 30l-10-3.5-8.5 3z" />
    <path fillRule="evenodd" transform="translate(-3)" d="M16 1.5a9.2 9.2 0 0 0-9.2 9.2C6.8 17.3 16 24.7 16 24.7s9.2-7.4 9.2-14A9.2 9.2 0 0 0 16 1.5Zm0 5.7a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7Z" />
  </>
)
const Mast = () => (
  <>
    <g fill="none" stroke="currentColor" strokeWidth="2.9" strokeLinecap="round" strokeLinejoin="round">
      <path opacity="0.42" d="M5.8 2.8a13 13 0 0 0 0 16.4M26.2 2.8a13 13 0 0 1 0 16.4" />
      <path d="M10.7 6.7a7 7 0 0 0 0 8.6M21.3 6.7a7 7 0 0 1 0 8.6M15 14 9.3 29.5M17 14l5.7 15.5M11.6 23.7h8.8" />
    </g>
    <circle cx="16" cy="11" r="3" />
  </>
)
const Paper = () => (
  <>
    <path opacity={PALE} d="M7 1.5h11L25.5 9v17a3.5 3.5 0 0 1-3.5 3.5H7A3.5 3.5 0 0 1 3.5 26V5A3.5 3.5 0 0 1 7 1.5Z" />
    <path d="M18 1.5 25.5 9h-5A2.5 2.5 0 0 1 18 6.5z" />
    <path d="M9 12.5h8M9 18h4.5" fill="none" stroke="currentColor" strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round" />
  </>
)
const Calendar = () => (
  <>
    <path opacity={PALE} d="M2.5 12h27v13.5a4.5 4.5 0 0 1-4.5 4.5H7a4.5 4.5 0 0 1-4.5-4.5z" />
    <path d="M9.5 1.5A1.6 1.6 0 0 1 11.1 3.1V4.5h9.8V3.1a1.6 1.6 0 0 1 3.2 0V4.5H25A4.5 4.5 0 0 1 29.5 9v2.5h-27V9A4.5 4.5 0 0 1 7 4.5h.9V3.1A1.6 1.6 0 0 1 9.5 1.5Z" />
    {DAYS.map(([x, y]) => <rect key={`${x} ${y}`} x={x} y={y} width="4.6" height="4.6" rx="1.5" />)}
  </>
)

const TICK = 'm19.6 23.2 2.4 2.4 4.5-4.8'
const CLOCK = 'M23 18.8V23l2.8 1.8'
const CROSS = 'm20.4 20.4 5.2 5.2M25.6 20.4l-5.2 5.2'
const DASH = 'M19.8 23h6.4'

const ICONS = {
  all: [Pin],
  onAir: [Mast],
  tested: [Pin, TICK],
  ongoing: [Pin, CLOCK],
  problematic: [Pin, CROSS],
  notStarted: [Pin, DASH],
  accepted: [Paper, TICK],
  both: [Paper, 'm17.8 23.2 2.2 2.3 3.8-4.3M23.6 25.3l.2.2 3.9-4.3'],
  remaining: [Calendar, CLOCK],
  waiting: [Paper, CLOCK],
  rejected: [Paper, CROSS],
  filed: [Paper, 'M23 26.6v-7M19.8 22.6l3.2-3.2 3.2 3.2'],
  notFiled: [Paper, DASH],
}

/** @param {{ name: 'all'|'onAir'|'both'|'tested'|'ongoing'|'problematic'|'notStarted'|'accepted'|'remaining'|'waiting'|'rejected'|'filed'|'notFiled' }} props */
export default function StatusIcon({ name }) {
  const [Shape, mark] = ICONS[name]
  return (
    <svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true" focusable="false">
      <Shape />
      {mark && (
        <>
          <circle className="ik-badge" cx="23" cy="23" r="8" strokeWidth="2" />
          <path className="ik-badge-mark" d={mark} fill="none" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </svg>
  )
}
