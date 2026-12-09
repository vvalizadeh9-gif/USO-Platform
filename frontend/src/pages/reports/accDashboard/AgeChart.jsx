import { useState } from 'react'
import { useSize, useTween } from '../../drivetest/dashboard/hooks'
import { fmt, nice, val } from './model'

const LAYERS = [
  { key: 'wt', label: 'Waiting', color: 'var(--og)' },
  { key: 'rj', label: 'Rejected', color: 'var(--pr)' },
]
/** Bands of two months and older read in the warning ink. */
const OLD = new Set(['m2_3', 'm3_6', 'gt_6m'])

/** How long it has waited: stacked bars by age band. A selected row in the
 * remaining list narrows it to that row. */
export default function AgeChart({ ages, unit, selected, onClear }) {
  const [ref, { w, h }] = useSize()
  const [tip, setTip] = useState(null)
  const bands = ages.filter((a) => a.key !== 'no_date')
  const undated = ages.find((a) => a.key === 'no_date')
  const target = bands.flatMap((b) => LAYERS.map((l) => layerValue(b, l.key, selected, unit)))
  const v = useTween(target, 700)
  const noDate = undated ? LAYERS.reduce((s, l) => s + layerValue(undated, l.key, selected, unit), 0) : 0
  return (
    <section className="card">
      <div className="ch">
        <h2>How long it has waited</h2><span className="sp" />
        {selected && <button className="chip" onClick={onClear} aria-label="Show all remaining again">{selected.label}<span aria-hidden="true">×</span></button>}
      </div>
      <div className="cv" ref={ref} onMouseLeave={() => setTip(null)} data-testid="age-chart" data-total={Math.round(target.reduce((a, b) => a + b, 0))}>
        {w > 0 && h > 0 && <Bars bands={bands} v={v} w={w} h={h} onTip={setTip} />}
      </div>
      <div className="lg">
        {LAYERS.map((l) => <span key={l.key}><i style={{ background: l.color }} />{l.label}</span>)}
        {noDate > 0 && <span className="note">{fmt(noDate)} {unit} have no start date</span>}
      </div>
      {tip && (
        <div className="tip" style={{ left: tip.x + 16, top: tip.y - 80 }} role="tooltip">
          <b>Waiting {bands[tip.i].label}</b>
          {LAYERS.map((l, j) => <div className="r" key={l.key}><span><i style={{ background: l.color }} />{l.label}</span><b>{fmt(v[tip.i * 2 + j])}</b></div>)}
        </div>
      )}
    </section>
  )
}

function layerValue(band, layer, selected, unit) {
  if (!selected) return val(band.counts[layer], unit)
  if (selected.group !== layer) return 0
  return val(band.counts[selected.key], unit)
}

function Bars({ bands, v, w, h, onTip }) {
  const n = bands.length
  const P = { l: 44, r: 8, t: 18, b: 24 }
  const iw = w - P.l - P.r
  const ih = h - P.t - P.b
  const bw = iw / n
  const tots = bands.map((_, i) => v[i * 2] + v[i * 2 + 1])
  const raw = nice(Math.max(1, ...tots) * 1.15)
  const max = raw < 40 ? Math.ceil(raw / 4) * 4 : raw
  const y = (x) => P.t + ih - (x / max) * ih
  const cw = Math.min(40, bw * 0.5)
  const b0 = P.t + ih
  return (
    <svg width={w} height={h} role="img" aria-label="Remaining by how long it has waited">
      <defs>
        {bands.map((b, i) => (
          <clipPath key={b.key} id={`acxAge${i}`}><rect x={P.l + i * bw + bw / 2 - cw / 2} y={y(tots[i])} width={cw} height={Math.max(0, b0 - y(tots[i]))} rx="6" /></clipPath>
        ))}
      </defs>
      {[0, 1, 2, 3, 4].map((k) => {
        const yy = P.t + ih - (ih * k) / 4
        return <g key={k}><line x1={P.l} x2={P.l + iw} y1={yy} y2={yy} className="gl" /><text x={P.l - 8} y={yy + 4} className="ax" textAnchor="end">{fmt((max * k) / 4)}</text></g>
      })}
      {bands.map((b, i) => {
        const x = P.l + i * bw + bw / 2
        const old = OLD.has(b.key)
        let top = b0
        return (
          <g key={b.key}>
            <g clipPath={`url(#acxAge${i})`}>
              {LAYERS.map((l, j) => {
                const hh = (v[i * 2 + j] / max) * ih
                if (hh <= 0.3) return null
                top -= hh
                return <rect key={l.key} x={x - cw / 2} y={top} width={cw} height={hh + 0.5} style={{ fill: l.color }} />
              })}
            </g>
            <text x={x} y={y(tots[i]) - 7} textAnchor="middle" style={{ font: "700 12px 'Plus Jakarta Sans'", fill: old ? 'var(--pending-ink)' : 'var(--ink)' }}>{fmt(tots[i])}</text>
            <text x={x} y={b0 + 16} textAnchor="middle" className={old ? 'axb' : 'ax'} style={old ? { fill: 'var(--pending-ink)' } : undefined}>{b.label}</text>
            <rect className="hit" fillOpacity="0" x={x - bw / 2} y={P.t - 10} width={bw} height={h - P.t + 10} rx="10" onMouseMove={(e) => onTip({ i, x: e.clientX, y: e.clientY })} />
          </g>
        )
      })}
    </svg>
  )
}
