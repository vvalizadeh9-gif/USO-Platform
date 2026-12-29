import { FIELDS } from './model'

/** How many sites or villages changed each other value, the most first. */
export default function OtherChanges({ rows, chosen, onPick }) {
  const sorted = [...rows].sort((a, b) => b.count - a.count)
  const most = sorted[0].count
  return (
    <section className="wc-other" aria-label="Other changes">
      <h2>Other changes</h2>
      <ul>
        {sorted.map(({ field, count }) => {
          const words = <><span>{FIELDS[field]}</span><i aria-hidden="true"><i style={{ width: `${(100 * count) / most}%` }} /></i><b>{count.toLocaleString('en-US')}</b></>
          return <li key={field}>{onPick ? <button type="button" aria-pressed={chosen?.field === field} onClick={() => onPick({ kind: 'value', field })}>{words}</button> : <div>{words}</div>}</li>
        })}
      </ul>
    </section>
  )
}
