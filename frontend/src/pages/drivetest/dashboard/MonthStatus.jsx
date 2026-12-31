import { RoundButton } from '../../../components/insights-kit/InsightsCard'
import { fmtCount, unitWord } from '../../../components/insights-kit/format'
import { planOf, statusOf } from './board'

function Plan({ month, unit }) {
  const plan = planOf(month)
  if (!plan) return <p className="db-plan"><b>{fmtCount(month.done)} drive-tested</b>{unit === 'villages' && !month.all && <span>The plan is counted in sites</span>}</p>
  return (
    <div className="db-plan">
      <p><b>{fmtCount(month.done)} drive-tested</b><b className={plan.late ? 'is-late' : undefined}>{plan.words}</b></p>
      <span className="db-track" aria-hidden="true"><i style={{ width: `${plan.done}%` }} /><u style={{ left: `${plan.goal}%` }} /></span>
      <p><span>{plan.due}</span><span>{plan.whole}</span></p>
    </div>
  )
}

/**
 * The status of one month (or all years): beside its plan, what was open at the
 * start, what went on air, what was drive-tested and what is left, as steps.
 * `onTested` opens the sites tested in it, `onPending` what is pending now.
 */
export default function MonthStatus({ month, model, unit, canPrev, canNext, onStep, onTested, onPending }) {
  const opens = { tested: onTested, close: onPending }
  const steps = month.future ? [] : statusOf(month, model)
  return (
    <section className="db-status" aria-label={`Status of ${month.label}`}>
      <div className="ik-card is-month">
        <header>
          <h2>{month.label}</h2>
          {!month.all && (
            <div className="ik-tools">
              <RoundButton glyph="left" label="Previous month" disabled={!canPrev} onClick={() => onStep(-1)} />
              <RoundButton glyph="right" label="Next month" disabled={!canNext} onClick={() => onStep(1)} />
            </div>
          )}
        </header>
        {month.future
          ? <p className="db-plan">{month.plan ? <b>{fmtCount(month.plan)} drive tests planned</b> : null}<span>This month has not started yet.</span></p>
          : <Plan month={month} unit={unit} />}
      </div>
      <div className="ik-card is-steps" style={{ '--n': steps.length || 1 }}>
        {month.future && <p className="ik-note">Open, On air, DT and Close come when the month starts.</p>}
        {steps.map((step) => {
          const body = (
            <>
              <b>{step.name}</b>
              <span className="db-figure">{step.sign && <u>{step.sign}</u>}<strong>{fmtCount(step.n)}</strong> <span>{unitWord(step.n, unit)}</span></span>
              <span className="db-level" aria-hidden="true"><i className={`is-${step.tone}`} style={{ bottom: `${step.bottom}%`, height: `${step.height}%` }} /></span>
            </>
          )
          return opens[step.key] && step.n > 0
            ? <button key={step.key} type="button" title={`Show these ${unit}`} onClick={opens[step.key]}>{body}</button>
            : <div key={step.key}>{body}</div>
        })}
      </div>
    </section>
  )
}
