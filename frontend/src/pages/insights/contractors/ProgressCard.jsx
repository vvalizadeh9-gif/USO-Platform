import { useTip } from '../../../components/insights-kit/tip'
import StepCard from './StepCard'
import { isSlow, overallShare, progressRows, showPercent } from './model'

const days = (n) => (n == null ? 'None' : String(n))

/** The bar of one contractor, in the form that fits the step. */
function Mark({ step, row, most, average }) {
  if (step === 'dt') {
    return (
      <u className="cp-bullet" style={{ width: `${(row.total / most) * 100}%` }}>
        <i style={{ width: `${row.share ?? 0}%` }} />
      </u>
    )
  }
  if (step === 'ict') {
    const part = (n) => `${row.total ? (n / row.total) * 100 : 0}%`
    return (
      <u className="cp-stack">
        <i className="is-done" style={{ width: part(row.done) }} />
        <i className="is-late" style={{ width: part(row.rejected) }} />
        <i style={{ width: part(row.total - row.done - row.rejected) }} />
      </u>
    )
  }
  return (
    <u className="cp-dots">
      {average != null && <s style={{ left: `${average}%` }} />}
      {row.share != null && <i className={row.share < average ? 'is-late' : undefined} style={{ left: `${row.share}%` }} />}
    </u>
  )
}

/** How far each contractor is at one step, and how many days they take.
 * @param {{ data: object, step: {key: string, title: string, done: string, days: string}, chosen: number | null }} props */
export default function ProgressCard({ data, step, chosen }) {
  const tip = useTip()
  const rows = progressRows(data, step.key)
  const average = overallShare(rows)
  const typical = data.steps[step.key].days
  const most = Math.max(1, ...rows.map((r) => r.total))
  const columns = step.key === 'both'
  if (columns) rows.sort((a, b) => (b.share ?? -1) - (a.share ?? -1) || a.name.localeCompare(b.name))
  const facts = (row) => ({
    title: row.name,
    rows: [
      { label: step.key === 'dt' ? 'Sites assigned' : 'Villages drive-tested', value: row.total },
      { label: 'Done', value: row.done },
      ...(step.key === 'ict' ? [{ label: 'Rejected', value: row.rejected }] : []),
      { label: step.days, value: row.days == null ? 'No dates' : `${row.days} days` },
    ],
  })
  const dim = (row) => (chosen != null && row.id !== chosen ? ' is-dim' : '')
  const late = (row) => (isSlow(row.days, typical) ? 'is-late' : undefined)
  const spoken = (row) => `${row.name}: ${showPercent(row.share)} done, ${row.days == null ? 'no days' : `${row.days} days`}`

  return (
    <StepCard title={step.title} sub={step.done}
      beside={<p className="cp-average">{typical == null ? 'No days yet' : <><b>{typical}</b> days on average</>}<span>{step.days}</span></p>}>
      {columns ? (
        <div className="cp-columns">
          {rows.map((row) => (
            <div key={row.id} role="img" tabIndex={0} aria-label={spoken(row)} className={`cp-column${dim(row)}`} {...tip(facts(row))}>
              <b className={row.share < average ? 'is-late' : undefined}>{showPercent(row.share)}</b>
              <u><i className={row.share < average ? 'is-late' : undefined} style={{ height: `${row.share ?? 0}%` }} /></u>
              <span title={row.name}>{row.name}</span>
              <em className={late(row)}>{row.days == null ? 'None' : `${row.days} days`}</em>
            </div>
          ))}
        </div>
      ) : (
        <>
          <div className="cp-row cp-titles" aria-hidden="true"><span /><span /><b>Done</b><b>Days</b></div>
          <div className="cp-rows">
            {rows.map((row) => (
              <div key={row.id} role="img" tabIndex={0} aria-label={spoken(row)} className={`cp-row${dim(row)}`} {...tip(facts(row))}>
                <span title={row.name}>{row.name}</span>
                <Mark step={step.key} row={row} most={most} average={average} />
                <b>{showPercent(row.share)}</b>
                <em className={late(row)}>{days(row.days)}</em>
              </div>
            ))}
          </div>
        </>
      )}
    </StepCard>
  )
}
