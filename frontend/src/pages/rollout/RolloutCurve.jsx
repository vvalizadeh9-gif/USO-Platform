import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { formatNumber } from '../../lib/numbers'
import Drawing from './chart/Drawing'
import { LASTS, WORDS, columnsOf, drawCurve, isApproval, isGoal } from './chart/curve'
import { readColours } from './chart/colours'
import useSize from './chart/useSize'
import Count from './Count'
import { STEP_LINK, percent, rateText, readSteps } from './rolloutModel'

/** The words follow the curve; ICT and CRA come together, Accepted last. */
const DELAYS = [0.25, 0.47, 0.69, 0.91, 0.91, 1.41]

/**
 * All villages, from assigned to accepted, as one golden curve (UEP-101). Each
 * step's words are a link to its Insights page. Villages are the number, sites
 * the second one. The chart says it all by itself, so the card has no title.
 */
export default function RolloutCurve({ steps: raw }) {
  const steps = useMemo(() => readSteps(raw), [raw])
  const colours = useMemo(readColours, [])
  const [box, { w, h }] = useSize()
  const [at, setAt] = useState(null)
  const columns = useMemo(() => (w > 0 ? columnsOf(steps, w, h) : []), [steps, w, h])
  const draw = useCallback((ctx, t) => drawCurve(ctx, t, { w, h, columns, at, colours }), [w, h, columns, at, colours])
  return (
    <section className="ik-card is-funnel" aria-label="From assigned to accepted, villages of all time">
      <div className="rc-stage" ref={box}>
        <Drawing w={w} h={h} draw={draw} lasts={LASTS} />
        <Pair columns={columns.filter(({ step }) => isApproval(step.key))} h={h} />
        {columns.map((column, i) => <Step key={column.step.key} column={column} h={h} delay={DELAYS[i]} onPoint={setAt} />)}
      </div>
    </section>
  )
}

/** The bracket over ICT and CRA. */
function Pair({ columns: [first, second], h }) {
  if (!second) return null
  return (
    <p className="rc-pair" style={{ left: first.left + 8, width: first.width * 2 - 16, top: h - first.level - WORDS - 18 }}>
      <span>In parallel</span>
    </p>
  )
}

function Step({ column: { step, mid, width, own, level, hasRateInside }, h, delay, onPoint }) {
  const point = () => onPoint(step.key)
  const leave = () => onPoint(null)
  return (
    <>
      <Link to={STEP_LINK[step.key]} className="rc-words" style={{ left: mid, top: h - level - WORDS, width: width - 8, height: WORDS, animationDelay: `${delay}s` }}
        aria-label={`${step.label}: ${formatNumber(step.villages)} villages, ${formatNumber(step.sites)} sites. Open in Insights`}
        title={`${formatNumber(step.sites)} sites`} onMouseEnter={point} onMouseLeave={leave} onFocus={point} onBlur={leave}>
        <span>{step.label}</span>
        <b><Count value={step.villages} /></b>
        <small>villages{!hasRateInside && step.rate !== null && `, ${percent(step.rate)}`}</small>
      </Link>
      {hasRateInside && (
        <p className={`rc-rate${isGoal(step.key) ? ' is-goal' : ''}`} style={{ left: mid, top: h - own + (own < 40 ? 4 : 8), animationDelay: `${delay + 0.4}s` }}>{rateText(step)}</p>
      )}
    </>
  )
}
