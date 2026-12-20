import { useEffect, useRef, useState } from 'react'
import { useFetch } from '../../drivetest/dashboard/hooks'
import { ROOTS, fmt, pct, rowColor, scopeParams, siteListParams, streamOf, val } from './model'

const LIMIT = 6

/** The details drawer (the Drive Test drawer, UEP-45). `drill` is
 * {root, stream, filters: [{key, value, label}]}; a row drills further, the
 * breadcrumb steps back, and the footer opens the village list. */
export default function DetailsPanel({ drill, setDrill, scope, unit, onClose, onExport }) {
  const open = drill != null
  const closeRef = useRef(null)
  const [list, setList] = useState(false)
  const [more, setMore] = useState({})
  const filters = drill?.filters ?? []
  const params = open
    ? { ...scopeParams({ ...scope, year: undefined }), root: drill.root, stream: drill.stream, f: filters.map((f) => `${f.key}:${f.value}`) }
    : {}
  const { data, error } = useFetch('/acceptance/dashboard/drill', params, open)
  const sites = useFetch('/acceptance/sites', open ? { ...siteListParams(drill.root, drill.stream, filters, scope), limit: 100 } : {}, open && list)

  useEffect(() => { setMore({}); setList(false) }, [drill])
  useEffect(() => { if (open) closeRef.current?.focus() }, [open])

  const root = open ? ROOTS[drill.root] : ROOTS.remaining
  const stream = streamOf(drill?.stream)
  const last = filters[filters.length - 1]
  const color = last && ['state', 'sub', 'reason'].includes(last.key) ? rowColor(last.key === 'state' ? last.value : last.key === 'reason' ? `reason:${last.value}` : last.value) : root.color
  const crumbs = [`${stream.label} · ${root.label}`, ...filters.map((f) => f.label)]
  const parentWord = filters.length > 1 ? crumbs[crumbs.length - 2].toLowerCase() : root.label.toLowerCase()
  const listParams = open ? siteListParams(drill.root, drill.stream, filters, scope) : {}

  return (
    <>
      <div className={`scrim ${open ? 'on' : ''}`} onClick={onClose} data-testid="scrim" />
      <aside className={`dr ${open ? 'on' : ''}`} role="dialog" aria-modal="true" aria-labelledby="acx-dr-title" aria-hidden={!open}>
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
          <h2 id="acx-dr-title"><i style={{ background: color }} />{crumbs[crumbs.length - 1]}</h2>
          {data && (
            <div className="drk">
              <div><small>Villages</small><b>{fmt(data.count.villages)}</b></div>
              <div><small>Sites</small><b>{fmt(data.count.sites)}</b></div>
              {filters.length > 0 && <div><small>Share of {parentWord}</small><b>{pct(val(data.count, unit), val(data.parent, unit))}</b></div>}
            </div>
          )}
        </div>
        <div className="drb" key={`${filters.length}-${list}`}>
          {error && <p className="err">Could not load the details. Try again.</p>}
          {list ? <SiteList state={sites} narrowed={filters.some((f) => ['state', 'sub', 'reason', 'cat'].includes(f.key))} /> : data?.sections.map((s) => (
            <Section key={s.key} s={s} unit={unit} color={color} showAll={more[s.key]} onMore={() => setMore({ ...more, [s.key]: true })}
              onDrill={(row) => setDrill({ ...drill, filters: [...filters, { key: s.key, value: row.key, label: row.label }] })} />
          ))}
          {!list && data && data.sections.length === 0 && <p className="note pad">Nothing more to break down.</p>}
        </div>
        <div className="drf">
          <button className="btn pri" onClick={() => setList(!list)}>{list ? 'Back to breakdown' : 'Open village list'}</button>
          <button className="btn" onClick={() => onExport(listParams)}>Export</button>
        </div>
      </aside>
    </>
  )
}

function Section({ s, unit, color, showAll, onMore, onDrill }) {
  const rows = s.rows.filter((r) => r.villages > 0)
  const total = rows.reduce((n, r) => n + r[unit], 0)
  const max = Math.max(1, ...rows.map((r) => r[unit]))
  const shown = rows.length > LIMIT && !showAll ? rows.slice(0, LIMIT) : rows
  const tint = (r) => (s.key === 'state' || s.key === 'sub' ? rowColor(r.key) : s.key === 'reason' ? 'var(--pr)' : color)
  return (
    <section className="drs">
      <h3>{s.title}<small>{rows.length} {rows.length === 1 ? 'item' : 'items'}</small></h3>
      {shown.map((r) => (
        <button key={r.key} className="drr" onClick={() => onDrill(r)}>
          <span className="pn"><i style={{ background: tint(r) }} />{r.label}</span>
          <span className="tr2"><u style={{ background: tint(r), width: `${(r[unit] / max) * 100}%` }} /></span>
          <b>{fmt(r[unit])}</b>
          <em>{pct(r[unit], total)}</em>
        </button>
      ))}
      {rows.length > LIMIT && !showAll && <button className="more" onClick={onMore}>Show all {rows.length}</button>}
    </section>
  )
}

function SiteList({ state, narrowed }) {
  if (state.error) return <p className="err">Could not load the village list.</p>
  if (!state.data) return <p className="note pad">Loading…</p>
  const d = state.data
  return (
    <section className="drs">
      <h3>{fmt(d.total)} {d.label}<small>{fmt(d.rows.length)} villages · {fmt(d.site_count)} sites</small></h3>
      {narrowed && <p className="note pad">The list shows the whole figure; status and reason are not list filters.</p>}
      {d.rows.map((r) => (
        <div key={`${r.site_id}-${r.village_code ?? r.village_name}`} className="drr">
          <span className="pn">{r.site_code ?? '—'}<small className="sub-l">{r.province}</small></span>
          <span className="vn" dir="auto">{r.village_name ?? r.village_names?.join(', ')}</span>
          <em>{r.state ?? ''}</em>
        </div>
      ))}
      {d.total > d.rows.length && <p className="note pad">Showing {d.rows.length} village rows. Export for the rest.</p>}
    </section>
  )
}
