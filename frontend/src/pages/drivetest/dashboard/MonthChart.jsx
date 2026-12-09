import { useState } from 'react'
import { useSize, useTween } from './hooks'
import { fmt, nice, pct, val } from './model'

const FIELDS = ['on_air', 'dt_done', 'cum_on_air', 'cum_dt_done', 'pending_end']

/** Month by month (or year by year): bars, the PIP line and the pending
 * change pills, or running totals with the gap labelled as pending. */
export default function MonthChart({ periods, unit, view, focus, onPick, allYears, showPlan }) {
  const [ref, { w, h }] = useSize()
  const [tip, setTip] = useState(null)
  const n = periods.length
  const target = FIELDS.flatMap((f) => periods.map((p) => val(p[f], unit)))
  const plan = periods.map((p) => (showPlan && p.plan ? p.plan : 0))
  const v = useTween([...target, ...plan], 550)
  const part = (k) => v.slice(k * n, (k + 1) * n)
  const series = { on: part(0), dn: part(1), cOn: part(2), cDn: part(3), pe: part(4), pl: part(5) }
  const geo = layout(w, h, n, view === 'm')
  return (
    <div className="cv" ref={ref} onMouseLeave={() => setTip(null)}>
      {w > 0 && h > 0 && (
        <svg width={w} height={h} role="img" aria-label={view === 'm'
          ? `${unit} on air and drive-tested each ${allYears ? 'year' : 'month'}, with the plan and the change in pending`
          : 'Running totals of on air and drive-tested, with pending between them'}>
          <Gradients />
          {periods.map((p, i) => i === focus && (
            <rect key="hl" x={geo.P.l + i * geo.bw + 2} y={geo.P.t - 10} width={geo.bw - 4} height={h - geo.P.t + 10} rx="10" style={{ fill: 'var(--hl)' }} />
          ))}
          {view === 'm' ? <Bars periods={periods} s={series} geo={geo} allYears={allYears} /> : <Running periods={periods} s={series} geo={geo} />}
          {periods.map((p, i) => (
            <g key={p.label}>
              <text x={geo.P.l + i * geo.bw + geo.bw / 2} y={geo.P.t + geo.ih + 16} className={i === focus ? 'axb' : 'ax'} textAnchor="middle" style={p.future ? { opacity: 0.55 } : undefined}>
                {allYears ? p.year : p.label.slice(0, 3)}
              </text>
              <rect
                className="hit" x={geo.P.l + i * geo.bw} y={geo.P.t - 10} width={geo.bw} height={h - geo.P.t + 10} rx="10" fillOpacity="0"
                data-testid={`col-${i}`}
                onClick={() => onPick(i)}
                onMouseMove={(e) => setTip({ i, x: e.clientX, y: e.clientY })}
              />
            </g>
          ))}
        </svg>
      )}
      {tip && <ColumnTip p={periods[tip.i]} unit={unit} x={tip.x} y={tip.y} showPlan={showPlan} allYears={allYears} />}
    </div>
  )
}

function layout(w, h, n, monthly) {
  const P = { l: 62, r: 14, t: 16, b: monthly ? 52 : 26 }
  const iw = w - P.l - P.r
  const ih = h - P.t - P.b
  const bw = iw / Math.max(1, n)
  return { P, iw, ih, bw, w, h, cx: (i) => P.l + (i + 0.5) * bw }
}

function Gradients() {
  return (
    <defs>
      <linearGradient id="dtxDone" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style={{ stopColor: 'var(--done2)' }} /><stop offset="1" style={{ stopColor: 'var(--done)' }} /></linearGradient>
      <linearGradient id="dtxArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style={{ stopColor: 'var(--done)', stopOpacity: 0.42 }} /><stop offset="1" style={{ stopColor: 'var(--done)', stopOpacity: 0.04 }} /></linearGradient>
      <linearGradient id="dtxGap" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style={{ stopColor: 'var(--pending)', stopOpacity: 0.24 }} /><stop offset="1" style={{ stopColor: 'var(--pending)', stopOpacity: 0.08 }} /></linearGradient>
    </defs>
  )
}

function Grid({ geo, max }) {
  const { P, iw, ih } = geo
  return [0, 1, 2, 3, 4].map((k) => {
    const yy = P.t + ih - (ih * k) / 4
    return (
      <g key={k}>
        <line x1={P.l} x2={P.l + iw} y1={yy} y2={yy} className="gl" />
        <text x={P.l - 8} y={yy + 4} className="ax" textAnchor="end">{fmt((max * k) / 4)}</text>
      </g>
    )
  })
}

function Bars({ periods, s, geo, allYears }) {
  const { P, ih, bw, cx, h } = geo
  const max = nice(Math.max(1, ...s.on, ...s.dn, ...s.pl) * 1.12)
  const y = (x) => P.t + ih - (x / max) * ih
  const g = Math.min(6, bw * 0.06)
  const bwid = Math.max(1, Math.min(allYears ? 34 : 22, (bw * 0.64 - g) / 2))
  const rr = Math.min(6, bwid / 2)
  const b0 = P.t + ih
  const planPts = periods.map((_, i) => (s.pl[i] > 0.5 ? [cx(i), y(s.pl[i])] : null)).filter(Boolean)
  return (
    <>
      <Grid geo={geo} max={max} />
      {periods.map((p, i) => p.future ? (
        <g key={p.label}>
          <rect x={cx(i) - g / 2 - bwid} y={P.t} width={bwid * 2 + g} height={ih} rx="8" style={{ fill: 'var(--card2)' }} />
          <text x={cx(i)} y={P.t + ih - 8} textAnchor="middle" className="ax">plan</text>
        </g>
      ) : (
        <g key={p.label}>
          <rect x={cx(i) - g / 2 - bwid} y={y(s.on[i])} width={bwid} height={Math.max(0, b0 - y(s.on[i]))} rx={rr} style={{ fill: 'var(--air)' }} />
          <rect x={cx(i) + g / 2} y={y(s.dn[i])} width={bwid} height={Math.max(0, b0 - y(s.dn[i]))} rx={rr} fill="url(#dtxDone)" />
        </g>
      ))}
      {planPts.length > 1 && (
        <polyline points={planPts.map((q) => q.join(',')).join(' ')} fill="none" style={{ stroke: 'var(--plan)' }} strokeWidth="2.2" strokeDasharray="5 4" strokeLinejoin="round" />
      )}
      {planPts.map(([px, py]) => (
        <circle key={`${px}`} cx={px} cy={py} r="3.6" style={{ fill: 'var(--card)', stroke: 'var(--plan)' }} strokeWidth="2" />
      ))}
      <text x={P.l - 8} y={h - 17} className="ax" textAnchor="end">Pending</text>
      <text x={P.l - 8} y={h - 4} className="ax" textAnchor="end">change</text>
      {periods.map((p, i) => !p.future && <ChangePill key={p.label} d={Math.round(s.on[i] - s.dn[i])} x={cx(i)} bw={bw} h={h} />)}
    </>
  )
}

function ChangePill({ d, x, bw, h }) {
  const up = d > 0
  const pw = Math.min(bw - 6, 62)
  const fill = d === 0 ? 'var(--card2)' : up ? 'var(--pending-bg)' : 'var(--done-bg)'
  const ink = d === 0 ? 'var(--mute)' : up ? 'var(--pending-ink)' : 'var(--done-ink)'
  const text = d === 0 ? '0' : `${up ? '▲' : '▼'}${bw < 38 ? '' : ' '}${fmt(Math.abs(d))}`
  return (
    <g>
      <rect x={x - pw / 2} y={h - 24} width={Math.max(0, pw)} height="20" rx="10" style={{ fill }} />
      <text x={x} y={h - 10} textAnchor="middle" style={{ font: `700 ${bw < 44 ? 11 : 12}px Inter`, fill: ink }}>{text}</text>
    </g>
  )
}

function Running({ periods, s, geo }) {
  const { P, ih, cx } = geo
  const max = nice(Math.max(1, ...s.cOn) * 1.08)
  const y = (x) => P.t + ih - (x / max) * ih
  let L = 0
  periods.forEach((p, i) => { if (!p.future) L = i })
  const pts = (a) => a.slice(0, L + 1).map((x, i) => `${cx(i).toFixed(1)},${y(x).toFixed(1)}`)
  const ym = (y(s.cOn[L]) + y(s.cDn[L])) / 2
  const right = L < periods.length * 0.75
  const tx = right ? cx(L) + 12 : cx(L) - 12
  const an = right ? 'start' : 'end'
  return (
    <>
      <Grid geo={geo} max={max} />
      <polygon points={`${pts(s.cDn).join(' ')} ${cx(L)},${y(0)} ${cx(0)},${y(0)}`} fill="url(#dtxArea)" />
      <polygon points={`${pts(s.cOn).join(' ')} ${pts(s.cDn).reverse().join(' ')}`} fill="url(#dtxGap)" />
      <polyline points={pts(s.cOn).join(' ')} fill="none" style={{ stroke: 'var(--air)' }} strokeWidth="2.5" strokeLinejoin="round" />
      <polyline points={pts(s.cDn).join(' ')} fill="none" style={{ stroke: 'var(--done)' }} strokeWidth="3" strokeLinejoin="round" />
      <circle cx={cx(L)} cy={y(s.cOn[L])} r="4.5" style={{ fill: 'var(--card)', stroke: 'var(--air)' }} strokeWidth="2.5" />
      <circle cx={cx(L)} cy={y(s.cDn[L])} r="4.5" style={{ fill: 'var(--card)', stroke: 'var(--done)' }} strokeWidth="3" />
      <line x1={cx(L)} x2={cx(L)} y1={y(s.cOn[L]) + 6} y2={y(s.cDn[L]) - 6} style={{ stroke: 'var(--pending)' }} strokeWidth="2" strokeDasharray="3 3" />
      <text x={tx} y={ym + 2} textAnchor={an} style={{ font: "800 17px 'Plus Jakarta Sans'", fill: 'var(--pending-ink)' }}>{fmt(s.pe[L])}</text>
      <text x={tx} y={ym + 17} textAnchor={an} className="ax" style={{ fill: 'var(--pending-ink)' }}>pending (the gap)</text>
      <text x={tx} y={y(s.cOn[L]) - 8} textAnchor={an} className="axb">{fmt(s.cOn[L])} on air</text>
      <text x={tx} y={y(s.cDn[L]) + 18} textAnchor={an} className="axb" style={{ fill: 'var(--done-ink)' }}>{fmt(s.cDn[L])} tested</text>
    </>
  )
}

function ColumnTip({ p, unit, x, y, showPlan, allYears }) {
  const on = val(p.on_air, unit)
  const dn = val(p.dt_done, unit)
  const d = on - dn
  const plan = showPlan ? p.plan : null
  const style = { left: Math.min(x + 16, window.innerWidth - 220), top: Math.min(y + 16, window.innerHeight - 160) }
  return (
    <div className="tip" style={style} role="tooltip">
      <b>{p.label}</b>
      {p.future ? (
        <>
          {plan ? <div className="r"><span><i style={{ background: 'var(--tip-plan)' }} />PIP</span><b>{fmt(plan)}</b></div> : null}
          <div style={{ opacity: 0.6, marginTop: 4 }}>Upcoming month</div>
        </>
      ) : (
        <>
          <div className="r"><span><i style={{ background: 'var(--tip-air)' }} />Went on air</span><b>{fmt(on)}</b></div>
          <div className="r"><span><i style={{ background: 'var(--tip-done)' }} />Drive-tested</span><b>{fmt(dn)}</b></div>
          {plan ? <div className="r"><span><i style={{ background: 'var(--tip-plan)' }} />PIP</span><b>{fmt(plan)} · {pct(p.dt_done.sites, plan)}</b></div> : null}
          <div className="r"><span>Pending {d > 0 ? 'grew' : 'fell'}</span><b style={{ color: d > 0 ? 'var(--tip-up)' : 'var(--tip-done)' }}>{d > 0 ? '▲' : '▼'} {fmt(Math.abs(d))}</b></div>
          <div className="r"><span>Pending at the end</span><b>{fmt(val(p.pending_end, unit))}</b></div>
          {allYears && <div style={{ opacity: 0.6, marginTop: 4 }}>Click to open this year</div>}
        </>
      )}
    </div>
  )
}
