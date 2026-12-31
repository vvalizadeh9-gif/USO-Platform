// UEP's own app icons in full colour, on a 48 grid: the colours are part of
// the drawing, so they need no tile. The badges are cut out of what stands
// behind them, so an icon looks the same on any ground.
import { useId } from 'react'

/** Gradients: from, to, then x1 y1 x2 y2 on the grid. */
const G = {
  yellow: ['#ffe27a', '#ffb300', 10, 6, 36, 44],
  amber: ['#ffc21a', '#f28a00', 26, 24, 46, 46],
  signal: ['#ffb51f', '#ee7a00', 10, 4, 38, 12],
  ink: ['#4a4f5e', '#1b1d24', 8, 4, 40, 44],
  grey: ['#8b93a7', '#4b5265', 8, 4, 30, 44],
  blue: ['#38b6ff', '#2454f0', 6, 4, 36, 40],
  glass: ['#eaf7ff', '#a9d6ff', 10, 8, 30, 32],
  handle: ['#3f7bff', '#1c37b8', 30, 30, 45, 45],
  teal: ['#2fe0c0', '#0a8f9c', 6, 16, 40, 42],
  window: ['#e6fff9', '#a4f0e2', 16, 18, 34, 30],
  wheel: ['#0f6f7d', '#0a4a5c', 10, 34, 40, 46],
  violet: ['#a583ff', '#6a35e8', 8, 4, 34, 44],
  fold: ['#d9c9ff', '#a98bff', 26, 4, 38, 16],
  green: ['#3ddc97', '#0b8f62', 26, 22, 44, 44],
  orange: ['#ff9d3d', '#f0601a', 6, 6, 42, 18],
  paper: ['#fff1df', '#ffcf9c', 10, 14, 38, 44],
  sky1: ['#9fe3ff', '#5cc6fb', 4, 28, 12, 44],
  sky2: ['#5cc6fb', '#2a9df4', 14, 22, 24, 44],
  sky3: ['#2f9bf2', '#1766d8', 26, 14, 36, 44],
  sky4: ['#2a7be8', '#1444b0', 36, 6, 46, 44],
  indigo: ['#8fa6ff', '#4a5bd8', 6, 8, 36, 44],
  lid: ['#dfe6ff', '#a9b8ff', 8, 4, 36, 16],
}
const LINE = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' }

const DAYS = [[14.5, 26], [24, 26], [33.5, 26], [14.5, 35]]
const SEAL = 'M45.66 33.50L43.42 36.56L43.43 40.35L39.82 41.51L37.60 44.59L34 43.40L30.40 44.59L28.18 41.51L24.57 40.35L24.58 36.56L22.34 33.50L24.58 30.44L24.57 26.65L28.18 25.49L30.40 22.41L34 23.60L37.60 22.41L39.82 25.49L43.43 26.65L43.42 30.44z'
const GEAR = 'M22.2 15h2.6l.5 2.2 1.5.9 2.2-.7 1.3 2.3-1.7 1.5v1.7l1.7 1.5-1.3 2.3-2.2-.7-1.5.9-.5 2.2h-2.6l-.5-2.2-1.5-.9-2.2.7-1.3-2.3 1.7-1.5v-1.7l-1.7-1.5 1.3-2.3 2.2.7 1.5-.9z'
const GEAR_AT = 'translate(35 32.5) scale(1.42) translate(-23.5 -22.05)'
const ARROW_DISC = 'M36 24.5a10.5 10.5 0 1 0 0 21 10.5 10.5 0 0 0 0-21z'

/**
 * Each app: `use`, its gradients; `cut`, the badge cut out of what is behind
 * it; `back`, that part; `front`, the rest. `g` gives a gradient's paint.
 */
const ART = {
  home: {
    use: ['yellow', 'ink'],
    front: (g) => (
      <>
        <path fill={g('yellow')} d="M21 5.2a4.8 4.8 0 0 1 6 0l14.2 11.5A5 5 0 0 1 43 20.6V37a6 6 0 0 1-6 6H11a6 6 0 0 1-6-6V20.6a5 5 0 0 1 1.8-3.9z" />
        <path fill={g('ink')} d="M18.5 43V32.5a3.5 3.5 0 0 1 3.5-3.5h4a3.5 3.5 0 0 1 3.5 3.5V43z" />
      </>
    ),
  },
  explorer: {
    use: ['handle', 'blue', 'glass', 'orange'],
    front: (g) => (
      <>
        <path {...LINE} stroke={g('handle')} strokeWidth="7" d="m34.5 34.5 7.5 7.5" />
        <circle fill={g('blue')} cx="20.5" cy="20.5" r="17" />
        <circle fill={g('glass')} cx="20.5" cy="20.5" r="12.8" />
        <path fill={g('orange')} d="M20.5 11.2a7.2 7.2 0 0 1 7.2 7.2c0 5.3-7.2 11.9-7.2 11.9s-7.2-6.6-7.2-11.9a7.2 7.2 0 0 1 7.2-7.2z" />
        <circle fill="#fff" cx="20.5" cy="18.4" r="2.7" />
      </>
    ),
  },
  'drive-test': {
    use: ['signal', 'wheel', 'teal', 'window'],
    front: (g) => (
      <>
        <g {...LINE} stroke={g('signal')} strokeWidth="3.8">
          <path d="M15.5 11.2a12 12 0 0 1 17 0" />
          <path opacity=".6" d="M10 6.2a19.8 19.8 0 0 1 28 0" />
        </g>
        <path fill={g('wheel')} d="M8 36h8v5a3 3 0 0 1-3 3h-2a3 3 0 0 1-3-3zM32 36h8v5a3 3 0 0 1-3 3h-2a3 3 0 0 1-3-3z" />
        <path fill={g('teal')} d="M13.7 18.8a5 5 0 0 1 4.7-3.3h11.2a5 5 0 0 1 4.7 3.3l2.4 6.7A6.5 6.5 0 0 1 43 32v4.5a3.5 3.5 0 0 1-3.5 3.5h-31A3.5 3.5 0 0 1 5 36.5V32a6.5 6.5 0 0 1 6.3-6.5z" />
        <path fill={g('window')} d="M17 20.6a1.9 1.9 0 0 1 1.8-1.3h10.4a1.9 1.9 0 0 1 1.8 1.3l1.7 4.9H15.3z" />
        <path fill="#fff" d="M10.2 32.5a2.6 2.6 0 1 0 5.2 0 2.6 2.6 0 1 0-5.2 0zM32.6 32.5a2.6 2.6 0 1 0 5.2 0 2.6 2.6 0 1 0-5.2 0z" />
      </>
    ),
  },
  acceptance: {
    use: ['violet', 'fold', 'green'],
    cut: <path d={SEAL} strokeWidth="2.4" />,
    back: (g) => (
      <>
        <path fill={g('violet')} d="M12 4h14.5L38 15.5V38a6 6 0 0 1-6 6H12a6 6 0 0 1-6-6V10a6 6 0 0 1 6-6z" />
        <path fill={g('fold')} d="M26.5 4 38 15.5h-7.5a4 4 0 0 1-4-4z" />
        <path {...LINE} stroke="#fff" strokeWidth="3.2" d="M13.5 17.5h7M13.5 25H23" />
      </>
    ),
    front: (g) => (
      <>
        <path fill={g('green')} d={SEAL} />
        <path {...LINE} stroke="#fff" strokeWidth="3.2" d="m29.3 33.8 3.3 3.4 6.2-7" />
      </>
    ),
  },
  'monthly-plan': {
    use: ['paper', 'orange'],
    front: (g) => (
      <>
        <path fill={g('paper')} d="M5 17h38v20a6.5 6.5 0 0 1-6.5 6.5h-25A6.5 6.5 0 0 1 5 37z" />
        <path fill={g('orange')} d="M11.5 6.5h25A6.5 6.5 0 0 1 43 13v5H5v-5a6.5 6.5 0 0 1 6.5-6.5z" />
        <path {...LINE} stroke="#b53c06" strokeWidth="3.6" d="M14.5 4v6M33.5 4v6" />
        <g fill="#e8590c">
          {DAYS.map(([x, y]) => <circle key={`${x} ${y}`} cx={x} cy={y} r="2.8" />)}
          <rect x="20.3" y="31.3" width="7.4" height="7.4" rx="2.4" />
        </g>
      </>
    ),
  },
  insights: {
    use: ['sky1', 'sky2', 'sky3', 'sky4', 'amber'],
    front: (g) => (
      <>
        <rect fill={g('sky1')} x="4" y="31" width="8" height="12.5" rx="3" />
        <rect fill={g('sky2')} x="14.7" y="25" width="8" height="18.5" rx="3" />
        <rect fill={g('sky3')} x="25.4" y="18.5" width="8" height="25" rx="3" />
        <rect fill={g('sky4')} x="36" y="11.5" width="8" height="32" rx="3" />
        <path {...LINE} stroke={g('amber')} strokeWidth="3.8" d="m6 21.5 9.5-8.5 6 4L32 6" />
        <circle fill={g('amber')} cx="32" cy="6" r="3.6" />
      </>
    ),
  },
  data: {
    use: ['indigo', 'lid', 'amber'],
    cut: <path d={ARROW_DISC} strokeWidth="2.4" />,
    back: (g) => (
      <>
        <path fill={g('indigo')} d="M5 11v25c0 4.4 7.6 8 17 8s17-3.6 17-8V11z" />
        <ellipse fill={g('lid')} cx="22" cy="11.5" rx="17" ry="7.5" />
        <path {...LINE} stroke="#fff" strokeWidth="2.6" opacity=".75" d="M5.8 24.5c2 3.3 8.5 5.5 16.2 5.5 3 0 5.8-.3 8.2-.9" />
      </>
    ),
    front: (g) => (
      <>
        <path fill={g('amber')} d={ARROW_DISC} />
        <path {...LINE} stroke="#1b1d24" strokeWidth="3.2" d="M36 40.2V30.5M31.8 34.3l4.2-4.2 4.2 4.2" />
      </>
    ),
  },
  admin: {
    use: ['grey', 'amber'],
    cut: <path transform={GEAR_AT} d={GEAR} strokeWidth="1.8" />,
    back: (g) => (
      <>
        <circle fill={g('grey')} cx="19" cy="13" r="9" />
        <path fill={g('grey')} d="M3.5 39.5C3.5 31.5 10 26 19 26s15.5 5.5 15.5 13.5a4 4 0 0 1-4 4h-23a4 4 0 0 1-4-4z" />
      </>
    ),
    front: (g) => (
      <>
        <path transform={GEAR_AT} fill={g('amber')} stroke={g('amber')} strokeWidth=".9" strokeLinejoin="round" d={GEAR} />
        <circle fill="#1b1d24" cx="35" cy="32.5" r="3.55" />
      </>
    ),
  },
}

/** Whether an app has a drawing. */
// eslint-disable-next-line react-refresh/only-export-components -- beside its drawings
export const hasArt = (id) => Object.hasOwn(ART, id)

/** An app's icon. Decorative: the app's name is always beside it. */
export default function AppArt({ id }) {
  const key = useId().replaceAll(':', '')
  const { use, cut, back, front } = ART[id]
  const g = (name) => `url(#${key}${name})`
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" focusable="false" data-art={id}>
      <defs>
        {use.map((name) => {
          const [from, to, x1, y1, x2, y2] = G[name]
          return (
            <linearGradient key={name} id={key + name} gradientUnits="userSpaceOnUse" {...{ x1, y1, x2, y2 }}>
              <stop stopColor={from} /><stop offset="1" stopColor={to} />
            </linearGradient>
          )
        })}
        {cut && (
          <mask id={`${key}cut`} maskUnits="userSpaceOnUse" x="0" y="0" width="48" height="48">
            <path fill="#fff" d="M0 0h48v48H0z" /><g stroke="#000" strokeLinejoin="round">{cut}</g>
          </mask>
        )}
      </defs>
      {back && <g mask={g('cut')}>{back(g)}</g>}
      {front(g)}
    </svg>
  )
}
