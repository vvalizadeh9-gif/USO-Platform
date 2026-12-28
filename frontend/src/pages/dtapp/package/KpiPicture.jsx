import { LIMIT_AT, heightOf } from './kpis'

const BARS = [0, 1, 2, 3, 4].map((n) => `M${7 + n * 8.5} 32v${-(5 + n * 5.5)}`)
const DOTS = Array.from({ length: 10 }, (_, n) => `M${6 + (n % 5) * 9} ${n < 5 ? 25 : 14}h.01`)
const WAVE = 'M3 19C7 5 11 5 15 19S23 33 27 19S35 5 39 19L45 29'
const BROKEN = 'M3 19L7 9L11 28L15 13M22 22L26 10L30 27M37 14L41 25L45 19'
const ARC = 'M7 31A19 19 0 1 1 41 31'
const ARROWS = { down: 'M24 14v14M18 22.500l6 6l6-6', up: 'M24 29V15M18 20.500l6-6l6 6' }
const ARC_CENTRE = { x: 24, y: 22.5, r: 19 }

/** Of `count` marks, how many are lit. The limit lies between the lit ones of a pass and of a failure. */
const litOf = (count, reach, isOk) => (isOk ? Math.ceil(reach * count) : Math.max(1, Math.floor(reach * count)))

function Marks({ paths, reach, answer }) {
  const lit = answer ? litOf(paths.length, reach, answer.ok) : 0
  return paths.map((d, n) => <path key={d} d={d} className={n < lit ? 'is-lit' : undefined} />)
}

/** A speed gauge: filled up to the result, with a mark at the limit and the way of the traffic inside. */
function Gauge({ word, reach, answer }) {
  const sweep = 233
  const angle = ((-206.5 + sweep * LIMIT_AT) * Math.PI) / 180
  const at = (r) => `${(ARC_CENTRE.x + r * Math.cos(angle)).toFixed(1)} ${(ARC_CENTRE.y + r * Math.sin(angle)).toFixed(1)}`
  return (
    <>
      <path d={ARC} />
      {answer && <path d={ARC} className="is-lit kp-arc" pathLength="1" style={{ '--reach': reach }} />}
      <path d={`M${at(15)}L${at(22.5)}`} className="kp-limit" />
      <path d={ARROWS[word]} className={`kp-arrow${answer ? ' is-lit' : ''}`} />
    </>
  )
}

/** The picture of a KPI, drawn from its result: phone bars, a wave, a speed gauge, or ten dots. */
export default function KpiPicture({ item, answer }) {
  const reach = answer ? heightOf(answer.value, item) : 0
  const { word } = item
  return (
    <svg className={`kp-picture is-${word}`} viewBox="0 0 48 38" aria-hidden="true">
      {word === 'level' && <Marks paths={BARS} reach={reach} answer={answer} />}
      {word === 'quality' && <path d={answer && !answer.ok ? BROKEN : WAVE} className={answer ? 'is-lit' : undefined} />}
      {ARROWS[word] && <Gauge word={word} reach={reach} answer={answer} />}
      {word.startsWith('least') && <Marks paths={DOTS} reach={reach} answer={answer} />}
    </svg>
  )
}
