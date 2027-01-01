import { useTip } from '../../../components/insights-kit/tip'
import StepCard from './StepCard'
import { monthRows } from './model'

/** The recorded months of one step, at most twelve: done, what the plan still missed, and the plan
 * as a line. */
export default function MonthCard({ data, step, chosen, name }) {
  const tip = useTip()
  const every = monthRows(data, step.key, chosen), rows = every.filter((r) => r.done != null)
  const top = Math.max(1, ...rows.map((r) => Math.max(r.done ?? 0, r.plan ?? 0)))
  const at = (n) => (n / top) * 100
  // The line breaks at a month without a plan.
  const line = rows.reduce((path, row, i) => {
    if (row.plan == null) return path
    const x = i * 100 + 50
    const y = 100 - at(row.plan)
    return `${path}${rows[i - 1]?.plan == null ? `M${x} ${y}` : `L${x} ${y}`}`
  }, '')
  return (
    <StepCard title={step.title} sub={<span className="cp-legend"><span><i className="is-done" />Done</span><span><i className="is-miss" />Missed</span><span><i className="is-plan" />Plan</span>{rows.length > 0 && rows.length < every.length && <span>Recorded since {rows[0].title}</span>}</span>} beside={<p className="cp-who" title={name}>{name}</p>}>
      <div className="cp-months" style={{ '--n': rows.length }}>
        <svg viewBox={`0 0 ${rows.length * 100} 100`} preserveAspectRatio="none" aria-hidden="true"><path vectorEffect="non-scaling-stroke" d={line} /></svg>
        {rows.map((row) => (
          <div key={row.key} role="img" tabIndex={0} className={`cp-month${row.open ? ' is-open' : ''}`}
            aria-label={`${row.title}: ${row.done == null ? 'not recorded' : `${row.done} done`}${row.plan == null ? '' : `, plan ${row.plan}`}`}
            {...tip({
              title: row.open ? `${row.title} (so far)` : row.title,
              rows: [
                { label: 'Done', value: row.done ?? 'Not recorded' },
                { label: 'Plan', value: row.plan ?? 'No plan' },
                ...(row.missed ? [{ label: 'Missed', value: row.missed }] : []),
              ],
            })}>
            <div className="cp-plot">
              <div className="cp-miss" style={{ height: `${at(row.missed)}%` }}>{row.missed > 0 && <em>{row.missed}</em>}</div>
              <div className="cp-done" style={{ height: `${at(row.done ?? 0)}%` }}>{row.plan == null && row.done > 0 && <em>{row.done}</em>}</div>
            </div>
            <small>{row.label}</small>
          </div>
        ))}
      </div>
    </StepCard>
  )
}
