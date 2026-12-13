import { useTween } from '../../drivetest/dashboard/hooks'
import { fmt, pct, planMonth } from './model'

const PLANS = [
  { key: 'internal', label: 'Internal PIP', cls: 'ln-pip' },
  { key: 'contractor', label: 'Contractor PIP', cls: 'ln-cpip' },
]

/** The month in focus: what was approved, then where it stands against each
 * plan the reader may see. */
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
        : <Steps period={period} stream={stream} unit={unit} month={planMonth(progress, period)?.[stream]} />}
      <div className="mpip">
        {plans.available
          ? <PipBlock month={planMonth(progress, period)?.[stream]} label={period.label} plans={plans} />
          : <div className="mph note-only">PIP is set for the whole programme, so it is not shown for one province.</div>}
      </div>
    </section>
  )
}

function Steps({ period, stream, unit, month }) {
  const ok = period.approved[stream][unit]
  const [o] = useTween([ok], 600)
  const max = Math.max(o, month?.internal_plan ?? 0, month?.contractor_plan ?? 0, 1)
  return (
    <div className="steps">
      <div className="st"><span>Approved</span><span className="tr"><i style={{ left: 0, width: `${Math.max(0, (o / max) * 100)}%`, background: 'var(--ok)' }} /></span><b style={{ color: 'var(--ok-ink)' }}>{fmt(o)}</b></div>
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
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" style={{ stroke: 'var(--card2)' }} strokeWidth={stroke} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" style={{ stroke: 'var(--ok)' }} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - a)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      <text x={size / 2} y={size / 2 + size * 0.08} textAnchor="middle" className="ringv">{`${Math.round((value || 0) * 100)}%`}</text>
    </svg>
  )
}
