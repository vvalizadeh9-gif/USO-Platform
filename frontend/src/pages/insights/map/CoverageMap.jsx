// Insights › Map (UEP-48, redesigned from Roles performance › Map).
//
// One map at a time: ICT approval by province, or CRA approval by CRA region,
// each authority at the level it works at. The rules did not change (fixed
// six bands, hatch for a low sample, a label on every shape); the look did
// (UEP-50): a petrol ramp, a 6-step legend under the map that isolates a band
// on hover and locks it on click, a click that zooms to the shape (‹ › pan,
// "Whole country" and Esc zoom out), and a side panel that ranks every shape
// until one is picked, then shows that shape against national.
//
// Where a village is drawn is decided by its CPM province. The borders are
// OpenStreetMap's (ODbL, via geoBoundaries), committed as `iranMap.json` and
// keyed by the Persian province name, so the join with the API is the same
// string on both sides. Scope is the server's: PM and Viewer see the country;
// anyone else sees only their own shapes coloured.
import { useEffect, useMemo, useRef, useState } from 'react'
import ExportNumber from '../../../components/ExportNumber'
import CountUp from '../../../components/insights/CountUp'
import RateRing from '../../../components/insights/RateRing'
import { reducedMotion } from '../../../components/insights/motion'
import {
  BANDS, PANEL_GAPS, bandCounts, bandOfRate, finding, journey, labelX, mapOf, onePct, rankText,
  ranked, regionDrift, rowsFor, shortName, stepFrom, tipLines, wholePct,
} from './coverageMap'
import iranMap from './iranMap.json'

/** How long the old map takes to fade out when the tab changes. */
export const LEAVE_MS = 110
/** How long a zoom to a shape (or back out) takes. */
const ZOOM_MS = 240
const FULL_VIEW = iranMap.viewBox.split(' ').map(Number)
const MAP_WIDTH = FULL_VIEW[2]

export default function CoverageMap({ data, map }) {
  const [shown, setShown] = useState(map)
  const [leaving, setLeaving] = useState(false)
  const [picked, setPicked] = useState(null)
  const [hoverBand, setHoverBand] = useState(null)
  const [lockedBand, setLockedBand] = useState(null)
  const [hoverId, setHoverId] = useState(null)
  const timer = useRef(null)
  const band = hoverBand ?? lockedBand

  // ICT ↔ CRA: the old map fades out, the new one fades in; the pick clears.
  useEffect(() => {
    if (map === shown) return undefined
    setPicked(null)
    if (reducedMotion()) {
      setShown(map)
      return undefined
    }
    setLeaving(true)
    timer.current = setTimeout(() => {
      setShown(map)
      setLeaving(false)
    }, LEAVE_MS)
    return () => clearTimeout(timer.current)
  }, [map, shown])

  // A pick (or clearing it) drops the hover a list row may have left behind.
  useEffect(() => setHoverId(null), [picked])

  // Esc clears the selection, wherever focus is.
  useEffect(() => {
    if (!picked) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape') setPicked(null)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [picked])

  const rows = useMemo(() => rowsFor(data, shown), [data, shown])
  const meta = mapOf(shown)
  const national = data.national?.[shown] ?? null
  const counts = bandCounts(rows)
  const entry = rows.find((r) => r.id === picked) ?? null
  const pick = (id) => setPicked((now) => (now === id ? null : id))

  return (
    <div className="ins-map">
      <section className="ins-card ins-mcard ins-rise" aria-label={`${meta.authority} approval map`}>
        <h2 className="ins-h" data-testid="map-finding">{finding(shown, national, rows)}</h2>
        <Notes data={data} />
        <figure className={`ins-mfig${leaving ? ' is-leaving' : ''}`} data-testid={`cov-map-${shown}`}>
          <MapLayer key={shown} rows={rows} meta={meta} picked={picked} band={band} hoverId={hoverId}
            onHover={setHoverId} onPick={pick} />
          {picked && (
            <button type="button" className="ins-whole" onClick={() => setPicked(null)}>Whole country</button>
          )}
        </figure>
        <div className="ins-scale" role="group" aria-label="Approval rate bands" onMouseLeave={() => setHoverBand(null)}>
          {BANDS.map((b, i) => (
            <button key={b.label} type="button" className="ins-sb" aria-pressed={lockedBand === i}
              onMouseEnter={() => setHoverBand(i)} onFocus={() => setHoverBand(i)} onBlur={() => setHoverBand(null)}
              onClick={() => setLockedBand((now) => (now === i ? null : i))}
              aria-label={`${b.label}: ${counts[i]} ${counts[i] === 1 ? meta.noun : meta.many}`}>
              <i className={`cov-f${i}`} aria-hidden="true" />
              <span>{b.label}</span>
              <b className="num">{counts[i]}</b>
            </button>
          ))}
        </div>
        <div className="ins-mfoot">
          <span><i className="ins-hx" aria-hidden="true" />Fewer than {data.low_sample_threshold} drive-tested villages: not compared</span>
          <span>{shown === 'ict' ? 'ICT approved over drive-tested villages' : 'CRA approved over ICT-approved villages'}</span>
          <span className="ins-grow" />
          <span>Click a {meta.noun} to zoom · Esc for the whole country</span>
        </div>
      </section>
      <aside className="ins-card ins-mpanel ins-rise" style={{ '--i': 1 }} aria-label="Detail">
        {entry ? (
          <Detail key={`${shown}:${entry.id}`} entry={entry} map={shown} data={data}
            onStep={(dir) => { const next = stepFrom(rows, entry.id, dir); if (next) setPicked(next) }}
            canStep={(dir) => stepFrom(rows, entry.id, dir) != null}
            onClose={() => setPicked(null)} />
        ) : (
          <Overview key={shown} rows={rows} meta={meta} data={data} national={national} onPick={setPicked} onHover={setHoverId} />
        )}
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

function MapLayer({ rows, meta, picked, band, hoverId, onHover, onPick }) {
  const [tip, setTip] = useState(null)
  const svg = useRef(null)
  const view = useZoom(svg, picked)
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
  const classes = ['ins-msvg', picked && 'has-on', !picked && hoverId && 'has-hover', band != null && 'is-dim']
    .filter(Boolean).join(' ')

  return (
    <>
      <svg ref={svg} viewBox={view.join(' ')} className={classes} data-band={band ?? undefined} role="group"
        style={{ '--z': MAP_WIDTH / view[2] }}
        aria-label={`${meta.authority} approval ${meta.label.replace(/^\w+ /, '')}`}>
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
        <g className="ins-labels" pointerEvents="none" aria-hidden="true">
          {drawn.map((d) => <Label key={d.id} d={d} small={small} picked={picked === d.id} hovered={hoverId === d.id} />)}
        </g>
      </svg>
      {tipped && (
        <div className="ins-tip" style={{ transform: `translate(${tip.x}px, ${tip.y}px)` }} aria-hidden="true" data-testid="cov-tip">
          {tipLines(tipped.name, tipped.entry?.figures, meta.authority).map((line, i) => (
            i === 0 ? <b key={line}>{line}</b> : <span key={line}>{line}</span>
          ))}
        </div>
      )}
    </>
  )
}

/** The map's viewBox: the whole country, or the picked shape's box with a
 * margin. A change glides over 240ms; under reduced motion it jumps. */
function useZoom(svg, picked) {
  const [view, setView] = useState(FULL_VIEW)
  const now = useRef(FULL_VIEW)
  useEffect(() => {
    const target = picked ? shapeView(svg.current, picked) : FULL_VIEW
    const from = now.current
    const apply = (v) => {
      now.current = v
      setView(v)
    }
    if (reducedMotion() || typeof requestAnimationFrame !== 'function') {
      apply(target)
      return undefined
    }
    let frame = 0
    const t0 = performance.now()
    const step = (t) => {
      const k = Math.min(1, Math.max(0, (t - t0) / ZOOM_MS))
      const e = 1 - (1 - k) ** 3
      apply(from.map((v, i) => v + (target[i] - v) * e))
      if (k < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [svg, picked])
  return view
}

function shapeView(svgEl, id) {
  const box = svgEl?.querySelector(`[data-shape="${CSS.escape(id)}"]`)?.getBBox?.()
  if (!box || !box.width) return FULL_VIEW
  const pad = Math.max(box.width, box.height) * 0.35
  return [box.x - pad, box.y - pad, box.width + pad * 2, box.height + pad * 2]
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
    <path d={d.shape.path} fillRule="evenodd" className={cls} style={{ '--d': `${(d.i * 29) % 520}ms` }}
      data-shape={d.id} data-state={state} data-band={entry?.band ?? undefined}
      role="button" tabIndex={figures ? 0 : -1} aria-pressed={picked}
      aria-label={tipLines(d.name, figures, meta.authority).join(', ')}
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

function Label({ d, small, picked, hovered }) {
  const { entry } = d
  const name = shortName(d.name)
  const x = labelX(d.shape.label[0], name, small, MAP_WIDTH)
  const y = d.shape.label[1]
  const tone = entry?.band != null ? `l${entry.band}` : 'lx'
  return (
    <text x={x} y={y} textAnchor="middle" data-band={entry?.band ?? undefined}
      className={['ins-ml', small && 'is-sm', tone, picked && 'is-on', hovered && 'is-hover'].filter(Boolean).join(' ')}
      style={{ '--d': `${(d.i * 29) % 520 + 300}ms` }}>
      <tspan x={x} dy="-0.15em">{name}</tspan>
      {entry?.figures && (
        <tspan x={x} dy="1.1em" className="ins-pc">{entry.band == null ? '—' : wholePct(entry.rate)}</tspan>
      )}
    </text>
  )
}

/* ---------- the side panel ---------- */

/** Nothing picked: the country's two rings, then every shape ranked. */
function Overview({ rows, meta, data, national, onPick, onHover }) {
  const order = ranked(rows)
  return (
    <div className="ins-pin">
      <div className="ins-ph">
        <div>
          <b className="ins-pn">{data.scoped ? 'Your scope' : 'Whole country'}</b>
          <span className="ins-sub">{rows.length} {meta.many}, lowest first</span>
        </div>
      </div>
      <div className="ins-rings">
        <RateRing value={data.national?.ict} label="ICT approved" band={bandOfRate(data.national?.ict)} />
        <RateRing value={data.national?.cra} label="CRA approved" band={bandOfRate(data.national?.cra)} />
      </div>
      <div className="ins-rk" role="group" aria-label={`${meta.many} ranked, lowest first`}>
        {order.map((r) => (
          <button key={r.id} type="button" className="ins-rkr" onClick={() => onPick(r.id)}
            onMouseEnter={() => onHover(r.id)} onMouseLeave={() => onHover(null)}>
            <span className="ins-muted num">{r.rank ?? ''}</span>
            <span className="ins-nm" dir="auto">{r.name}</span>
            <span className="ins-bt">
              <i className={r.band == null ? 'cov-fx' : `cov-f${r.band}`} style={{ width: `${r.band == null ? 0 : Math.max(0, Math.min(100, r.rate))}%` }} />
              {national != null && <u style={{ left: `${national}%` }} />}
            </span>
            <b className="num">{r.band == null ? '—' : wholePct(r.rate)}</b>
          </button>
        ))}
      </div>
    </div>
  )
}

/** One shape: rank and stepping, both rings against national, the journey
 * in villages, then ICT and CRA with exports (as before). */
function Detail({ entry, map, data, onStep, canStep, onClose }) {
  const { row } = entry
  const meta = mapOf(map)
  const where = meta.shape === 'province'
    ? row.region && `${row.region} region`
    : `${row.provinces.length} ${row.provinces.length === 1 ? 'province' : 'provinces'}`
  const scope = meta.shape === 'province' ? `province:${row.key}` : `region:${row.name}`
  const steps = journey(row.detail)
  const top = steps[0]?.villages || 1
  return (
    <div className="ins-pin" role="region" aria-label={`${row.name} detail`}>
      <div className="ins-ph">
        <div>
          <b className="ins-pn" dir="auto">{row.name}</b>
          <span className="ins-sub">{[where, rankText(entry)].filter(Boolean).join(' · ')}</span>
        </div>
        <div className="ins-nv">
          <button type="button" className="ins-ib" aria-label="Previous, lower rate" disabled={!canStep(-1)} onClick={() => onStep(-1)}>‹</button>
          <button type="button" className="ins-ib" aria-label="Next, higher rate" disabled={!canStep(1)} onClick={() => onStep(1)}>›</button>
          <button type="button" className="ins-ib" aria-label="Clear selection" onClick={onClose}>×</button>
        </div>
      </div>
      <div className="ins-rings">
        {['ict', 'cra'].map((k) => {
          const rate = row[k]?.low_sample ? null : row[k]?.approval_rate ?? null
          return <RateRing key={k} value={rate} label={`${k.toUpperCase()} approved`} national={data.national?.[k]} band={bandOfRate(rate)} />
        })}
      </div>
      <div className="ins-jr">
        <span className="ins-label">The journey, in villages</span>
        {steps.map((s) => (
          <div key={s.key} className="ins-js">
            <span>{s.label}</span>
            <span className="ins-bt"><i className={`is-${s.tone}`} style={{ width: `${(s.villages * 100) / top}%` }} /></span>
            <b className="num"><CountUp value={s.villages} /></b>
            <span className="ins-muted num">{s.sites.toLocaleString('en-US')} sites</span>
          </div>
        ))}
      </div>
      {['ict', 'cra'].map((k) => (
        <Stage key={k} stretch={k} figures={row.detail[k]} scope={scope} scopeLabel={row.name} />
      ))}
    </div>
  )
}

function Stage({ stretch, figures, scope, scopeLabel }) {
  const authority = stretch.toUpperCase()
  const { approved, pending } = figures
  const base = approved.villages + pending.villages
  const share = (n) => (base ? `${(n * 100) / base}%` : '0%')
  return (
    <section className="ins-stg" aria-label={authority}>
      <div className="ins-stg-h">
        <span className="ins-chipa">{authority}</span>
        <span className="ins-pill is-n">{base ? onePct((approved.villages * 100) / base) : '—'} of drive-tested</span>
        <span className="ins-stg-cols"><span>Sites</span><span>Villages</span></span>
      </div>
      {[['Approved', 'ok', approved, PANEL_GAPS[stretch].approved], ['Pending', 'pe', pending, PANEL_GAPS[stretch].pending]].map(([label, dot, fig, gap]) => (
        <div key={label} className="ins-fr">
          <span><i className={`ins-dot is-${dot}`} aria-hidden="true" />{label}</span>
          <b className="num">{fig.sites.toLocaleString('en-US')}</b>
          <ExportNumber value={fig.villages} gap={gap} scope={scope} scopeLabel={scopeLabel} />
        </div>
      ))}
      <div className="ins-split" aria-hidden="true">
        <i style={{ width: share(approved.villages) }} />
        <u style={{ width: share(pending.villages) }} />
      </div>
    </section>
  )
}
