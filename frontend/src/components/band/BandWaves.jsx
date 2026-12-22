// The waves on a yellow band (UEP-72): five still arcs that breathe, and two
// rings that travel outward. Decorative. Fills its positioned parent; motion
// and colours: styles/band.css.
//
// The waves never stop on their own, so a page that shows them also shows
// PauseMotion (WCAG 2.2.2).

const TOP_LEFT = { cx: 0, cy: 0 }
const BOTTOM_RIGHT = { cx: 1600, cy: 600 }

const ARCS = [
  { ...TOP_LEFT, r: 380 },
  { ...TOP_LEFT, r: 620 },
  { ...BOTTOM_RIGHT, r: 420 },
  { ...BOTTOM_RIGHT, r: 700 },
  { ...BOTTOM_RIGHT, r: 980 },
]
const RINGS = [
  { ...BOTTOM_RIGHT, r: 900 },
  { ...TOP_LEFT, r: 700 },
]

/** @param {{ paused?: boolean }} props */
export default function BandWaves({ paused = false }) {
  return (
    <svg
      className={`uep-band-waves${paused ? ' is-paused' : ''}`}
      viewBox="0 0 1600 600"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      {ARCS.map((arc) => <circle key={`arc-${arc.cx}-${arc.r}`} className="uep-band-arc" {...arc} />)}
      {RINGS.map((ring) => <circle key={`ring-${ring.cx}`} className="uep-band-ring" {...ring} />)}
    </svg>
  )
}
