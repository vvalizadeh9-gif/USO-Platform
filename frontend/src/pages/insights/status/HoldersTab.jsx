// Who holds it: what is left, by province, CRA region, contractor,
// coordinator or regional manager. A province opens into its contractors
// (several may be open at once). Every count opens the side panel; cells are
// tinted on the warm ramp by their share of the column's largest.
import { useState } from 'react'
import { SegmentedControl } from '../../../components/ui'
import { useInsights } from '../../../components/insights/useInsights'
import { RpCard } from '../shared/parts'
import { COLUMNS, columnMax, sortRows, tintOf } from './model'
import { useGroupBy } from './useGroupBy'

const NOUN = { province: 'province', region: 'CRA region', contractor: 'contractor', coordinator: 'coordinator', rm: 'regional manager' }

export default function HoldersTab({ scopeParam, onOpen }) {
  const [groupBy, setGroupBy] = useGroupBy()
  const [sort, setSort] = useState({ key: 'dt', dir: -1 })
  const [open, setOpen] = useState(() => new Set())
  const [find, setFind] = useState('')
  const query = { group_by: groupBy, ...(scopeParam ? { scope: scopeParam } : {}) }
  const { data, error, loading, retry } = useInsights('/kpi/status/holders', query)

  if (!data || data.group_by !== groupBy) {
    return <RpCard label="Who holds it" loading={loading} error={error} onRetry={retry} />
  }
  const rows = sortRows(data.rows, sort.key, sort.dir)
    .filter((r) => !find.trim() || r.label.toLowerCase().includes(find.trim().toLowerCase()))
  const topShare = (key) => {
    const total = data.totals[key]
    const top = sortRows(data.rows, key, -1).slice(0, 3)
    return total ? Math.round((top.reduce((n, r) => n + (r[key] || 0), 0) * 100) / total) : 0
  }
  const max = Object.fromEntries(COLUMNS.map((c) => [c.key, columnMax(data.rows, c.key)]))
  const toggle = (key) => setOpen((s) => {
    const next = new Set(s)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    return next
  })
  const sortBy = (key) => setSort((s) => ({ key, dir: s.key === key ? -s.dir : -1 }))
  const isProvince = groupBy === 'province'

  return (
    <div className="ins-card ins-who ins-rise" style={{ '--i': 5 }}>
      <div className="ins-whohead">
        <h2 className="ins-h">What is left, by {NOUN[groupBy]}{isProvince ? ' · open a province to see its contractors' : ''}</h2>
        {data.groupings.length > 1 && (
          <SegmentedControl label="Group by" value={groupBy}
            options={data.groupings.map((g) => ({ key: g.key, label: g.label }))}
            onChange={(key) => { setOpen(new Set()); setGroupBy(key) }} />
        )}
      </div>
      <div className="ins-whotools">
        <input type="search" className="ins-find" value={find} onChange={(e) => setFind(e.target.value)}
          placeholder={`Find a ${NOUN[groupBy]}`} aria-label={`Find a ${NOUN[groupBy]}`} />
        <p className="ins-top" role="status">
          Top 3 {NOUN[groupBy]}s hold {topShare(sort.key)}% of {COLUMNS.find((c) => c.key === sort.key)?.short.toLowerCase()}
        </p>
      </div>
      <div className="ins-tbl">
        <table className="ins-table">
          <thead>
            <tr>
              <th scope="col">{data.groupings.find((g) => g.key === groupBy)?.label ?? 'Holder'}</th>
              {COLUMNS.map((c) => (
                <th key={c.key} scope="col" className="n" aria-sort={sort.key === c.key ? (sort.dir < 0 ? 'descending' : 'ascending') : 'none'}>
                  <button type="button" className={`ins-sorth${sort.key === c.key ? ' is-on' : ''}`} onClick={() => sortBy(c.key)}>
                    {c.short}{sort.key === c.key ? (sort.dir < 0 ? ' ↓' : ' ↑') : ''}<small>{c.noun}</small>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const expanded = isProvince && open.has(row.key)
              const base = { [groupBy]: row.key }
              return [
                <tr key={row.key} className={`ins-gr${expanded ? ' is-open' : ''}`}>
                  <td>
                    {isProvince && (
                      <button type="button" className="ins-car" aria-expanded={expanded}
                        aria-label={`${expanded ? 'Close' : 'Open'} ${row.label}'s contractors`} onClick={() => toggle(row.key)}>›</button>
                    )}
                    <b>{row.label}</b>
                    {row.meta && (row.meta.coordinator || row.meta.rm) && (
                      <span className="ins-muted ins-meta">{[row.meta.coordinator, row.meta.rm].filter(Boolean).join(' · ')}</span>
                    )}
                  </td>
                  <Cells row={row} max={max} totals={data.totals} filters={base} onOpen={onOpen} />
                </tr>,
                expanded && <SubRows key={`${row.key}-sub`} province={row.key} scopeParam={scopeParam} max={max} totals={data.totals} onOpen={onOpen} />,
              ]
            })}
          </tbody>
          <tfoot>
            <tr>
              <td><b>Total</b></td>
              {COLUMNS.map((c) => <td key={c.key} className="n"><b className="num">{data.totals[c.key].toLocaleString('en-US')}</b></td>)}
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="ins-note">Every number opens who holds it. Drive test counts work items, ICT and CRA villages. A village waiting for both ICT and CRA is counted in both columns.</p>
    </div>
  )
}

function Cells({ row, max, totals, filters, onOpen }) {
  const open = (column) => onOpen([{ key: 'col', value: column }, ...Object.entries(filters).map(([key, value]) => ({ key, value }))])
  return (
    <>
      {COLUMNS.map((c) => (
        <td key={c.key} className="n">
          {row[c.key] ? (
            <button type="button" className="ins-hcell num" data-keeps-panel style={{ '--a': `${tintOf(row[c.key], max[c.key])}%` }}
              aria-label={`${row.label}, ${c.title}: ${row[c.key]} villages. Open who holds them`}
              onClick={() => open(c.key)}>
              {row[c.key].toLocaleString('en-US')}
              {totals && totals[c.key] > 0 && <small> {Math.round((row[c.key] * 100) / totals[c.key])}%</small>}
              <i className="ins-hbar" aria-hidden="true" style={{ width: `${tintOf(row[c.key], max[c.key])}%` }} />
            </button>
          ) : <span className="ins-muted num">0</span>}
        </td>
      ))}
    </>
  )
}

function SubRows({ province, scopeParam, max, totals, onOpen }) {
  const { data } = useInsights('/kpi/status/holders', { group_by: 'province', expand: province, ...(scopeParam ? { scope: scopeParam } : {}) })
  if (!data) {
    return <tr className="ins-sub"><td colSpan={4} className="ins-muted"><span className="ins-tree" />Loading contractors…</td></tr>
  }
  return sortRows(data.rows, 'total', -1).map((sub) => (
    <tr key={sub.key} className="ins-sub">
      <td><span className="ins-tree" aria-hidden="true" />{sub.label}</td>
      <Cells row={sub} max={max} totals={totals} filters={{ province, contractor: sub.key }} onOpen={onOpen} />
    </tr>
  ))
}
