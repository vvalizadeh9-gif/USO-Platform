import { useEffect, useState } from 'react'

// The waves on a yellow band (UEP-72): five still arcs that breathe, and two
// rings that travel outward. Decorative. Fills its positioned parent; motion
// and colours: styles/band.css.
//
// By default the waves never stop on their own, so a page that shows them also
// shows PauseMotion (WCAG 2.2.2). `once` is for a work page (UEP-75): a lower
// band whose lines move once in a tab, on the first page, in under 5 seconds,
// and then rest on every page (UEP-97): no pause button.

/** Whether this is the first band of the tab. */
let seen = false
function useFirstBand() {
  const [first] = useState(!seen)
  useEffect(() => { seen = true }, [])
  return first
}

const TOP_LEFT = { cx: 0, cy: 0 }

/** Where the lines stand, by the height of the band's drawing. */
const scene = (height, near, far, rings) => {
  const corner = { cx: 1600, cy: height }
  return {
    height,
    arcs: [...near.map((r) => ({ ...TOP_LEFT, r })), ...far.map((r) => ({ ...corner, r }))],
    rings: [{ ...corner, r: rings[0] }, { ...TOP_LEFT, r: rings[1] }],
  }
}
const LIVING = scene(600, [380, 620], [420, 700, 980], [900, 700])
const ONCE = scene(420, [260], [300, 500, 720, 960], [980, 620])

/** @param {{ paused?: boolean, once?: boolean }} props */
export default function BandWaves({ paused = false, once = false }) {
  const first = useFirstBand()
  const { height, arcs, rings } = once ? ONCE : LIVING
  return (
    <svg
      className={`uep-band-waves${paused ? ' is-paused' : ''}${once ? (first ? ' is-once' : ' is-still') : ''}`}
      viewBox={`0 0 1600 ${height}`}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      {arcs.map((arc) => <circle key={`arc-${arc.cx}-${arc.r}`} className="uep-band-arc" {...arc} />)}
      {rings.map((ring) => <circle key={`ring-${ring.cx}`} className="uep-band-ring" {...ring} />)}
    </svg>
  )
}
