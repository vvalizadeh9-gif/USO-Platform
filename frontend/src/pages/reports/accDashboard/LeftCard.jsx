import { useState } from 'react'
import { fmtCount } from '../../../components/insights-kit/format'
import { useTip } from '../../../components/insights-kit/tip'
import TabCard from '../../drivetest/dashboard/TabCard'
import { authorityTable, missingTable } from './board'

const NowTag = ({ past }) => past && <><span className="ik-tag">Now</span>{' '}</>

function Bar({ row, tone }) {
  return (
    <span className="db-track"><span style={{ width: `${row.width}%` }}>
      {row.parts.map((part) => <i key={part.key} className={`db-${tone}-${part.key}`} style={{ flexGrow: part.n }}>{part.text}</i>)}
    </span></span>
  )
}

function Steps({ steps, tone }) {
  return <span className="ik-legend">{steps.map((step) => <span key={step.key}><i className={`db-key db-${tone}-${step.key}`} />{step.name}</span>)}</span>
}

/** What ICT and CRA still have to approve: two lines each, on one scale. */
function MissingCard({ data, onOpen }) {
  const tipOf = useTip()
  const { rows, steps, approvals, villages } = missingTable(data)
  const beside = approvals > 0 && (
    <p className="db-old"><NowTag past={data.status_today_only} /><b>{fmtCount(approvals)}</b> approvals for <b>{fmtCount(villages)}</b> villages{approvals > villages && ', some miss both'}</p>
  )
  return (
    <TabCard heading="Approvals missing" area="waiting" tab="missing" tabs={[{ key: 'missing', name: 'Approvals missing' }]} beside={beside}>
      <div className="db-lines ac-missing">
        <p className="db-line is-head" aria-hidden="true"><span>From</span><span>Status</span><span>Villages</span><Steps steps={steps} tone="og" /></p>
        <ul>
          {rows.map((row) => (
            <li key={row.key} className={row.first ? 'is-first' : undefined}>
              <button type="button" className="db-line" aria-label={row.label} onClick={() => onOpen(row.open)} {...tipOf(row.tip)}>
                {row.first ? <b>{row.from}</b> : <span className="ac-left">{row.from}</span>}
                <span className="ac-status"><i className={`db-key db-${row.tone}`} />{row.status}</span>
                <b>{fmtCount(row.n)}</b>
                <Bar row={row} tone={row.tone} />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </TabCard>
  )
}

const TONES = { rejected: 'pr', waiting: 'og' }

/** One authority: why it rejected, or who follows up its open answers, and how
 * long they wait: one bar a line, darker for longer. A line opens its villages. */
function AuthorityCard({ data, stream, onOpen }) {
  const [tab, setTab] = useState('rejected')
  const tipOf = useTip()
  const tables = { rejected: authorityTable(data, stream, 'rejected'), waiting: authorityTable(data, stream, 'waiting') }
  const { head, none, rows, steps, old, total } = tables[tab]
  const tone = TONES[tab]
  const beside = total > 0 && <p className="db-old"><NowTag past={data.status_today_only} /><b>{fmtCount(old)} of {fmtCount(total)}</b> have waited over 3 months</p>
  return (
    <TabCard heading="Waiting time" area="waiting" tab={tab} onTab={setTab} beside={beside}
      tabs={Object.entries(tables).map(([key, table]) => ({ key, name: table.name, count: fmtCount(table.total) }))}>
      {!rows.length ? <p className="ik-note">{none}</p> : (
        <div className="db-lines" key={`${stream}${tab}`}>
          <p className="db-line is-head" aria-hidden="true"><span>{head}</span><span>Villages</span><Steps steps={steps} tone={tone} /></p>
          <ul>
            {rows.map((row) => (
              <li key={row.key}>
                <button type="button" className="db-line" aria-label={row.label} onClick={() => onOpen(row.open)} {...tipOf(row.tip)}>
                  <b>{row.name}</b><b>{fmtCount(row.n)}</b><Bar row={row} tone={tone} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </TabCard>
  )
}

/** What is left, and how long it waits (UEP-123). */
export default function LeftCard({ stream, ...rest }) {
  return stream === 'village' ? <MissingCard {...rest} /> : <AuthorityCard stream={stream} {...rest} />
}
