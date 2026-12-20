import { useState } from 'react'
import { useSize, useTween } from '../../drivetest/dashboard/hooks'
import { fmt, nice, planMonth, val } from './model'

/** Month by month (or year by year): approved bars and the two PIP lines; or
 * the running total of approved against the Internal PIP. */
export default function MonthChart({ periods, progress, stream, unit, view, focus, onPick, allYears, plans }) {
  const [ref, { w, h }] = useSize()
  const [tip, setTip] = useState(null)
  const n = periods.length
  const plan = (p, key) => {
    const v = plans[key] ? planMonth(progress, p)?.[stream]?.[key] : null
    return v ?? 0
  }
  const target = [
    ...periods.map((p) => val(p.approved[stream], unit)),
    ...periods.map((p) => val(p.cum_approved[stream], unit)),
    ...periods.map((p) => plan(p, 'internal_plan')),
    ...periods.map((p) => plan(p, 'contractor_plan')),
    ...periods.map((p) => plan(p, 'internal_plan_cumulative')),
  ]
  const v = useTween(target, 700)
  const part = (k) => v.slice(k * n, (k + 1) * n)
  const s = { ok: part(0), cOk: part(1), ip: part(2), cp: part(3), cIp: part(4) }
  const geo = layout(w, h, n)
  const empty = view === 'm' && !allYears && periods.every((p) => !val(p.approved[stream], unit))
  return (
    <div className="cv" ref={ref} onMouseLeave={() => setTip(null)}>
      {empty && (
        <p className="cv-empty" role="status">
          No approvals are dated this year yet. Dates come from the CPM letter dates (ICT BG, CRA BO) or from approvals made in UEP.
        </p>
      )}
      {w > 0 && h > 0 && (
        <svg width={w} height={h} role="img" aria-label={view === 'm'
          ? `${unit} approved each ${allYears ? 'year' : 'month'}, with the Internal and Contractor plans`
          : 'Running total of approved against the Internal plan'}>
          {focus >= 0 && <rect x={geo.P.l + focus * geo.bw + 2} y={geo.P.t - 10} width={geo.bw - 4} height={h - geo.P.t + 10} rx="8" style={{ fill: 'var(--hl)' }} />}
          {view === 'm'
            ? <Bars periods={periods} s={s} geo={geo} allYears={allYears} />
            : <Running periods={periods} s={s} geo={geo} />}
          {periods.map((p, i) => (
            <g key={p.label}>
              <text x={geo.cx(i)} y={geo.P.t + geo.ih + 16} className={i === focus ? 'axb' : 'ax'} textAnchor="middle" style={p.future ? { opacity: 0.55 } : undefined}>
                {allYears ? p.year : p.label.slice(0, 3)}
              </text>
              <rect className="hit" x={geo.P.l + i * geo.bw} y={geo.P.t - 10} width={geo.bw} height={h - geo.P.t + 10} rx="8" fillOpacity="0"
                data-testid={`col-${i}`} onClick={() => onPick(i)} onMouseMove={(e) => setTip({ i, x: e.clientX, y: e.clientY })} />
            </g>
          ))}
        </svg>
      )}
      {tip && <ColumnTip p={periods[tip.i]} stream={stream} unit={unit} x={tip.x} y={tip.y} ip={s.ip[tip.i]} cp={s.cp[tip.i]} allYears={allYears} />}
    </div>
  )
}

function layout(w, h, n) {
  const P = { l: 72, r: 14, t: 16, b: 26 }
  const iw = w - P.l - P.r
  const ih = h - P.t - P.b
  const bw = iw / Math.max(1, n)
  return { P, iw, ih, bw, w, h, cx: (i) => P.l + (i + 0.5) * bw }
}

function Grid({ geo, lo, hi }) {
  const { P, iw, ih } = geo
  return [0, 1, 2, 3, 4].map((k) => {
    const yy = P.t + ih - (ih * k) / 4
    return (
      <g key={k}>
        <line x1={P.l} x2={P.l + iw} y1={yy} y2={yy} className="gl" />
        <text x={P.l - 8} y={yy + 4} className="ax" textAnchor="end">{fmt(lo + ((hi - lo) * k) / 4)}</text>
      </g>
    )
  })
}

function PlanLine({ pts, color, dash }) {
  if (!pts.length) return null
  return (
    <>
      {pts.length > 1 && <polyline points={pts.map((q) => q.join(',')).join(' ')} fill="none" style={{ stroke: color }} strokeWidth="2" strokeDasharray={dash} strokeLinejoin="round" strokeLinecap="round" />}
      {pts.map(([px, py]) => <circle key={px} cx={px} cy={py} r="4" style={{ fill: 'var(--card)', stroke: color }} strokeWidth="2" />)}
    </>
  )
}

function Bars({ periods, s, geo, allYears }) {
  const { P, ih, bw, cx } = geo
  const hi = nice(Math.max(1, ...s.ok, ...s.ip, ...s.cp) * 1.12)
  const y = (x) => P.t + ih - (x / hi) * ih
  const bwid = Math.max(1, Math.min(allYears ? 34 : 22, bw * 0.5))
  const rr = Math.min(4, bwid / 2)
  const b0 = P.t + ih
  const pts = (a) => periods.map((_, i) => (a[i] > 0.5 ? [cx(i), y(a[i])] : null)).filter(Boolean)
  return (
    <>
      <Grid geo={geo} lo={0} hi={hi} />
      {periods.map((p, i) => p.future ? (
        <g key={p.label}>
          <rect x={cx(i) - bwid / 2} y={P.t} width={bwid} height={ih} rx="4" style={{ fill: 'var(--card2)' }} />
          <text x={cx(i)} y={P.t + ih - 8} textAnchor="middle" className="ax">plan</text>
        </g>
      ) : (
        <g key={p.label}>
          <rect className="bar" x={cx(i) - bwid / 2} y={y(s.ok[i])} width={bwid} height={Math.max(0, b0 - y(s.ok[i]))} rx={rr} style={{ fill: 'var(--ok)' }} />
        </g>
      ))}
      <PlanLine pts={pts(s.cp)} color="var(--cpip)" dash="1.5 4" />
      <PlanLine pts={pts(s.ip)} color="var(--pip)" dash="6 4" />
    </>
  )
}

/** A rounded step at or below `x`, so the axis starts near the data. */
function floorStep(x, span) {
  const step = nice(Math.max(1, span) / 4) / 2
  return Math.max(0, Math.floor(x / step) * step)
}

function Running({ periods, s, geo }) {
  const { P, ih, cx } = geo
  let L = 0
  periods.forEach((p, i) => { if (!p.future) L = i })
  const seen = [...s.cOk.slice(0, L + 1), ...s.cIp.filter((x) => x > 0.5)]
  const top = Math.max(1, ...seen)
  const low = Math.min(...seen)
  const lo = floorStep(low * 0.92, top - low)
  const hi = lo + nice((top - lo) * 1.08)
  const y = (x) => P.t + ih - ((x - lo) / (hi - lo)) * ih
  const pts = (a) => a.slice(0, L + 1).map((x, i) => `${cx(i).toFixed(1)},${y(x).toFixed(1)}`)
  const ip = periods.map((_, i) => (s.cIp[i] > 0.5 ? [cx(i), y(s.cIp[i])] : null)).filter(Boolean)
  const right = L < periods.length * 0.75
  return (
    <>
      <Grid geo={geo} lo={lo} hi={hi} />
      <polyline points={pts(s.cOk).join(' ')} fill="none" style={{ stroke: 'var(--ok)' }} strokeWidth="2" strokeLinejoin="round" />
      <PlanLine pts={ip} color="var(--pip)" dash="6 4" />
      <circle cx={cx(L)} cy={y(s.cOk[L])} r="4" style={{ fill: 'var(--card)', stroke: 'var(--ok)' }} strokeWidth="2" />
      <text x={right ? cx(L) + 12 : cx(L) - 12} y={y(s.cOk[L]) + 18} textAnchor={right ? 'start' : 'end'} className="axb" style={{ fill: 'var(--ok-ink)' }}>{fmt(s.cOk[L])} approved</text>
    </>
  )
}

function ColumnTip({ p, stream, unit, x, y, ip, cp, allYears }) {
  const style = { left: Math.min(x + 16, window.innerWidth - 230), top: Math.min(y + 16, window.innerHeight - 170) }
  const plan = (label, v, color) => (v > 0.5 ? <div className="r"><span><i style={{ background: color }} />{label}</span><b>{fmt(v)}</b></div> : null)
  return (
    <div className="tip" style={style} role="tooltip">
      <b>{p.label}</b>
      {!p.future && (
        <>
          <div className="r"><span><i style={{ background: 'var(--ok2)' }} />Approved</span><b>{fmt(val(p.approved[stream], unit))}</b></div>
        </>
      )}
      {plan('Internal PIP', ip, 'var(--ok2)')}
      {plan('Contractor PIP', cp, 'var(--cpip)')}
      {p.future && <div style={{ opacity: 0.6, marginTop: 4 }}>Upcoming month</div>}
      {allYears && <div style={{ opacity: 0.6, marginTop: 4 }}>Click to open this year</div>}
    </div>
  )
}
