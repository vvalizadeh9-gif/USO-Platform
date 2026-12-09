import { useTween } from '../../drivetest/dashboard/hooks'
import { fmt, pct, planMonth, remainingOf } from './model'

const PLANS = [
  { key: 'internal', label: 'Internal PIP', cls: 'ln-pip' },
  { key: 'contractor', label: 'Contractor PIP', cls: 'ln-cpip' },
]

/** The month in focus: how its remaining moved, then where it stands
 * against each plan the reader may see. */
export default function MonthFocus({ period, progress, stream, unit, today, plans, canPrev, canNext, onPrev, onNext }) {
  const open = period.is_open
  const suffix = open ? ` · open, day ${today.day} of ${today.days_in_month}` : period.future ? ' · upcoming' : ''
  return (
    <section className="card" aria-label="Month in focus">
      <div className="fmh">
        <b>{period.label}</b><span className="fmo">{suffix}</span>
        <span className="fmn">
          <button onClick={onPrev} disabled={!canPrev} aria-label="Previous month">‹</button>
          <button onClick={onNext} disabled={!canNext} aria-label="Next month">›</button>
        </span>
      </div>
      {period.future
        ? <div className="steps"><div className="empty">This month has not started yet. Only its plan is set.</div></div>
        : <Steps period={period} stream={stream} unit={unit} />}
      <div className="mpip">
        {plans.available
          ? <PipBlock month={planMonth(progress, period)?.[stream]} label={period.label} plans={plans} />
          : <div className="mph note-only">PIP is set for the whole programme, so it is not shown for one province.</div>}
      </div>
    </section>
  )
}

function Steps({ period, stream, unit }) {
  const r = remainingOf(period, stream, unit)
  const dt = period.dt_done[unit]
  const ok = period.approved[stream][unit]
  const [a, d, o, e] = useTween([r.start, dt, ok, r.end], 600)
  const max = Math.max(a + d, e, 1)
  const W = (x) => `${Math.max(0, (x / max) * 100)}%`
  return (
    <div className="steps">
      <div className="st"><span>Remaining at start</span><span className="tr"><i style={{ left: 0, width: W(a), background: 'var(--pending)', opacity: 0.5 }} /></span><b>{fmt(a)}</b></div>
      <div className="st"><span>+ Drive test done</span><span className="tr"><i style={{ left: W(a), width: W(d), background: 'linear-gradient(90deg,var(--done),var(--done2))' }} /></span><b>+{fmt(d)}</b></div>
      <div className="st"><span>− Approved</span><span className="tr"><i style={{ left: W(a + d - o), width: W(o), background: 'linear-gradient(90deg,var(--ok),var(--ok2))' }} /></span><b style={{ color: 'var(--ok-ink)' }}>−{fmt(o)}</b></div>
      <div className="st tot"><span>= Remaining at end</span><span className="tr"><i style={{ left: 0, width: W(e), background: 'var(--pending)' }} /></span><b style={{ color: 'var(--pending-ink)' }}>{fmt(e)}</b></div>
    </div>
  )
}

function PipBlock({ month, label, plans }) {
  const rows = PLANS.filter((p) => plans[p.key] && month?.[`${p.key}_plan`] != null)
  if (!rows.length) return <div className="mph note-only">No approved PIP for {label}</div>
  const ring = plans.internal && month.internal_plan ? (month.internal_actual ?? 0) / month.internal_plan : null
  return (
    <div className="mpb">
      {ring != null && <Ring value={ring} label={`${pct(month.internal_actual ?? 0, month.internal_plan)} of the Internal PIP done`} />}
      <div className="pipr-list">
        {rows.map((p) => {
          const plan = month[`${p.key}_plan`]
          const done = month[`${p.key}_actual`] ?? 0
          const expected = month[`${p.key}_expected_today`]
          const gap = expected == null ? null : done - expected
          return (
            <div className="pipr" key={p.key} data-testid={`pip-${p.key}`}>
              <span className="pipn"><i className={p.cls} />{p.label}</span>
              <span className="mpbar">
                <i style={{ width: `${Math.min(100, (done / plan) * 100)}%` }} />
                {expected != null && <u style={{ left: `${Math.min(100, (expected / plan) * 100)}%` }} title="Where the plan should be today" />}
              </span>
              <span className="pipv"><b>{fmt(done)}</b> of {fmt(plan)}</span>
              {gap != null && <span className={`gap ${gap < 0 ? 'bh' : 'ah'}`}>{gap < 0 ? `${fmt(-gap)} behind` : `${fmt(gap)} ahead`}</span>}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Ring({ value, label, size = 70, stroke = 8 }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const [a] = useTween([Math.min(1, value || 0)], 650)
  return (
    <svg className="ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label}>
      <defs><linearGradient id="acxRing" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style={{ stopColor: 'var(--ok2)' }} /><stop offset="1" style={{ stopColor: 'var(--ok)' }} /></linearGradient></defs>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" style={{ stroke: 'var(--card2)' }} strokeWidth={stroke} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="url(#acxRing)" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - a)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      <text x={size / 2} y={size / 2 + size * 0.08} textAnchor="middle" style={{ font: `800 ${Math.round(size * 0.24)}px 'Plus Jakarta Sans'`, fill: 'var(--ink)' }}>{`${Math.round((value || 0) * 100)}%`}</text>
    </svg>
  )
}
