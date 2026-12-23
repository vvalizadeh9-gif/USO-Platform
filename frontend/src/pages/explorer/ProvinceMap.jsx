import IRAN from './iranMini.json'

/** A small map of Iran with the site's province in yellow. Paths and centres
 * are precomputed by scripts/build-iran-mini.py; provinces are matched on
 * their Persian name as the provinces table stores it. Decorative: the
 * province's name stands beside it. */
export default function ProvinceMap({ province }) {
  const here = IRAN.provinces[province]
  return (
    <svg className="xp-map" viewBox={IRAN.viewBox} aria-hidden="true" focusable="false">
      {Object.entries(IRAN.provinces).map(([name, p]) => (
        <path key={name} d={p.d} className={name === province ? 'is-here' : undefined} />
      ))}
      {here && (
        <g transform={`translate(${here.c.join(' ')})`}>
          <circle r="60" className="xp-map-halo" />
          <circle r="28" className="xp-map-dot" />
        </g>
      )}
    </svg>
  )
}
