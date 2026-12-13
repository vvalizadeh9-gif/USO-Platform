// Why not done: three boxes (drive test, ICT, CRA), one row per reason with
// its oldest wait, and how long the box's villages have waited. A reason (or
// a box's total) opens the side panel: who holds those villages.
import AgeBands from '../../../components/insights/AgeBands'
import { fmtDays, isLate } from '../../../components/insights/insightsModel'
import { COLUMNS, reasonRows } from './model'

export default function WhyTab({ columns, onOpen }) {
  return (
    <section className="ins-cols">
      {COLUMNS.map((meta, i) => {
        const column = columns?.[meta.key]
        if (!column) return null
        const rows = reasonRows(column)
        const max = rows.reduce((m, r) => Math.max(m, r.villages), 0)
        return (
          <div key={meta.key} className="ins-card ins-rise" style={{ '--i': i + 5 }}>
            <h2 className="ins-h">
              {meta.title}
              <button type="button" className="ins-h-r" data-keeps-panel
                onClick={() => onOpen([{ key: 'col', value: meta.key }])}>
                <span className="num">{column.pending.villages.toLocaleString('en-US')}</span> villages · click a reason
              </button>
            </h2>
            <div className="ins-rhead" aria-hidden="true">
              <span>Reason</span><span /><span>Oldest</span><span>Villages</span>
            </div>
            {rows.length === 0 ? (
              <p className="ins-empty">Nothing is waiting here.</p>
            ) : (
              <div className="ins-rows" role="group">
                {rows.map((row, n) => (
                  <button key={row.reason} type="button" className="ins-rw" data-keeps-panel style={{ '--n': n }}
                    title={row.note ? `${row.reason} · ${row.note}` : row.reason}
                    onClick={() => onOpen([{ key: 'col', value: meta.key }, { key: 'reason', value: row.reason }])}>
                    <span className="ins-rw-name">{row.reason}</span>
                    <span className="ins-bt"><i className={`is-${row.tone}`} style={{ width: `${max ? (row.villages * 100) / max : 0}%` }} /></span>
                    <span className={`ins-muted num${isLate(row.oldest) ? ' is-late' : ''}`}>{fmtDays(row.oldest)}</span>
                    <b className="num">{row.villages.toLocaleString('en-US')}</b>
                  </button>
                ))}
              </div>
            )}
            <div className="ins-agebox">
              <AgeBands bands={column.ages} />
            </div>
          </div>
        )
      })}
    </section>
  )
}
