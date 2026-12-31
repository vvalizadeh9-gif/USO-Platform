import { useMemo, useState } from 'react'
import { fmtCount } from '../../../components/insights-kit/format'
import { useTip } from '../../../components/insights-kit/tip'
import TabCard from './TabCard'
import { waitingTable } from './board'

/** Why sites are problematic, or who has the ongoing ones, and how long they
 * wait: one bar a line, darker for longer. A line opens its sites. */
export default function WaitingCard({ data, unit, onOpen }) {
  const [tab, setTab] = useState('pr')
  const tipOf = useTip()
  const tables = useMemo(() => ({ pr: waitingTable(data, unit, 'pr'), og: waitingTable(data, unit, 'og') }), [data, unit])
  const { head, none, rows, steps, old, total } = tables[tab]
  const beside = total > 0 && (
    <p className="db-old">{data.status_today_only && <span className="ik-tag">Now</span>} <b>{fmtCount(old)} of {fmtCount(total)}</b> have waited over 2 months</p>
  )
  return (
    <TabCard heading="Waiting time" area="waiting" tab={tab} onTab={setTab} beside={beside}
      tabs={Object.entries(tables).map(([key, table]) => ({ key, name: table.name, count: fmtCount(table.total) }))}>
      {!rows.length ? <p className="ik-note">{none}</p> : (
        <div className="db-lines" key={tab}>
          <p className="db-line is-head" aria-hidden="true">
            <span>{head}</span><span>{unit === 'villages' ? 'Villages' : 'Sites'}</span>
            <span className="ik-legend">{steps.map((step) => <span key={step.key}><i className={`db-key db-${tab}-${step.key}`} />{step.name}</span>)}</span>
          </p>
          <ul>
            {rows.map((row) => (
              <li key={row.key}>
                <button type="button" className="db-line" aria-label={row.label} onClick={() => onOpen(row.open)} {...tipOf(row.tip)}>
                  <b>{row.name}</b><b>{fmtCount(row.n)}</b>
                  <span className="db-track"><span style={{ width: `${row.width}%` }}>
                    {row.parts.map((part) => <i key={part.key} className={`db-${tab}-${part.key}`} style={{ flexGrow: part.n }}>{part.text}</i>)}
                  </span></span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </TabCard>
  )
}
