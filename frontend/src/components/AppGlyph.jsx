// UEP's own two-tone app icons (UEP-73), drawn on a 32 grid in one colour:
// the pale tone is the same colour at 36 %. The same drawing on Home, in the
// side bars and in the app launcher.
//
// Acceptance's tick is cut out of its badge, so it takes the tile's colour.

const LINE = { fill: 'none', stroke: 'currentColor', strokeLinecap: 'round', strokeLinejoin: 'round' }
const PALE = 0.36

const DAYS = [[7, 15], [13.7, 15], [20.4, 15], [7, 22.2], [13.7, 22.2], [20.4, 22.2]]

const GLYPHS = {
  explorer: (
    <>
      <path opacity={PALE} d="M2.5 19.5 11 16.5l10 3.5 8.5-3v10L21 30l-10-3.5-8.5 3z" />
      <path fillRule="evenodd" d="M16 1.5a9.2 9.2 0 0 0-9.2 9.2C6.8 17.3 16 24.7 16 24.7s9.2-7.4 9.2-14A9.2 9.2 0 0 0 16 1.5Zm0 5.7a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7Z" />
    </>
  ),
  'drive-test': (
    <>
      <g {...LINE} strokeWidth="2.9">
        <path opacity="0.42" d="M5.8 2.8a13 13 0 0 0 0 16.4M26.2 2.8a13 13 0 0 1 0 16.4" />
        <path d="M10.7 6.7a7 7 0 0 0 0 8.6M21.3 6.7a7 7 0 0 1 0 8.6M15 14 9.3 29.5M17 14l5.7 15.5M11.6 23.7h8.8" />
      </g>
      <circle cx="16" cy="11" r="3" />
    </>
  ),
  acceptance: (
    <>
      <path opacity={PALE} d="M7 1.5h11L25.5 9v17a3.5 3.5 0 0 1-3.5 3.5H7A3.5 3.5 0 0 1 3.5 26V5A3.5 3.5 0 0 1 7 1.5Z" />
      <path d="M18 1.5 25.5 9h-5A2.5 2.5 0 0 1 18 6.5z" />
      <path {...LINE} strokeWidth="2.7" d="M9 12.5h8M9 18h4.5" />
      <circle cx="22" cy="23" r="8" stroke="var(--glyph-tile)" strokeWidth="2" />
      <path {...LINE} stroke="var(--glyph-tile)" strokeWidth="2.5" d="m18.6 23.2 2.4 2.4 4.5-4.8" />
    </>
  ),
  'monthly-plan': (
    <>
      <path opacity={PALE} d="M2.5 12h27v13.5a4.5 4.5 0 0 1-4.5 4.5H7a4.5 4.5 0 0 1-4.5-4.5z" />
      <path d="M9.5 1.5A1.6 1.6 0 0 1 11.1 3.1V4.5h9.8V3.1a1.6 1.6 0 0 1 3.2 0V4.5H25A4.5 4.5 0 0 1 29.5 9v2.5h-27V9A4.5 4.5 0 0 1 7 4.5h.9V3.1A1.6 1.6 0 0 1 9.5 1.5Z" />
      {DAYS.map(([x, y]) => <rect key={`${x} ${y}`} x={x} y={y} width="4.6" height="4.6" rx="1.5" />)}
    </>
  ),
  insights: (
    <>
      <rect opacity={PALE} x="2.5" y="18.5" width="7" height="11.5" rx="2.2" />
      <rect opacity={PALE} x="12.5" y="14.5" width="7" height="15.5" rx="2.2" />
      <rect x="22.5" y="10.5" width="7" height="19.5" rx="2.2" />
      <path {...LINE} strokeWidth="2.9" d="m3.5 11.5 8-6 4.5 3.5L23.5 3" />
    </>
  ),
  data: (
    <>
      <path opacity={PALE} d="M3.5 7.5v17c0 3.2 5.6 5.5 12.5 5.5s12.5-2.3 12.5-5.5v-17z" />
      <ellipse cx="16" cy="7.5" rx="12.5" ry="6" />
      <path {...LINE} strokeWidth="2.7" d="M4.5 17c1.7 2.5 6.2 4 11.5 4s9.8-1.5 11.5-4" />
    </>
  ),
  admin: (
    <>
      <path opacity={PALE} d="M16 1.5 27.5 5.5V15c0 7.5-4.8 12.6-11.5 15.5C9.3 27.6 4.5 22.5 4.5 15V5.5Z" />
      <circle cx="16" cy="11.5" r="4" />
      <path d="M8.8 22.6a7.3 7.3 0 0 1 14.4 0A20 20 0 0 1 16 28.2a20 20 0 0 1-7.2-5.6Z" />
    </>
  ),
}

/** The drawing alone, or null for something that is not an app (Home). */
export function AppDrawing({ id }) {
  return GLYPHS[id] ? <svg viewBox="0 0 32 32" fill="currentColor" focusable="false">{GLYPHS[id]}</svg> : null
}

/**
 * An app's 46px tile on Home. `solid` is the app's colour with a white icon
 * (the work cards); otherwise a pale tile with the icon in the app's colour
 * (the Apps list). Decorative: the app's name is always beside it.
 *
 * @param {{ app: { id: string, color: string }, solid?: boolean }} props
 */
export default function AppGlyph({ app, solid = false }) {
  return (
    <span className={`uh-tile${solid ? ' is-solid' : ''}`} style={{ '--glyph-app': `var(${app.color})` }} aria-hidden="true">
      <AppDrawing id={app.id} />
    </span>
  )
}
