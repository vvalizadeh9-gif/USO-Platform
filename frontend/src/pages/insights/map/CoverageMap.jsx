// Insights › Map (UEP-48, redesigned from Roles performance › Map).
//
// One map at a time: ICT approval by province, or CRA approval by CRA region,
// each authority at the level it works at. The rules did not change (fixed
// six bands, hatch for a low sample); the look did (UEP-51): flat petrol
// shapes, no zoom and no entrance motion, a click that lifts the shape while
// the rest fade to 40% (360ms), labels at one fixed size that show only
// where they fit inside the shape, and a side panel that ranks every shape
// until one is picked, then shows that shape against national.
//
// Where a village is drawn is decided by its CPM province. The borders are
// OpenStreetMap's (ODbL, via geoBoundaries), committed as `iranMap.json` and
// keyed by the Persian province name, so the join with the API is the same
// string on both sides. Scope is the server's: PM and Viewer see the country;
// anyone else sees only their own shapes coloured.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import ExportNumber from '../../../components/ExportNumber'
import api from '../../../api/client'
import { describeBlobError, filenameFrom, saveBlob } from '../../../lib/download'
import {
  BANDS, MAPS, PANEL_GAPS, bandCounts, finding, fmtMeasure, four, journey, labelX, mapOf, measureOf, rankText,
  regionDrift, rowsFor, shortName, stepFrom, tipLines, vsNational, wholePct,
} from './coverageMap'
import iranMap from './iranMap.json'

/** Water the map names (map units): the Caspian (Khazar) Sea and the Persian Gulf. */
const SEAS = [
  { en: 'Caspian Sea', fa: 'دریای خزر', x: 440, y: 100 },
  { en: 'Persian Gulf', fa: 'خلیج فارس', x: 215, y: 705 },
]

const MAP_WIDTH = iranMap.viewBox.split(' ').map(Number)[2]
/** Label sizes in screen pixels: the type scale's 12 and 14. */
const NAME_PX = 12
const FIGURE_PX = 13

/** The measure key split into its two switches: Done | Pending and % | Qty. */
const splitMeasure = (key) => [key.startsWith('done') ? 'done' : 'pending', key.endsWith('pct') ? 'pct' : 'qty']

export default function CoverageMap({ data, map, measure = 'done_pct', initial = null, onMap = () => {}, onMeasure = () => {} }) {
  const [picked, setPicked] = useState(initial)
  const [lockedBand, setLockedBand] = useState(null)
  const [hoverId, setHoverId] = useState(null)
  const [tab, setTab] = useState('fig')
  const [sort, setSort] = useState({ key: 'pct', dir: 1 })

  // A new layer clears the pick and the sort (not on arrival: UEP-55 opens the map with a province picked).
  const arrivedOn = useRef(map)
  useEffect(() => {
    if (arrivedOn.current === map) return
    arrivedOn.current = map
    setPicked(null)
    setSort({ key: 'pct', dir: 1 })
  }, [map])
  useEffect(() => setHoverId(null), [picked, tab])
  useEffect(() => {
    if (!picked) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape') setPicked(null)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [picked])

  const rows = useMemo(() => rowsFor(data, map, measure), [data, map, measure])
  const m = measureOf(measure)
  const meta = mapOf(map)
  const national = data.national?.[map] ?? null
  const entry = rows.find((r) => r.id === picked) ?? null
  const pick = (id) => setPicked((now) => (now === id ? null : id))
  const open = (id) => { setTab('fig'); setPicked(id) }

  return (
    <div className="mp">
      <Controls map={map} measure={measure} m={m} meta={meta} rows={rows} band={lockedBand}
        onMap={onMap} onMeasure={onMeasure} onBand={(i) => setLockedBand((now) => (now === i ? null : i))} />
      <section className="ins-card ins-mcard mp-map ins-rise" data-ramp={m.ramp} aria-label={`${meta.authority} ${meta.verb} map`}>
        <h2 className="mp-sr" data-testid="map-finding">{measure === 'done_pct' ? finding(map, national, rows) : `${meta.authority} ${m.label.toLowerCase()} by ${meta.noun}`}</h2>
        <Notes data={data} />
        <figure className="ins-mfig" data-testid={`cov-map-${map}`}>
          <MapLayer key={map} rows={rows} meta={meta} measure={measure} picked={picked} band={lockedBand} hoverId={hoverId}
            onHover={setHoverId} onPick={pick} />
        </figure>
        <p className="mp-sr">Fewer than {data.low_sample_threshold} {meta.unit === 'sites' ? 'sites' : 'drive-tested villages'}: not compared (hatched).</p>
      </section>
      <aside className="ins-card mp-panel ins-rise" style={{ '--i': 1 }} aria-label="Detail">
        <PanelHead entry={entry} map={map} meta={meta} count={rows.length} data={data}
          onStep={(dir) => { const next = stepFrom(rows, entry.id, dir); if (next) setPicked(next) }}
          canStep={(dir) => stepFrom(rows, entry.id, dir) != null} onClose={() => setPicked(null)} />
        <div className="mp-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'fig'} onClick={() => setTab('fig')}>Figures</button>
          <button type="button" role="tab" aria-selected={tab === 'all'} onClick={() => setTab('all')}>
            All {rows.length} {meta.many}
          </button>
        </div>
        <div className="mp-body" role="tabpanel">
          {tab === 'all'
            ? <AllTable rows={rows} meta={meta} map={map} data={data} sort={sort} onSort={setSort} onOpen={open} onHover={setHoverId} />
            : <Figures entry={entry} map={map} data={data} />}
        </div>
      </aside>
    </div>
  )
}

/** The scope and region-drift notes, when there is something to say. */
function Notes({ data }) {
  const drift = regionDrift(data.provinces ?? [], iranMap)
  if (!data.scoped && !drift.length) return null
  return (
    <div className="ins-mnotes">
      {data.scoped && (
        <p className="ins-note">Your scope only: {data.lens_label} <b dir="auto">{data.key}</b>. Grey shapes are outside it.</p>
      )}
      {drift.length > 0 && (
        <p className="ins-note" data-testid="cov-drift">
          The province mapping has moved {drift.map((d) => `${d.name} to ${d.now}`).join(', ')}. The figures follow the
          mapping; the region borders still show the original grouping until the map asset is rebuilt.
        </p>
      )}
    </div>
  )
}

/* ---------- the map ---------- */

function MapLayer({ rows, meta, measure, picked, band, hoverId, onHover, onPick }) {
  const [tip, setTip] = useState(null)
  const svg = useRef(null)
  const { scale, fit } = useLabelFit(svg, rows, meta.shape)
  const shapes = meta.shape === 'province' ? iranMap.provinces : iranMap.regions
  const byId = new Map(rows.map((r) => [r.id, r]))
  const drawn = Object.entries(shapes).map(([id, shape], i) => ({
    id, shape, i, entry: byId.get(id) ?? null,
    name: byId.get(id)?.name ?? shape.en ?? id,
  }))
  // The picked or hovered shape is drawn last, so its outline sits on top.
  const top = picked ?? hoverId
  const order = [...drawn.filter((d) => d.id !== top), ...drawn.filter((d) => d.id === top)]
  const small = meta.shape === 'province'

  const showTip = (d, event) => {
    const box = event.currentTarget.ownerSVGElement?.parentElement?.getBoundingClientRect()
    if (!box) return
    onHover(d.id)
    setTip({ id: d.id, x: Math.min(event.clientX - box.left + 16, box.width - 230), y: Math.min(event.clientY - box.top + 16, box.height - 70) })
  }
  const hideTip = () => {
    onHover(null)
    setTip(null)
  }
  const tipped = tip && drawn.find((d) => d.id === tip.id)
  const classes = ['ins-msvg', picked && 'has-on', band != null && 'is-dim'].filter(Boolean).join(' ')

  return (
    <>
      <svg ref={svg} viewBox={iranMap.viewBox} className={classes} data-band={band ?? undefined} role="group"
        style={{ '--name': `${NAME_PX / scale}px`, '--figure': `${FIGURE_PX / scale}px` }}
        aria-label={`${meta.authority} ${meta.verb} by ${meta.shape}`}>
        <defs>
          <pattern id="ins-hatch" patternUnits="userSpaceOnUse" width="8" height="8" patternTransform="rotate(45)">
            <rect width="8" height="8" className="ins-hatch-bg" />
            <line x1="0" y1="0" x2="0" y2="8" className="ins-hatch-line" />
          </pattern>
        </defs>
        <g className="ins-shapes">
          {order.map((d) => <Shape key={d.id} d={d} meta={meta} picked={picked === d.id} hovered={hoverId === d.id}
            onPick={() => onPick(d.id)} onHover={(e) => showTip(d, e)} onLeave={hideTip} />)}
        </g>
        <g className="ins-sea" pointerEvents="none" aria-hidden="true">
          {SEAS.map((sea) => (
            <text key={sea.en} x={sea.x} y={sea.y} textAnchor="middle">
              <tspan x={sea.x}>{sea.en}</tspan>
              <tspan x={sea.x} dy="1.25em" dir="rtl">{sea.fa}</tspan>
            </text>
          ))}
        </g>
        <g className="ins-labels" pointerEvents="none" aria-hidden="true">
          {drawn.map((d) => <Label key={d.id} d={d} measure={measure} small={small} fit={fit[d.id] ?? 2} picked={picked === d.id} />)}
        </g>
      </svg>
      {tipped && (
        <div className="ins-tip" style={{ transform: `translate(${tip.x}px, ${tip.y}px)` }} aria-hidden="true" data-testid="cov-tip">
          {tipLines(meta.shape === 'province' && tipped.entry?.row?.key ? `${tipped.name} · ${tipped.entry.row.key}` : tipped.name, tipped.entry?.figures, meta.authority, meta.unit, meta.verb).map((line, i) => (
            i === 0 ? <b key={line}>{line}</b> : <span key={line}>{line}</span>
          ))}
        </div>
      )}
    </>
  )
}

/** Where a label fits. A label is drawn at one screen size whatever the
 * window, so this measures it against its shape: 2 = name and figure inside,
 * 1 = the figure alone, 0 = neither. `scale` is screen pixels per map unit. */
function useLabelFit(svg, rows, shape) {
  const [scale, setScale] = useState(1)
  const [fit, setFit] = useState({})
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const el = svg.current
    if (!el || typeof ResizeObserver !== 'function') return undefined
    const watch = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    watch.observe(el)
    return () => watch.disconnect()
  }, [svg])
  useLayoutEffect(() => {
    const ctm = svg.current?.getScreenCTM?.()
    if (ctm?.a) setScale(ctm.a)
  }, [svg, width, shape])
  useLayoutEffect(() => {
    const el = svg.current
    if (!el || !el.querySelector('path')?.isPointInFill) return
    const next = {}
    el.querySelectorAll('[data-label]').forEach((text) => {
      const path = el.querySelector(`[data-shape="${CSS.escape(text.dataset.label)}"]`)
      const inside = (node) => {
        const b = node.getBBox()
        return [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]]
          .every(([x, y]) => path.isPointInFill(new DOMPoint(x, y)))
      }
      const [name, figure] = text.querySelectorAll('tspan')
      next[text.dataset.label] = figure && inside(text) ? 2 : figure && inside(figure) ? 1 : name && !figure && inside(name) ? 2 : 0
    })
    setFit(next)
  }, [svg, scale, rows, shape])
  return { scale, fit }
}

function Shape({ d, meta, picked, hovered, onPick, onHover, onLeave }) {
  const { entry } = d
  const figures = entry?.figures
  // Three states: a band's colour; hatched (in scope, not compared); grey
  // (outside this account's scope: nothing was sent for it).
  const state = entry?.band != null ? 'coloured' : figures ? 'hatched' : 'outside'
  const cls = ['ins-shape', state === 'coloured' && `cov-f${entry.band}`, state === 'hatched' && 'is-hx',
    state === 'outside' && 'is-out', picked && 'is-on', hovered && 'is-hover'].filter(Boolean).join(' ')
  return (
    <path d={d.shape.path} fillRule="evenodd" className={cls} data-shape={d.id} data-state={state} data-band={entry?.band ?? undefined}
      role="button" tabIndex={figures ? 0 : -1} aria-pressed={picked}
      aria-label={tipLines(d.name, figures, meta.authority, meta.unit, meta.verb).join(', ')}
      onClick={figures ? onPick : undefined}
      onMouseEnter={onHover} onMouseMove={onHover} onMouseLeave={onLeave}
      onKeyDown={(event) => {
        if (figures && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault()
          onPick()
        }
      }} />
  )
}

function Label({ d, measure, small, fit, picked }) {
  const { entry } = d
  const name = shortName(d.name)
  const x = labelX(d.shape.label[0], name, small, MAP_WIDTH)
  const y = d.shape.label[1]
  const tone = entry?.band != null ? `l${entry.band}` : 'lx'
  return (
    <text x={x} y={y} textAnchor="middle" data-band={entry?.band ?? undefined} data-label={d.id}
      className={['ins-ml', tone, picked && 'is-on'].filter(Boolean).join(' ')}>
      <tspan x={x} dy="-0.15em" className={fit < 2 ? 'is-off' : undefined}>{name}</tspan>
      {entry?.figures && (
        <tspan x={x} dy="1.2em" className={fit < 1 ? 'ins-pc is-tight' : 'ins-pc'}>
          {entry.band == null ? '—' : fmtMeasure(entry.value, measure)}
        </tspan>
      )}
    </text>
  )
}

/* ---------- the left column: every control ---------- */

function Controls({ map, measure, m, meta, rows, band, onMap, onMeasure, onBand }) {
  const [which, as] = splitMeasure(measure)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const counts = bandCounts(rows)
  const labels = bandLabels(m, rows)
  const excel = async () => {
    setBusy(true)
    setError(null)
    try {
      const res = await api.get('/gaps/map/export.xlsx', { responseType: 'blob' })
      saveBlob(res.data, filenameFrom(res.headers, 'UEP-Map-figures.xlsx'))
    } catch (err) {
      setError(await describeBlobError(err, 'Could not export the map.'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <aside className="ins-card mp-ctl ins-rise" aria-label="Map controls">
      <div className="mp-g" role="group" aria-label="Layer">
        <span className="mp-l">Layer</span>
        {MAPS.map((x) => (
          <button key={x.key} type="button" className="mp-layer" aria-pressed={map === x.key} onClick={() => onMap(x.key)}>
            {x.label}<small>{x.unit}</small>
          </button>
        ))}
      </div>
      <div className="mp-g" role="group" aria-label="Show">
        <span className="mp-l">Show</span>
        <div className="mp-seg">
          {[['done', 'Done'], ['pending', 'Pending']].map(([k, label]) => (
            <button key={k} type="button" aria-pressed={which === k} onClick={() => onMeasure(`${k}_${as}`)}>{label}</button>
          ))}
        </div>
      </div>
      <div className="mp-g" role="group" aria-label="As">
        <span className="mp-l">As</span>
        <div className="mp-seg">
          {[['pct', '%'], ['qty', 'Qty']].map(([k, label]) => (
            <button key={k} type="button" aria-pressed={as === k} onClick={() => onMeasure(`${which}_${k}`)}>{label}</button>
          ))}
        </div>
      </div>
      <div className="mp-g" role="group" aria-label="Approval rate bands">
        <span className="mp-l">Colour scale <small>click to spotlight</small></span>
        {labels.map((b, i) => (
          <button key={b.label} type="button" className="mp-band" aria-pressed={band === i}
            aria-label={`${b.label}: ${counts[i]} ${counts[i] === 1 ? meta.noun : meta.many}`} onClick={() => onBand(i)}>
            <i className={`cov-f${i}`} aria-hidden="true" /><span>{b.label}</span><b className="num">{counts[i]}</b>
          </button>
        ))}
      </div>
      <div className="mp-g mp-exp" role="group" aria-label="Export this screen">
        <span className="mp-l">Export this screen</span>
        <button type="button" className="mp-pri" onClick={() => window.print()}>PDF</button>
        <button type="button" disabled={busy} aria-busy={busy || undefined} onClick={excel}>Excel</button>
        {error && <span className="mp-err" role="alert">{error}</span>}
      </div>
    </aside>
  )
}

/* ---------- the right panel ---------- */

/** "▲ 3" / "▼ 7": points against national, with the arrow as well as the colour. */
function Delta({ value, national }) {
  const d = vsNational(value, national)
  if (d == null) return null
  return <span className={`mp-dl ${d >= 0 ? 'is-ok' : 'is-bad'}`} title="Points against national">{d > 0 ? '▲' : d < 0 ? '▼' : '='} {Math.abs(d)}</span>
}

function PanelHead({ entry, map, meta, count, data, onStep, canStep, onClose }) {
  if (!entry) {
    return (
      <div className="mp-ph">
        <b className="mp-pn">{data.scoped ? 'Your scope' : 'Whole country'}</b>
        <span className="ins-sub">{count} {meta.many} · as of today</span>
      </div>
    )
  }
  const { row } = entry
  const where = meta.shape === 'province' ? row.region && `${row.region} region` : `${row.provinces.length} ${row.provinces.length === 1 ? 'province' : 'provinces'}`
  const f = entry.all
  const gap = vsNational(f?.donePct, data.national?.[map])
  return (
    <div className="mp-ph" role="region" aria-label={`${row.name} detail`}>
      <div className="mp-phr">
        <b className="mp-pn" dir="auto">{row.name}</b>
        <div className="ins-nv">
          <button type="button" className="ins-ib" aria-label="Previous, lower rate" disabled={!canStep(-1)} onClick={() => onStep(-1)}>‹</button>
          <button type="button" className="ins-ib" aria-label="Next, higher rate" disabled={!canStep(1)} onClick={() => onStep(1)}>›</button>
          <button type="button" className="ins-ib" aria-label="Clear selection" onClick={onClose}>×</button>
        </div>
      </div>
      <span className="ins-sub">{[where, rankText(entry)].filter(Boolean).join(' · ')}</span>
      {f && (
        <div className="mp-kpi">
          <b className="num">{wholePct(f.donePct)}</b>
          <span>{meta.verb} · <span className="num">{f.done.toLocaleString('en-US')} of {(f.done + f.pending).toLocaleString('en-US')} {meta.unit}</span></span>
          {gap != null && <span className={`mp-pill ${gap >= 0 ? 'is-ok' : 'is-bad'}`}>{gap >= 0 ? '▲' : '▼'} {Math.abs(gap)} vs national</span>}
        </div>
      )}
    </div>
  )
}

/** One small stroke icon per journey step: a shape for each, the label always beside it. */
const ICONS = {
  assigned: 'M9 4h6l1 2h3v14H5V6h3l1-2zM8 11h8M8 15h5',
  on_air: 'M12 12v8M12 12a2 2 0 1 0 0-.01M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.9 4.9a10 10 0 0 0 0 14.2M19.1 4.9a10 10 0 0 1 0 14.2',
  dt: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 12.5l3 3 5-6',
  ict: 'M12 3l8 3v6c0 4.5-3.2 7.8-8 9-4.8-1.2-8-4.5-8-9V6l8-3zM8.5 12l2.5 2.5 4.5-5',
  cra: 'M3 9l9-5 9 5M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18',
  both: 'M2.5 12.5l4 4 7-8M10.5 16.5l1 1 9-10',
}

function StepIcon({ id }) {
  return (
    <svg className="mp-ic" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[id]} /></svg>
  )
}

function Figures({ entry, map, data }) {
  const detail = entry ? entry.row.detail : data.total?.detail
  const natDetail = data.total?.detail
  const picked = Boolean(entry)
  const steps = journey(detail)
  const top = steps[0]?.villages || 1
  const nat = journey(natDetail)
  const natTop = nat[0]?.villages || 1
  const topSites = steps[0]?.sites || 1
  const natTopSites = nat[0]?.sites || 1
  const natStep = (key) => nat.find((n) => n.key === key) ?? null
  const scope = entry ? (mapOf(map).shape === 'province' ? `province:${entry.row.key}` : `region:${entry.row.name}`) : undefined
  if (!detail) return null
  return (
    <>
      <section className="mp-sec" aria-label="Journey">
        <div className="mp-qh" aria-hidden="true"><span>Villages</span><span>Sites</span></div>
        {steps.map((s, i) => {
          const ref = natStep(s.key)
          const cells = [
            { id: 'v', n: s.villages, p: (s.villages * 100) / top, np: ref ? (ref.villages * 100) / natTop : null },
            { id: 's', n: s.sites, p: (s.sites * 100) / topSites, np: ref ? (ref.sites * 100) / natTopSites : null },
          ]
          return (
            <div key={s.key} className={`mp-st${s.key === STEP_OF[map] ? ' on' : ''}`}>
              <StepIcon id={s.key} />
              <div className="mp-sb">
                <div className="mp-sl">
                  <span className="mp-sn">{s.label}</span>
                  {cells.map((c) => (
                    <span key={c.id} className="mp-q"><b className="num">{c.n.toLocaleString('en-US')}</b>
                      <span className="num">{i ? wholePct(c.p) : ''}{picked && i ? <> <Delta value={c.p} national={c.np} /></> : null}</span></span>
                  ))}
                </div>
                {cells.map((c) => (
                  <span key={c.id} className="mp-bar"><i className={`is-${s.tone}`} style={{ width: `${Math.max(c.p, 1)}%` }} /></span>
                ))}
              </div>
            </div>
          )
        })}
      </section>
      <section className="mp-sec" aria-label="ICT and CRA">
        {['ict', 'cra'].map((k) => {
          const { approved, pending } = detail[k]
          const base = approved.villages + pending.villages
          const p = base ? (approved.villages * 100) / base : 0
          const natBase = natDetail[k].approved.villages + natDetail[k].pending.villages
          return (
            <div key={k} className="mp-aq" aria-label={k.toUpperCase()}>
              <span className="mp-al"><StepIcon id={k} /><b>{k.toUpperCase()}</b><span className="num">{base ? wholePct(p) : '—'}</span>
                {picked && base > 0 && <Delta value={p} national={natBase ? (natDetail[k].approved.villages * 100) / natBase : null} />}</span>
              <div className="mp-split">
                <i style={{ width: `${p}%` }}><ExportNumber value={approved.villages} gap={PANEL_GAPS[k].approved} scope={scope} scopeLabel={entry?.row.name} /></i>
                <u><ExportNumber value={pending.villages} gap={PANEL_GAPS[k].pending} scope={scope} scopeLabel={entry?.row.name} /></u>
              </div>
              <span className="mp-as num"><span>done · {approved.sites.toLocaleString('en-US')} sites</span><span>pending · {pending.sites.toLocaleString('en-US')} sites</span></span>
            </div>
          )
        })}
      </section>
    </>
  )
}

/** The journey row the current layer is about. */
const STEP_OF = { onair: 'on_air', dt: 'dt', ict: 'ict', cra: 'cra', both: 'both' }

/** Every shape for the chosen layer: done, pending and %, sortable. */
function AllTable({ rows, meta, map, data, sort, onSort, onOpen, onHover }) {
  const cols = [
    { key: 'name', label: meta.shape === 'region' ? 'CRA region' : 'Province' },
    { key: 'done', label: meta.verb.charAt(0).toUpperCase() + meta.verb.slice(1) },
    { key: 'pending', label: meta.pending ?? 'Pending' },
    { key: 'pct', label: '%' },
  ]
  const value = (r, k) => (k === 'name' ? r.name : k === 'done' ? r.all.done : k === 'pending' ? r.all.pending : r.all.donePct)
  const list = rows.filter((r) => r.all).sort((a, b) => {
    const x = value(a, sort.key), y = value(b, sort.key)
    return (typeof x === 'string' ? x.localeCompare(y) : x - y) * sort.dir
  })
  const nat = four(data.total?.[map])
  const click = (k) => onSort((s) => (s.key === k ? { key: k, dir: -s.dir } : { key: k, dir: 1 }))
  return (
    <div className="mp-tw">
      <table className="mp-at">
        <thead>
          <tr>
            {cols.map((c) => (
              <th key={c.key} aria-sort={sort.key === c.key ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none'}>
                <button type="button" onClick={() => click(c.key)}>{c.label}{sort.key === c.key ? (sort.dir > 0 ? ' ▲' : ' ▼') : ''}</button>
              </th>
            ))}
          </tr>
          {nat && (
            <tr className="nat"><td>National</td><td className="num">{nat.done.toLocaleString('en-US')}</td><td className="num">{nat.pending.toLocaleString('en-US')}</td>
              <td className="pc"><b className="num">{wholePct(nat.donePct)}</b></td></tr>
          )}
        </thead>
        <tbody>
          {list.map((r, i) => (
            <tr key={r.id} onClick={() => onOpen(r.id)} onMouseEnter={() => onHover(r.id)} onMouseLeave={() => onHover(null)}>
              <td><button type="button" className="mp-rowb" onClick={(e) => { e.stopPropagation(); onOpen(r.id) }}><span className="rk num">{i + 1}</span>{r.name}</button></td>
              <td className="num"><b>{r.all.done.toLocaleString('en-US')}</b></td>
              <td className="num">{r.all.pending.toLocaleString('en-US')}</td>
              <td className="pc">
                <span className="bar"><i className={r.band == null ? 'cov-fx' : `cov-f${r.band}`} style={{ width: `${r.all.donePct}%` }} />
                  {nat && <u style={{ left: `${nat.donePct}%` }} />}</span>
                <b className="num">{wholePct(r.all.donePct)}</b>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mp-ft">Tick = national · click a header to sort, a row to open it</p>
    </div>
  )
}

/** The legend's bands: the fixed rate bands, or sixths of the largest count. */
function bandLabels(m, rows) {
  if (m.pct) return BANDS
  const max = Math.max(0, ...rows.map((r) => r.value ?? 0))
  return BANDS.map((_, i) => ({ label: `${Math.round((max * i) / 6).toLocaleString('en-US')}${i === 5 ? '+' : ''}` }))
}
