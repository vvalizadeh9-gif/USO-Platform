import InsightsCard, { RoundButton } from './InsightsCard'
import StepsChart from './StepsChart'
import { fmtCount } from './format'

function NotStarted({ plan, planned }) {
  return (
    <div className="ik-soon">
      {plan ? <><strong>{fmtCount(plan)}</strong><span>{planned} planned</span></> : null}
      <span>This month has not started yet.</span>
    </div>
  )
}

/** One month (or `all` years) as steps. A month that has not started shows its
 * plan: `planned` is what the plan counts. */
export default function MonthCard({ month, steps, sub, planned, canPrev, canNext, onStep, onClose }) {
  const arrows = (
    <>
      {!month.all && <RoundButton glyph="left" label="Previous month" disabled={!canPrev} onClick={() => onStep(-1)} />}
      {!month.all && <RoundButton glyph="right" label="Next month" disabled={!canNext} onClick={() => onStep(1)} />}
      {onClose && <RoundButton glyph="close" label="Close the month" onClick={onClose} />}
    </>
  )
  return (
    <InsightsCard area="month" title={month.label} tools={arrows} sub={month.future ? null : sub}>
      {month.future ? <NotStarted plan={month.plan} planned={planned} /> : <StepsChart steps={steps} />}
    </InsightsCard>
  )
}
