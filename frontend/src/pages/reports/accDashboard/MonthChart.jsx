import { useState } from 'react'
import { useSize, useTween } from '../../drivetest/dashboard/hooks'
import { fmt, nice, planMonth, remainingOf, val } from './model'

/** Month by month (or year by year): DT done and approved bars, the two PIP
 * lines and the remaining-change pills; or running totals with the gap
 * shaded and labelled as remaining. */
export default function MonthChart({ periods, progress, stream, unit, view, focus, onPick, allYears, plans }) {
  const [ref, { w, h }] = useSize()
  const [tip, setTip] = useState(null)
  const n = periods.length
  const plan = (p, key) => {
    const v = plans[key] ? planMonth(progress, p)?.[stream]?.[key] : null
    return v ?? 0
  }
  const target = [
    ...periods.map((p) => val(p.dt_done, unit)),
    ...periods.map((p) => val(p.approved[stream], unit)),
    ...periods.map((p) => val(p.cum_dt_done, unit)),
    ...periods.map((p) => val(p.cum_approved[stream], unit)),
    ...periods.map((p) => plan(p, 'internal_plan')),
    ...periods.map((p) => plan(p, 'contractor_plan')),
    ...periods.map((p) => plan(p, 'internal_plan_cumulative')),
  ]
  const v = useTween(target, 700)
  const part = (k) => v.slice(k * n, (k + 1) * n)
  const s = { dt: part(0), ok: part(1), cDt: part(2), cOk: part(3), ip: part(4), cp: part(5), cIp: part(6) }
  const geo = layout(w, h, n, view === 'm')
  return (
    <div className="cv" ref={ref} onMouseLeave={() => setTip(null)}>
      {w > 0 && h > 0 && (
        <svg width={w} height={h} role="img" aria-label={view === 'm'
          ? `${unit} drive-tested and approved each ${allYears ? 'year' : 'month'}, with the plans and the change in remaining`
          : 'Running totals of drive-tested and approved, with remaining between them'}>
          <Gradients />
          {focus >= 0 && <rect x={geo.P.l + focus * geo.bw + 2} y={geo.P.t - 10} width={geo.bw - 4} height={h - geo.P.t + 10} rx="10" style={{ fill: 'var(--hl)' }} />}
          {view === 'm'
            ? <Bars periods={periods} s={s} geo={geo} allYears={allYears} />
            : <Running periods={periods} s={s} geo={geo} />}
          {periods.map((p, i) => (
            <g key={p.label}>
              <text x={geo.cx(i)} y={geo.P.t + geo.ih + 16} className={i === focus ? 'axb' : 'ax'} textAnchor="middle" style={p.future ? { opacity: 0.55 } : undefined}>
                {allYears ? p.year : p.label.slice(0, 3)}
              </text>
              <rect className="hit" x={geo.P.l + i * geo.bw} y={geo.P.t - 10} width={geo.bw} height={h - geo.P.t + 10} rx="10" fillOpacity="0"
                data-testid={`col-${i}`} onClick={() => onPick(i)} onMouseMove={(e) => setTip({ i, x: e.clientX, y: e.clientY })} />
            </g>
          ))}
        </svg>
      )}
      {tip && <ColumnTip p={periods[tip.i]} stream={stream} unit={unit} x={tip.x} y={tip.y} ip={s.ip[tip.i]} cp={s.cp[tip.i]} allYears={allYears} />}
    </div>
  )
}

function layout(w, h, n, monthly) {
  const P = { l: 72, r: 14, t: 16, b: monthly ? 52 : 26 }
  const iw = w - P.l - P.r
  const ih = h - P.t - P.b
  const bw = iw / Math.max(1, n)
  return { P, iw, ih, bw, w, h, cx: (i) => P.l + (i + 0.5) * bw }
}

function Gradients() {
  return (
    <defs>
      <linearGradient id="acxDone" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style={{ stopColor: 'var(--done2)' }} /><stop offset="1" style={{ stopColor: 'var(--done)' }} /></linearGradient>
      <linearGradient id="acxOk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style={{ stopColor: 'var(--ok2)' }} /><stop offset="1" style={{ stopColor: 'var(--ok)' }} /></linearGradient>
      <linearGradient id="acxArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style={{ stopColor: 'var(--done)', stopOpacity: 0.32 }} /><stop offset="1" style={{ stopColor: 'var(--done)', stopOpacity: 0.04 }} /></linearGradient>
      <linearGradient id="acxGap" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style={{ stopColor: 'var(--pending)', stopOpacity: 0.3 }} /><stop offset="1" style={{ stopColor: 'var(--pending)', stopOpacity: 0.1 }} /></linearGradient>
    </defs>
  )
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
      {pts.length > 1 && <polyline points={pts.map((q) => q.join(',')).join(' ')} fill="none" style={{ stroke: color }} strokeWidth="2.2" strokeDasharray={dash} strokeLinejoin="round" strokeLinecap="round" />}
      {pts.map(([px, py]) => <circle key={px} cx={px} cy={py} r="3.6" style={{ fill: 'var(--card)', stroke: color }} strokeWidth="2" />)}
    </>
  )
}

function Bars({ periods, s, geo, allYears }) {
  const { P, ih, bw, cx, h } = geo
  const hi = nice(Math.max(1, ...s.dt, ...s.ok, ...s.ip, ...s.cp) * 1.12)
  const y = (x) => P.t + ih - (x / hi) * ih
  const g = Math.min(6, bw * 0.06)
  const bwid = Math.max(1, Math.min(allYears ? 34 : 22, (bw * 0.64 - g) / 2))
  const rr = Math.min(6, bwid / 2)
  const b0 = P.t + ih
  const pts = (a) => periods.map((_, i) => (a[i] > 0.5 ? [cx(i), y(a[i])] : null)).filter(Boolean)
  return (
    <>
      <Grid geo={geo} lo={0} hi={hi} />
      {periods.map((p, i) => p.future ? (
        <g key={p.label}>
          <rect x={cx(i) - g / 2 - bwid} y={P.t} width={bwid * 2 + g} height={ih} rx="8" style={{ fill: 'var(--card2)' }} />
          <text x={cx(i)} y={P.t + ih - 8} textAnchor="middle" className="ax">plan</text>
        </g>
      ) : (
        <g key={p.label}>
          <rect className="bar" x={cx(i) - g / 2 - bwid} y={y(s.dt[i])} width={bwid} height={Math.max(0, b0 - y(s.dt[i]))} rx={rr} fill="url(#acxDone)" />
          <rect className="bar" x={cx(i) + g / 2} y={y(s.ok[i])} width={bwid} height={Math.max(0, b0 - y(s.ok[i]))} rx={rr} fill="url(#acxOk)" />
        </g>
      ))}
      <PlanLine pts={pts(s.cp)} color="var(--cpip)" dash="1.5 4" />
      <PlanLine pts={pts(s.ip)} color="var(--pip)" dash="6 4" />
      <text x={P.l - 8} y={h - 17} className="ax" textAnchor="end">Remaining</text>
      <text x={P.l - 8} y={h - 4} className="ax" textAnchor="end">change</text>
      {periods.map((p, i) => !p.future && <ChangePill key={p.label} d={Math.round(s.dt[i] - s.ok[i])} x={cx(i)} bw={bw} h={h} />)}
    </>
  )
}

function ChangePill({ d, x, bw, h }) {
  const up = d > 0
  const pw = Math.min(bw - 6, 62)
  const fill = d === 0 ? 'var(--card2)' : up ? 'var(--pending-bg)' : 'var(--ok-bg)'
  const ink = d === 0 ? 'var(--mute)' : up ? 'var(--pending-ink)' : 'var(--ok-ink)'
  const text = d === 0 ? '0' : `${up ? '▲' : '▼'}${bw < 38 ? '' : ' '}${fmt(Math.abs(d))}`
  return (
    <g>
      <rect x={x - pw / 2} y={h - 24} width={Math.max(0, pw)} height="20" rx="10" style={{ fill }} />
      <text x={x} y={h - 10} textAnchor="middle" style={{ font: '700 12px var(--uep-font-sans)', fill: ink }}>{text}</text>
    </g>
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
  const seen = [...s.cDt.slice(0, L + 1), ...s.cOk.slice(0, L + 1), ...s.cIp.filter((x) => x > 0.5)]
  const top = Math.max(1, ...seen)
  const low = Math.min(...seen)
  const lo = floorStep(low * 0.92, top - low)
  const hi = lo + nice((top - lo) * 1.08)
  const y = (x) => P.t + ih - ((x - lo) / (hi - lo)) * ih
  const pts = (a) => a.slice(0, L + 1).map((x, i) => `${cx(i).toFixed(1)},${y(x).toFixed(1)}`)
  const ip = periods.map((_, i) => (s.cIp[i] > 0.5 ? [cx(i), y(s.cIp[i])] : null)).filter(Boolean)
  const gap = s.cDt[L] - s.cOk[L]
  const ym = (y(s.cDt[L]) + y(s.cOk[L])) / 2
  const right = L < periods.length * 0.75
  const tx = right ? cx(L) + 12 : cx(L) - 12
  const an = right ? 'start' : 'end'
  return (
    <>
      <Grid geo={geo} lo={lo} hi={hi} />
      <polygon points={`${pts(s.cDt).join(' ')} ${cx(L)},${y(lo)} ${cx(0)},${y(lo)}`} fill="url(#acxArea)" />
      <polygon points={`${pts(s.cDt).join(' ')} ${pts(s.cOk).reverse().join(' ')}`} fill="url(#acxGap)" />
      <polyline points={pts(s.cDt).join(' ')} fill="none" style={{ stroke: 'var(--done)' }} strokeWidth="2.5" strokeLinejoin="round" />
      <polyline points={pts(s.cOk).join(' ')} fill="none" style={{ stroke: 'var(--ok)' }} strokeWidth="3" strokeLinejoin="round" />
      <PlanLine pts={ip} color="var(--pip)" dash="6 4" />
      <circle cx={cx(L)} cy={y(s.cDt[L])} r="4.5" style={{ fill: 'var(--card)', stroke: 'var(--done)' }} strokeWidth="2.5" />
      <circle cx={cx(L)} cy={y(s.cOk[L])} r="4.5" style={{ fill: 'var(--card)', stroke: 'var(--ok)' }} strokeWidth="3" />
      <text x={tx} y={ym + 5} textAnchor={an} style={{ font: "800 15px 'Plus Jakarta Sans'", fill: 'var(--pending-ink)' }}>Remaining {fmt(gap)}</text>
      <text x={tx} y={y(s.cDt[L]) - 8} textAnchor={an} className="axb" style={{ fill: 'var(--done-ink)' }}>{fmt(s.cDt[L])} DT done</text>
      <text x={tx} y={y(s.cOk[L]) + 18} textAnchor={an} className="axb" style={{ fill: 'var(--ok-ink)' }}>{fmt(s.cOk[L])} approved</text>
    </>
  )
}

function ColumnTip({ p, stream, unit, x, y, ip, cp, allYears }) {
  const r = remainingOf(p, stream, unit)
  const style = { left: Math.min(x + 16, window.innerWidth - 230), top: Math.min(y + 16, window.innerHeight - 170) }
  const plan = (label, v, color) => (v > 0.5 ? <div className="r"><span><i style={{ background: color }} />{label}</span><b>{fmt(v)}</b></div> : null)
  return (
    <div className="tip" style={style} role="tooltip">
      <b>{p.label}</b>
      {!p.future && (
        <>
          <div className="r"><span><i style={{ background: 'var(--tip-done)' }} />Drive test done</span><b>{fmt(val(p.dt_done, unit))}</b></div>
          <div className="r"><span><i style={{ background: 'var(--ok2)' }} />Approved</span><b>{fmt(val(p.approved[stream], unit))}</b></div>
        </>
      )}
      {plan('Internal PIP', ip, 'var(--ok2)')}
      {plan('Contractor PIP', cp, 'var(--cpip)')}
      {p.future ? <div style={{ opacity: 0.6, marginTop: 4 }}>Upcoming month</div> : (
        <>
          <div className="r"><span>Remaining {r.change > 0 ? 'grew' : 'fell'}</span><b style={{ color: r.change > 0 ? 'var(--tip-up)' : 'var(--ok2)' }}>{r.change > 0 ? '▲' : '▼'} {fmt(Math.abs(r.change))}</b></div>
          <div className="r"><span>Remaining at the end</span><b>{fmt(r.end)}</b></div>
        </>
      )}
      {allYears && <div style={{ opacity: 0.6, marginTop: 4 }}>Click to open this year</div>}
    </div>
  )
}
