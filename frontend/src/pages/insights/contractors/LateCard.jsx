import StepCard from './StepCard'
import { lateRows } from './model'

/** Who holds the waiting work of one step, the most late first. A press opens
 * the list of it. */
export default function LateCard({ data, step, chosen, onOpen }) {
  const rows = lateRows(data, step.key)
  const most = Math.max(1, ...rows.map((r) => r.waiting))
  const sub = `${step.key === 'dt' ? 'Sites' : 'Villages'} waiting${step.key === 'both' ? ' for one or both' : ''}. Dark: more than ${data.late_after} days.`
  return (
    <StepCard title={step.title} sub={sub}>
      <div className="cp-rows">
        {rows.map((row) => (
          <button key={row.id} type="button" className={`cp-row is-late-row${chosen != null && row.id !== chosen ? ' is-dim' : ''}`}
            aria-label={`${row.name}: ${row.late} late of ${row.waiting} waiting`} onClick={() => onOpen(step.key, row.id)}>
            <span title={row.name}>{row.name}</span>
            <u className="cp-stack" aria-hidden="true">
              <i className="is-late" style={{ width: `${(row.late / most) * 100}%` }} />
              <i style={{ width: `${((row.waiting - row.late) / most) * 100}%` }} />
            </u>
            <b className={row.late ? 'is-late' : undefined}>{row.late}</b>
            <small>of {row.waiting}</small>
          </button>
        ))}
      </div>
    </StepCard>
  )
}
