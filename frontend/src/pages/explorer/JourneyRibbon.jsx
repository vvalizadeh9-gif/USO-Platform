import { lanes, mainSteps, notOnAir, summary } from './journeyModel'
import '../../styles/journey.css'

function Step({ s, k }) {
  return (
    <li className={`jy-step is-${s.state}`} style={{ '--k': k }}>
      <div className="jy-track">
        {s.gap && <span className="jy-gap">{s.gap}</span>}
        <span className="jy-node" />
      </div>
      <span className="jy-name">{s.name}</span>
      <span className={`jy-sub ${s.persian ? 'jy-fa' : ''}`}>{s.sub}</span>
    </li>
  )
}

function Lane({ lane, k }) {
  return (
    <div className={`jy-lane ${lane.started ? '' : 'is-off'}`} style={{ '--k': k }}>
      <b className="jy-chip">{lane.label}</b>
      <div className="jy-lane-mid">
        <span className="jy-lane-line">{lane.line || (lane.started ? '' : 'Not started')}</span>
        <span className="jy-bar" aria-hidden="true"><i style={{ width: `${lane.share * 100}%` }} /></span>
      </div>
      <div className="jy-lane-end">
        <b>{lane.count}</b>
        <small>{lane.note}</small>
      </div>
    </div>
  )
}

/**
 * The journey (UEP-52): four steps at equal spacing, then ICT and CRA as two
 * lanes; or, for a site not on air, what CPM knows and what follows. `role="img"`
 * carries every step in its name.
 */
export default function JourneyRibbon({ record, today }) {
  if (record.journey.steps[0].state !== 'done') {
    const off = notOnAir(record, today)
    return (
      <div role="img" aria-label={summary(record, today)}>
        <ol className="jy" style={{ '--n': off.steps.length }}>{off.steps.map((s, k) => <Step key={s.key} s={s} k={k} />)}</ol>
        <p className="jy-after"><b>After on air</b>{off.after.map((n) => <span key={n}>{n}</span>)}</p>
      </div>
    )
  }
  const main = mainSteps(record.journey.steps)
  return (
    <div role="img" aria-label={summary(record, today)}>
      <ol className="jy is-fork" style={{ '--n': main.length }}>
        {main.map((s, k) => <Step key={s.key} s={s} k={k} />)}
        <li className="jy-lanes">{lanes(record, today).map((l, k) => <Lane key={l.key} lane={l} k={k + 4} />)}</li>
      </ol>
    </div>
  )
}
