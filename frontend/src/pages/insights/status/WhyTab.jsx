// Why not done: three boxes (drive test, ICT, CRA). Drive test counts work
// items, ICT and CRA villages (UEP-56). Reasons sit under their server group,
// biggest first, with how long the box has waited at the foot. A reason (or a
// box's total) opens the side panel: who holds those.
import AgeBands from '../../../components/insights/AgeBands'
import { COLUMNS, reasonGroups } from './model'

const fmt = (n) => n.toLocaleString('en-US')

export default function WhyTab({ columns, onOpen }) {
  return (
    <section className="ins-cols">
      {COLUMNS.map((meta, i) => {
        const column = columns?.[meta.key]
        if (!column) return null
        const groups = reasonGroups(column, meta.unit)
        const total = column.pending[meta.unit]
        const base = column.base[meta.unit]
        const biggest = groups[0]?.rows[0]
        const max = biggest?.count ?? 0
        return (
          <div key={meta.key} className="ins-card ins-rise" style={{ '--i': i + 5 }}>
            <h2 className="ins-h">
              {meta.title}
              <button type="button" className="ins-h-r" data-keeps-panel
                onClick={() => onOpen([{ key: 'col', value: meta.key }])}>
                <b className="num">{fmt(total)}</b> {meta.noun}
              </button>
            </h2>
            <p className="ins-sub">
              {meta.key !== 'dt' && `By ${meta.short.split(' ')[0]} status · `}
              {base ? Math.round((total * 100) / base) : 0}% of {fmt(base)} {column.base.label} {meta.noun}
            </p>
            {biggest ? (
              <p className="ins-top"><span>Biggest</span><b>{biggest.reason}</b><span className="num">{fmt(biggest.count)} · {Math.round((biggest.count * 100) / total)}%</span></p>
            ) : <p className="ins-empty">Nothing is waiting here.</p>}
            <div className="ins-rows" role="group">
              {groups.map((g) => (
                <div key={g.group} className="ins-grp">
                  <div className="ins-grp-h"><span>{g.group}</span><span className="num">{fmt(g.count)}</span></div>
                  {g.rows.map((row) => (
                    <button key={row.reason} type="button" className="ins-rw" data-keeps-panel
                      title={row.note ? `${row.reason} · ${row.note}` : row.reason}
                      onClick={() => onOpen([{ key: 'col', value: meta.key }, { key: 'reason', value: row.reason }])}>
                      <span className="ins-rw-name">{row.reason}</span>
                      <span className="ins-bt"><i className={`is-${row.tone}`} style={{ width: `${max ? (row.count * 100) / max : 0}%` }} /></span>
                      <b className="num">{fmt(row.count)}</b>
                    </button>
                  ))}
                </div>
              ))}
            </div>
            <div className="ins-agebox">
              <AgeBands bands={column.ages} title={`How long these ${meta.noun} have waited`} />
            </div>
          </div>
        )
      })}
    </section>
  )
}
