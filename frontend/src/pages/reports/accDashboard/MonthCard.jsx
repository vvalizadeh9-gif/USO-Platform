import InsightsCard, { RoundButton } from '../../../components/insights-kit/InsightsCard'
import StepsChart from '../../../components/insights-kit/StepsChart'
import { fmtCount } from '../../../components/insights-kit/format'
import { stepsOf } from './model'

function NotStarted({ month, stream }) {
  return (
    <div className="ik-soon">
      {month.plan ? <><strong>{fmtCount(month.plan)}</strong><span>{stream === 'village' ? 'acceptances' : 'approvals'} planned</span></> : null}
      <span>This month has not started yet.</span>
    </div>
  )
}

/** One month as steps: at the start + tested − accepted = now. Accepted opens
 * that month's villages. */
export default function MonthCard({ month, stream, unit, basket, canPrev, canNext, onStep, onOpenAccepted }) {
  const steps = month.future ? [] : stepsOf(month, { stream, basket }).map((step) => (
    step.key === 'accepted' && !month.all && month.done > 0 ? { ...step, title: `Show these ${unit}`, onOpen: onOpenAccepted } : step
  ))
  const arrows = !month.all && (
    <>
      <RoundButton glyph="left" label="Previous month" disabled={!canPrev} onClick={() => onStep(-1)} />
      <RoundButton glyph="right" label="Next month" disabled={!canNext} onClick={() => onStep(1)} />
    </>
  )
  return (
    <InsightsCard area="month" title={month.label} tools={arrows}
      sub={month.future ? null : `${unit === 'villages' ? 'Villages' : 'Sites'} remaining`}>
      {month.future ? <NotStarted month={month} stream={stream} /> : <StepsChart steps={steps} />}
    </InsightsCard>
  )
}
