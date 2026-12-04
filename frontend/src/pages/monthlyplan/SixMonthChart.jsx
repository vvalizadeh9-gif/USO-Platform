import { useState } from 'react'
import { MonthText, Shamsi } from '../../components/DateText'
import { chartMax, figure, sharePercent } from './figures'

/**
 * Six months of one plan: a light bar for the base (Assignment, or villages in
 * acceptance), Delivered in cobalt in front of it, and a dark tick at the
 * approved PIP. Under each month, what it came to.
 *
 * The details of the month under the pointer, or focused, are read out on the
 * line above the plot, over that month, so they never cover a bar.
 */

/** A month's result against its PIP. Only a closed month can be short of it. */
function resultOf(m) {
  if (m.pip == null) return { text: m.assignment || m.delivered ? 'No PIP' : 'No plan', tone: 'none' }
  const pct = sharePercent(m.delivered, m.pip)
  if (pct == null) return { text: 'PIP 0', tone: 'none' }
  return { text: `${pct}% of ${figure(m.pip)}`, tone: pct < 100 && !m.in_progress ? 'bad' : 'plain' }
}

function Month({ m, stream, max, onShow, onHide }) {
  const at = (value) => `${(Math.min(value, max) / max) * 100}%`
  const result = resultOf(m)
  const empty = !m.assignment && !m.delivered && m.pip == null
  return (
    <li className="cp-col" data-month={m.shamsi_month}>
      <div
        className="cp-col-hit"
        role="group"
        tabIndex={0}
        aria-label={`${m.label}: ${stream.base} ${figure(m.assignment)}, ${stream.delivered} ${figure(m.delivered)}, ${result.text}${m.in_progress ? ', still running' : ''}`}
        onMouseEnter={onShow}
        onMouseLeave={onHide}
        onFocus={onShow}
        onBlur={onHide}
      >
        <div className="cp-plot">
          {m.assignment > 0 && <i className="cp-bar-base" style={{ height: at(m.assignment) }} />}
          {m.delivered > 0 && <i className="cp-bar-done" style={{ height: at(m.delivered) }} />}
          {m.pip != null && <i className="cp-target" style={{ bottom: at(m.pip) }} />}
          {!empty && (
            <b className="cp-value tnum" style={{ bottom: `calc(${at(Math.max(m.assignment, m.delivered, m.pip ?? 0))} + 5px)` }}>
              {figure(m.delivered)}
            </b>
          )}
        </div>
        <Shamsi className="cp-col-name">{m.shamsi_month_name}</Shamsi>
        <span className={`cp-col-note is-${result.tone}`}>{result.text}</span>
      </div>
    </li>
  )
}

function Readout({ m, stream, index, count }) {
  const centre = ((index + 0.5) / count) * 100
  return (
    <div className="cp-tip" role="presentation" style={{ left: `${centre}%`, transform: `translateX(-${centre}%)` }}>
      <b><MonthText year={m.shamsi_year} month={m.shamsi_month} /></b>
      <span>{stream.base} <b className="tnum">{figure(m.assignment)}</b></span>
      <span>{stream.delivered} <b className="tnum">{figure(m.delivered)}</b></span>
      <span>PIP <b className="tnum">{figure(m.pip)}</b></span>
    </div>
  )
}

export default function SixMonthChart({ stream, months = [] }) {
  const [shown, setShown] = useState(null)
  if (!months.length) return null
  const max = chartMax(Math.max(...months.flatMap((m) => [m.assignment, m.delivered, m.pip ?? 0])))
  return (
    <div className="cp-chart">
      <div className="cp-chart-head">
        <h3>Last {months.length} months</h3>
        <span><i className="cp-key is-base" />{stream.base}</span>
        <span><i className="cp-key is-done" />{stream.delivered}</span>
        <span><i className="cp-key is-target" />PIP target</span>
      </div>
      <div className="cp-tip-row">
        {shown != null && months[shown] && <Readout m={months[shown]} stream={stream} index={shown} count={months.length} />}
      </div>
      <div className="cp-chart-body">
        <div className="cp-axis tnum" aria-hidden="true">
          <span>{figure(max)}</span><span>{figure(max / 2)}</span><span>0</span>
        </div>
        <ul className="cp-cols" aria-label={`${stream.name} delivered against the approved PIP, by month`}>
          {months.map((m, i) => (
            <Month key={`${m.shamsi_year}-${m.shamsi_month}`} m={m} stream={stream} max={max} onShow={() => setShown(i)} onHide={() => setShown(null)} />
          ))}
        </ul>
      </div>
    </div>
  )
}
