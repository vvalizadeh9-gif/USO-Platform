import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useFetch } from './hooks'
import { ROOTS, STATES, fmt, pct, scopeParams, siteListFor, val } from './model'

const LIMIT = 10
const OLD_AGES = new Set(['m1_2', 'gt_2m'])

/** The details drawer. `drill` is {root, filters: [{key, value, label}]};
 * a row click drills further and the breadcrumb steps back. */
export default function DetailsPanel({ drill, setDrill, scope, unit, onClose, onExport }) {
  const open = drill != null
  const closeRef = useRef(null)
  const params = open
    ? { ...scopeParams(scope), root: drill.root, f: drill.filters.map((f) => `${f.key}:${f.value}`) }
    : {}
  const { data, error } = useFetch('/drive-test/dashboard/drill', params, open)
  const [more, setMore] = useState({})

  useEffect(() => { setMore({}) }, [drill])
  useEffect(() => {
    if (open) closeRef.current?.focus()
  }, [open])

  const root = open ? ROOTS[drill.root] : ROOTS.pending
  const filters = drill?.filters ?? []
  const state = filters.find((f) => f.key === 'state')
  const color = state ? STATES[state.value].color : root.color
  const crumbs = [root.label, ...filters.map((f) => f.label)]
  const listLink = open ? siteListFor(drill.root, filters, scope) : null
  const parentWord = filters.length ? crumbs[crumbs.length - 2].toLowerCase() : 'on air'

  return (
    <>
      <div className={`scrim ${open ? 'on' : ''}`} onClick={onClose} data-testid="scrim" />
      <aside className={`dr ${open ? 'on' : ''}`} role="dialog" aria-modal="true" aria-labelledby="dtx-dr-title" aria-hidden={!open}>
        <div className="drh">
          <div className="drt">
            <nav className="crumbs" aria-label="Path">
              {crumbs.map((c, i) => i < crumbs.length - 1 ? (
                <span key={c + i} style={{ display: 'contents' }}>
                  <button onClick={() => setDrill({ ...drill, filters: filters.slice(0, i) })}>{c}</button>›
                </span>
              ) : <span key={c + i}>{c}</span>)}
            </nav>
            <button className="drx" ref={closeRef} onClick={onClose} aria-label="Close details">×</button>
          </div>
          <h2 id="dtx-dr-title"><i style={{ background: color }} />{crumbs[crumbs.length - 1]}</h2>
          {data && (
            <div className="drk">
              <div><small>Sites</small><b>{fmt(data.count.sites)}</b></div>
              <div><small>Villages</small><b>{fmt(data.count.villages)}</b></div>
              {filters.length > 0 && <div><small>Share of {parentWord}</small><b>{pct(val(data.count, unit), val(data.parent, unit))}</b></div>}
            </div>
          )}
        </div>
        <div className="drb" key={filters.length}>
          {error && <p className="err">Could not load the details. Try again.</p>}
          {data?.status_today_only && <p className="note" style={{ padding: '8px 6px 0' }}>Status split is today's: past status cannot be rebuilt.</p>}
          {data?.sections.map((s) => (
            <Section key={s.key} s={s} unit={unit} color={color} showAll={more[s.key]} onMore={() => setMore({ ...more, [s.key]: true })}
              onDrill={(row) => setDrill({ ...drill, filters: [...filters, { key: s.key, value: row.key, label: row.label }] })} />
          ))}
          {data && data.sections.length === 0 && <p className="note" style={{ padding: '12px 6px' }}>Nothing more to break down.</p>}
        </div>
        <div className="drf">
          {listLink && <Link className="btn pri" to={listLink}>Open site list</Link>}
          {/* The export is the panel's own selection (year, month and every
              filter), so its row count is the Sites figure above. */}
          <button className="btn" onClick={() => onExport(params)} disabled={!open}>Export</button>
        </div>
      </aside>
    </>
  )
}

function Section({ s, unit, color, showAll, onMore, onDrill }) {
  const rows = s.rows.filter((r) => r[unit] > 0 || r.sites > 0)
  const total = rows.reduce((n, r) => n + r[unit], 0)
  const max = Math.max(1, ...rows.map((r) => r[unit]))
  const shown = rows.length > LIMIT && !showAll ? rows.slice(0, LIMIT) : rows
  const rowColor = (r) => s.key === 'state' ? STATES[r.key]?.color ?? color
    : s.key === 'age' && OLD_AGES.has(r.key) ? 'var(--pending)'
      : s.key === 'year_tested' ? 'var(--done)' : color
  return (
    <section className="drs">
      <h3>{s.title}<small>{rows.length} {rows.length === 1 ? 'item' : 'items'}</small></h3>
      {shown.map((r) => {
        const inner = (
          <>
            <span className="pn"><i style={{ background: rowColor(r) }} />{r.label}</span>
            <span className="tr2"><u style={{ background: rowColor(r), width: `${(r[unit] / max) * 100}%` }} /></span>
            <b>{fmt(r[unit])}</b>
            <em>{pct(r[unit], total)}</em>
          </>
        )
        return s.drillable
          ? <button key={r.key} className="drr" onClick={() => onDrill(r)}>{inner}</button>
          : <div key={r.key} className="drr">{inner}</div>
      })}
      {rows.length > LIMIT && !showAll && <button className="more" onClick={onMore}>Show all {rows.length}</button>}
    </section>
  )
}
