// The UEP mark (UEP-26): a corner with three signal arcs, the same waves the
// sign-in band carries. Inline rather than an <img> so the arcs can draw in.
// The files in src/assets/ are the same drawing, for the header and favicon.
//
// Decorative: it always sits beside the "UEP" wordmark, which names it.

const ARCS = [
  'M7 16.2a6.8 6.8 0 0 1 6.8 6.8',
  'M7 9.6a13.4 13.4 0 0 1 13.4 13.4',
  'M7 3.2a19.8 19.8 0 0 1 19.8 19.8',
]

const COLOURS = {
  plain: { tile: 'var(--uep-accent)', arc: 'var(--uep-on-accent)' },
  onDark: { tile: 'var(--uep-on-brand)', arc: 'var(--uep-accent)' },
  brand: { tile: 'var(--uep-chrome-brand)', arc: 'var(--uep-chrome-brand-arc)' },
  ink: { tile: 'var(--uep-hm-ink)', arc: 'var(--uep-hm-yellow)' },
}

/**
 * @param {{ size?: number, onDark?: boolean, brand?: boolean, ink?: boolean, animated?: boolean, className?: string }} props
 *   onDark: white tile with cobalt arcs, for the deep cobalt band.
 *   brand: MTN-yellow tile with ink arcs (the rail's logo, UEP-47).
 *   ink: ink tile with MTN-yellow arcs (on Home's yellow band, UEP-73).
 *   animated: each arc carries `uep-mark-arc` and its index, for the draw-in.
 */
export default function UepMark({ size = 30, onDark = false, brand = false, ink = false, animated = false, className }) {
  const { tile, arc } = COLOURS[ink ? 'ink' : brand ? 'brand' : onDark ? 'onDark' : 'plain']
  const outerOpacity = onDark ? 0.38 : 0.45
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 30 30"
      aria-hidden="true"
      focusable="false"
    >
      <rect width="30" height="30" rx="7" style={{ fill: tile }} />
      {ARCS.map((d, i) => (
        <path
          key={d}
          d={d}
          fill="none"
          strokeWidth="2.6"
          strokeLinecap="round"
          opacity={i === 2 ? outerOpacity : undefined}
          className={animated ? 'uep-mark-arc' : undefined}
          style={{ stroke: arc, ...(animated ? { '--uep-arc': i } : null) }}
        />
      ))}
    </svg>
  )
}
