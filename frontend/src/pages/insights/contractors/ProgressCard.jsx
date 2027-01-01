import { useTip } from '../../../components/insights-kit/tip'
import StepCard from './StepCard'
import { isSlow, progressRows, showPercent } from './model'

const days = (n) => (n == null ? 'None' : String(n))

/** The bar of one contractor: what is done, what was rejected and the rest. */
function Mark({ row }) {
  const part = (n) => `${row.total ? (n / row.total) * 100 : 0}%`
  const bad = row.rejected ?? 0
  return (
    <u className="cp-stack">
      <i className="is-done" style={{ width: part(row.done) }} />
      {bad > 0 && <i className="is-late" style={{ width: part(bad) }} />}
      <i style={{ width: part(row.total - row.done - bad) }} />
    </u>
  )
}

const LegendOf = ({ items }) => <span className="cp-legend">{items.map(([look, label]) => <span key={label}><i className={look} />{label}</span>)}</span>

/** How far each contractor is at one step, and how many days they take.
 * @param {{ data: object, step: {key: string, title: string, done: string, days: string}, chosen: number | null, onChoose: (id: number) => void }} props */
export default function ProgressCard({ data, step, chosen, onChoose }) {
  const tip = useTip()
  const rows = progressRows(data, step.key)
  const typical = data.steps[step.key].days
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
    <StepCard title={step.title} sub={<LegendOf items={step.legend} />}
      beside={<p className="cp-average">{typical == null ? 'No days yet' : <><b>{typical}</b> days on average</>}<span>{step.days}</span></p>}>
      <>
          <div className="cp-row cp-titles" aria-hidden="true"><span /><span /><b>Done</b><b>Days</b></div>
          <div className="cp-rows">
            {rows.map((row) => (
              <button key={row.id} type="button" aria-pressed={row.id === chosen} onClick={() => onChoose(row.id)} aria-label={spoken(row)} className={`cp-row${dim(row)}`} {...tip(facts(row))}>
                <span title={row.name}>{row.name}</span>
                <Mark row={row} />
                <b>{showPercent(row.share)}</b>
                <em className={late(row)}>{days(row.days)}</em>
              </button>
            ))}
          </div>
      </>
    </StepCard>
  )
}
