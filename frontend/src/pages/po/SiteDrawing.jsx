import { useId } from 'react'

const GROUND = 300
const PX = 4.3 // one meter
const TALLEST = 60
const SECTION = 6
const TOP = GROUND - TALLEST * PX
const HALF_TOP = 7
const HALF_FOOT = 33
const MIDDLE = 120

const halfAt = (meters) => HALF_TOP + ((HALF_FOOT - HALF_TOP) * (TALLEST - meters)) / TALLEST
const yAt = (meters) => GROUND - meters * PX

/** The steel of the tower: two legs, and a cross in every section. */
function steel() {
  const lines = [`M${MIDDLE - HALF_FOOT},${GROUND}L${MIDDLE - HALF_TOP},${TOP}`, `M${MIDDLE + HALF_FOOT},${GROUND}L${MIDDLE + HALF_TOP},${TOP}`]
  for (let low = 0; low < TALLEST; low += SECTION) {
    const a = halfAt(low), b = halfAt(low + SECTION), y = yAt(low), z = yAt(low + SECTION)
    lines.push(`M${MIDDLE - a},${y}L${MIDDLE + b},${z}`, `M${MIDDLE + a},${y}L${MIDDLE - b},${z}`, `M${MIDDLE - b},${z}H${MIDDLE + b}`)
  }
  return lines.join('')
}
const STEEL = steel()

/**
 * One site, drawn from the parts a PO can pay. The parts of the chosen PO are
 * solid and the others fade. The tower has the height of the chosen type: it
 * slides up from the ground, so only a transform moves.
 */
export default function SiteDrawing({ scopes, height, label }) {
  const id = useId()
  const part = (scope) => `po-part is-${scope}${scopes.includes(scope) ? ' is-on' : ''}`
  const down = { transform: `translateY(${(TALLEST - height) * PX}px)` }
  return (
    <svg className="po-site-art" viewBox="0 0 240 372" role="img" aria-label={label}>
      <defs><clipPath id={id}><rect x="0" y="-20" width="240" height={GROUND + 20} /></clipPath></defs>
      <path className="po-earth" d={`M0,${GROUND}H240V354Q120,372 0,354Z`} />
      <g clipPath={`url(#${id})`}>
        <g className="po-rise" style={down}>
          <g className={part('CWC')}><path className="is-stroke" d={STEEL} /></g>
          <g className={part('TI')}>
            <rect x={MIDDLE - 21} y={TOP + 4} width="7" height="30" rx="2" /><rect x={MIDDLE + 14} y={TOP + 4} width="7" height="30" rx="2" /><rect x={MIDDLE - 4} y={TOP - 2} width="8" height="30" rx="2" />
            <circle cx={MIDDLE + 20} cy={TOP + 52} r="9" /><path className="is-stroke" d={`M${MIDDLE},${TOP - 2}V${TOP - 16}`} />
            <g className="po-waves"><path d={`M${MIDDLE - 32},${TOP + 6}q-7,13 0,26`} /><path d={`M${MIDDLE - 41},${TOP}q-11,19 0,38`} /><path d={`M${MIDDLE + 32},${TOP + 6}q7,13 0,26`} /><path d={`M${MIDDLE + 41},${TOP}q11,19 0,38`} /></g>
          </g>
        </g>
      </g>
      <g className={part('TI')}><rect x="176" y={GROUND - 30} width="24" height="30" rx="2" /><path className="is-cut" d={`M181,${GROUND - 22}h14M181,${GROUND - 15}h14`} /></g>
      <g className={part('CWC')}><path className="is-stroke" d={`M16,${GROUND}v-17M46,${GROUND}v-17M194,${GROUND}v-0M224,${GROUND}v-17M16,${GROUND - 12}h50M210,${GROUND - 12}h14`} /></g>
      <g className={part('F')}><path d={`M${MIDDLE - 48},${GROUND}h30v16h10v12h-50v-12h10ZM${MIDDLE + 18},${GROUND}h30v16h10v12h-50v-12h10Z`} /></g>
      <g className={part('SA')}><path d={`M${MIDDLE - 108},${GROUND + 1}h216v5h-216Z`} /><path className="po-pin" d="M34,256c0,10 -12,24 -12,24s-12,-14 -12,-24a12,12 0 0 1 24,0Z" /><circle className="is-cut-fill" cx="22" cy="256" r="4.5" /></g>
    </svg>
  )
}
