import { fmtCount } from '../../../components/insights-kit/format'
import { statusOf, wordsOf } from './board'

/**
 * The status of the month chosen in the chart (or of all years), small: beside
 * its plan, what was open at the start, what went on air, what was drive-tested
 * and what is left, as steps. `opens`: what a step opens, by its key. A page with
 * other steps (Acceptance) gives its own `steps`, `words` and `later`, the line of
 * a month that is still to come.
 */
export default function MonthStrip({
  month, model, today, unit, opens, words = wordsOf(month, today, unit), steps = month.future ? [] : statusOf(month, model),
  later = 'Open, On air, DT and Close come when the month starts.',
}) {
  return (
    <section className="ik-card db-strip" aria-label={`Status of ${month.label}`} style={{ '--n': steps.length || 1 }}>
      <div className="db-month">
        <p><b>{month.label}</b>{words.verdict && <b className={words.late ? 'is-late' : undefined}>{words.verdict}</b>}</p>
        <p><span>{words.line}</span><span>{words.aside}</span></p>
      </div>
      {month.future && <p className="ik-note">{later}</p>}
      {steps.map((step) => {
        const body = (
          <>
            <span>{step.name} <b>{step.sign && `${step.sign} `}{fmtCount(step.n)}</b></span>
            <span className="db-level" aria-hidden="true"><i className={`db-${step.tone}`} style={{ bottom: `${step.bottom}%`, height: `${step.height}%` }} /></span>
          </>
        )
        return opens[step.key] && step.n > 0
          ? <button key={step.key} type="button" title={`Show these ${unit}`} onClick={opens[step.key]}>{body}</button>
          : <div key={step.key}>{body}</div>
      })}
    </section>
  )
}
