// Where the contractor stands in the month now running, for one plan at a
// time (UEP-39). The figures are the server's; only the share and the pace
// text are worked out here.
import { useState } from 'react'
import { MonthText } from '../../components/DateText'
import { figure, paceText, sharePercent } from './figures'
import SixMonthChart from './SixMonthChart'
import { PLAN_CARDS } from './streams'

function Tile({ label, value, sub, highlight }) {
  return (
    <div className={`cp-tile${highlight ? ' is-hl' : ''}`}>
      <dt>{label}</dt>
      <dd className="tnum">{value}</dd>
      <dd className="cp-tile-sub">{sub}</dd>
    </div>
  )
}

function Tiles({ stream, month }) {
  const { pip, delivered, assignment } = month
  const share = sharePercent(delivered, pip)
  return (
    <dl className="cp-tiles">
      <Tile
        label={stream.base}
        value={figure(assignment)}
        sub={stream.key === 'DT' ? `${month.carried_in} carried in · ${month.newly_assigned} new` : 'Villages'}
      />
      <Tile label="Approved PIP" value={figure(pip)} sub={pip == null ? 'None for this month' : `${stream.unit} this month`} />
      <Tile label={stream.delivered} value={figure(delivered)} sub={stream.key === 'DT' ? 'Drive tests done' : 'Villages this month'} highlight />
      <Tile
        label="Achieved"
        value={share == null ? '—' : `${share}%`}
        sub={pip == null ? 'Needs an approved PIP' : `of ${figure(pip)}`}
      />
    </dl>
  )
}

function Progress({ stream, month }) {
  const { delivered, assignment } = month
  const width = Math.min(100, sharePercent(delivered, assignment) ?? 0)
  const pace = paceText(month)
  return (
    <div className="cp-progress">
      <div className="cp-progress-track" aria-hidden="true"><i style={{ width: `${width}%` }} /></div>
      <span>{figure(delivered)} of {figure(assignment)} {stream.done}{pace && ` · ${pace}`}</span>
    </div>
  )
}

/** `contexts`: every stream's /pip/my, keyed by stream code. */
export default function Standing({ contexts }) {
  const [key, setKey] = useState('DT')
  const stream = PLAN_CARDS.find((s) => s.key === key)
  const { current_month: month, history } = contexts[key]
  return (
    <section className="cp-panel cp-standing" aria-label="Where you stand">
      <header className="cp-panel-head">
        <h2>Where you stand · <MonthText year={month.shamsi_year} month={month.shamsi_month} /></h2>
        <div className="cp-seg" role="group" aria-label="Plan">
          {PLAN_CARDS.map((s) => (
            <button key={s.key} type="button" aria-pressed={s.key === key} onClick={() => setKey(s.key)}>{s.short}</button>
          ))}
        </div>
      </header>
      <Tiles stream={stream} month={month} />
      <Progress stream={stream} month={month} />
      <SixMonthChart stream={stream} months={history} />
    </section>
  )
}
