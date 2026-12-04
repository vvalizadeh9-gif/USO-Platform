import { count } from './format'
import { DrillLink } from './DrillPanel'
import { assignedAllLink, assignedDoneLink } from './links'

/**
 * A contractor's two breakdowns (UEP-38): where their sites are, and how long
 * they took from assignment to drive test. Every figure opens their own site
 * list. No tooltips: each figure is written on the chart.
 */
export function ProvinceSplit({ rows, provinceId }) {
  if (!rows.length) return <div className="dt-empty">No assigned sites yet</div>
  const widest = Math.max(1, ...rows.map((r) => r.assigned))
  return (
    <>
      <ul className="dt-split-key" aria-label="Chart key">
        <li><i className="is-done" aria-hidden="true" />DT done</li>
        <li><i className="is-pending" aria-hidden="true" />Pending</li>
      </ul>
      <ul className="dt-split-rows">
        {rows.map((r) => {
          const body = (
            <>
              <span className="dt-split-name dt-farsi" dir="auto" title={r.name}>{r.name}</span>
              <span className="dt-split-track" aria-hidden="true">
                <i className="is-done" style={{ width: `${(r.dt_done / widest) * 100}%` }} />
                <i className="is-pending" style={{ width: `${(r.pending / widest) * 100}%` }} />
              </span>
              <span className="dt-split-figures tnum">
                {count(r.dt_done)} done · {count(r.pending)} pending
              </span>
            </>
          )
          const id = r.province_id
          return (
            <li key={id ?? r.name}>
              {id == null ? (
                <span className="dt-split-row">{body}</span>
              ) : (
                <DrillLink
                  to={assignedAllLink({ provinceId: provinceId ?? id })}
                  className="dt-split-row"
                  drillLabel={r.name}
                  aria-label={`${r.name}: ${r.assigned} assigned, ${r.dt_done} done, ${r.pending} pending`}
                >
                  {body}
                </DrillLink>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}

export function DurationBars({ points, noAssignmentDate, noDtDate, provinceId }) {
  const tallest = Math.max(1, ...points.map((p) => p.value))
  const scope = provinceId == null ? {} : { provinceId }
  return (
    <>
      <ol className="dt-duration" aria-label="Days from assignment to drive test">
        {points.map((p) => (
          <li key={p.key}>
            <DrillLink
              to={assignedDoneLink({ ...scope, ageBand: p.key })}
              className="dt-duration-bar"
              drillLabel={p.name}
              aria-label={`${p.name}: ${p.value} sites`}
            >
              <span className="dt-duration-plot" aria-hidden="true">
                <b className="tnum">{count(p.value)}</b>
                <i style={{ height: `${(p.value / tallest) * 100}%` }} />
              </span>
              <span className="dt-duration-label">{p.name}</span>
            </DrillLink>
          </li>
        ))}
      </ol>
      {noAssignmentDate > 0 && (
        <p className="dt-duration-note">No assignment date: {count(noAssignmentDate)}</p>
      )}
      {noDtDate > 0 && <p className="dt-duration-note">No DT date: {count(noDtDate)}</p>}
    </>
  )
}
