// The UEP mark (UEP-119): a golden telecom tower with its signal, in the
// style of the app icons (art/AppArt.jsx). Inline rather than an <img> so the
// signal can draw in. assets/uep-mark.svg (browser tab) and public/icons/
// (phone) are the same drawing.
//
// Decorative: it always sits beside the "UEP" wordmark, which names it.
import { useId } from 'react'

/** Gradients on the 48 grid: x1 y1 x2 y2, then the colours. */
const INK = [10, 6, 38, 44, '#4a4f5e', '#1b1d24']
const LOOKS = {
  dark: {
    tile: [6, 0, 40, 48, '#4a4f5e', '#24262e', '#15161b'],
    legs: [12, 8, 36, 44, '#ffe88f', '#ffc61a', '#ffae00'],
    steel: [14, 20, 34, 44, '#ffb51f', '#ee7a00'],
    signal: [8, 4, 40, 26, '#ffc53d', '#f28a00'],
    light: [16, 6, 32, 34, '#ffffff', '#e4e7ef'],
  },
  yellow: {
    tile: [6, 0, 40, 48, '#ffe27a', '#ffcc00', '#ffb300'],
    legs: INK,
    steel: [14, 20, 34, 44, '#8a6a10', '#5c4300'],
    signal: INK,
    light: [16, 6, 32, 34, '#ffffff', '#fff6d6'],
  },
}

const FULL = {
  signal: [
    'M30.84 8.34A9.2 9.2 0 0 1 30.84 20.66M17.16 20.66A9.2 9.2 0 0 1 17.16 8.34',
    'M35.44 4.2A15.4 15.4 0 0 1 35.44 24.8M12.56 24.8A15.4 15.4 0 0 1 12.56 4.2',
  ],
  steel: 'M20 26.6L31.4 36.4M28 26.6L16.6 36.4M20.4 26.2h7.2M16.8 36.6h14.4',
  legs: 'M24 16L14.2 43M24 16l9.8 27',
  light: { cy: 14.5, r: 4.3 },
  width: { signal: 3.2, steel: 2.3, legs: 4.2 },
}
/** Up to 28px: one wave, one beam, thicker lines. */
const SMALL = {
  signal: ['M33.66 6.3A13 13 0 0 1 33.66 23.7M14.34 23.7A13 13 0 0 1 14.34 6.3'],
  steel: 'M19.8 31.5h8.4',
  legs: 'M24 17L15.5 41.5M24 17l8.5 24.5',
  light: { cy: 15.5, r: 5 },
  width: { signal: 4.4, steel: 4, legs: 5 },
}

/**
 * @param {{ size?: number, yellow?: boolean, animated?: boolean, className?: string }} props
 *   yellow: a dark tower on a yellow tile, for white and dark places. Without
 *     it, the golden tower on a dark tile, for the yellow bands.
 *   bare: that dark tower without its tile, for the yellow bands, where the
 *     band itself is the tile.
 *   animated: each wave carries `uep-mark-arc` and its index, for the draw-in.
 */
export default function UepMark({ size = 30, yellow = false, bare = false, animated = false, className }) {
  const key = useId().replaceAll(':', '')
  const paint = (name) => `url(#${key}${name})`
  const onYellow = yellow || bare
  const { signal, steel, legs, light, width } = size <= 28 ? SMALL : FULL
  return (
    <svg className={className} width={size} height={size} viewBox={bare ? '3 1 42 42' : '0 0 48 48'} aria-hidden="true" focusable="false">
      <defs>
        {Object.entries(LOOKS[onYellow ? 'yellow' : 'dark']).map(([name, [x1, y1, x2, y2, ...colours]]) => (
          <linearGradient key={name} id={key + name} gradientUnits="userSpaceOnUse" {...{ x1, y1, x2, y2 }}>
            {colours.map((c, i) => <stop key={c} offset={i / (colours.length - 1)} stopColor={c} />)}
          </linearGradient>
        ))}
      </defs>
      {!bare && <rect width="48" height="48" rx="11.5" fill={paint('tile')} />}
      <g transform="translate(1.44 .97) scale(.94)" fill="none" strokeLinecap="round" strokeLinejoin="round">
        {signal.map((d, i) => (
          <path key={d} d={d} stroke={paint('signal')} strokeWidth={width.signal}
            opacity={i === 1 ? (onYellow ? 0.45 : 0.6) : undefined}
            className={animated ? 'uep-mark-arc' : undefined}
            style={animated ? { '--uep-arc': i } : undefined} />
        ))}
        <path d={steel} stroke={paint('steel')} strokeWidth={width.steel} />
        <path d={legs} stroke={paint('legs')} strokeWidth={width.legs} />
        <circle cx="24" {...light} fill={paint('light')} />
      </g>
    </svg>
  )
}
