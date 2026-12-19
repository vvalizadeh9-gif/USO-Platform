import { useTween } from './hooks'
import { fmt, pct, val } from './model'

/** The month in focus: its pending movement, then its DT PIP. */
export default function MonthFocus({ period, today, unit, canPrev, canNext, onPrev, onNext, showPlan, onOpenDone }) {
  const open = period.is_open
  const name = `${period.label}${open ? ' · open' : period.future ? ' · upcoming' : ''}`
  return (
    <section className="card" aria-label="Month in focus">
      <div className="fmh">
        <b>{name}</b>
        <span className="fmn">
          <button onClick={onPrev} disabled={!canPrev} aria-label="Previous month">‹</button>
          <button onClick={onNext} disabled={!canNext} aria-label="Next month">›</button>
        </span>
      </div>
      {period.future ? (
        <div className="steps"><div className="empty">This month has not started yet. Only its plan is set.</div></div>
      ) : (
        <Steps period={period} unit={unit} onOpenDone={onOpenDone} />
      )}
      <div className="mpip">
        {showPlan ? <Pip period={period} today={today} /> : <div className="mph" style={{ color: 'var(--mute)' }}>The DT PIP is set per contractor, so it is not shown for one province.</div>}
      </div>
    </section>
  )
}

function Steps({ period, unit, onOpenDone }) {
  const target = [period.pending_start, period.on_air, period.dt_done, period.pending_end].map((c) => val(c, unit))
  const [a, on, dn, e] = useTween(target, 500)
  const max = Math.max(a + on, e, 1)
  const W = (x) => `${Math.max(0, (x / max) * 100)}%`
  return (
    <div className="steps">
      <div className="st"><span>Pending at start</span><span className="tr"><i style={{ left: 0, width: W(a), background: 'var(--pending)', opacity: 0.5 }} /></span><b>{fmt(a)}</b></div>
      <div className="st"><span>+ Went on air</span><span className="tr"><i style={{ left: W(a), width: W(on), background: 'var(--air)' }} /></span><b>+{fmt(on)}</b></div>
      {/* Opens the sites drive-tested in this month, with Export, so the
          figure here and the file agree. */}
      <button type="button" className="st st-open" onClick={(e) => onOpenDone?.(period, e.currentTarget)} disabled={!period.dt_done?.sites}
        aria-label={`Show the ${fmt(period.dt_done?.sites)} sites drive-tested in ${period.label}`}>
        <span>− Drive-tested</span><span className="tr"><i style={{ left: W(a + on - dn), width: W(dn), background: 'var(--done)' }} /></span><b style={{ color: 'var(--done-ink)' }}>−{fmt(dn)}</b>
      </button>
      <div className="st tot"><span>= Pending at end</span><span className="tr"><i style={{ left: 0, width: W(e), background: 'var(--pending)' }} /></span><b style={{ color: 'var(--pending-ink)' }}>{fmt(e)}</b></div>
    </div>
  )
}

function Pip({ period, today }) {
  const plan = period.plan
  if (!plan) return <div className="mph" style={{ color: 'var(--mute)' }}>No approved DT PIP in {period.label}</div>
  const done = period.future ? 0 : period.dt_done.sites
  const open = period.is_open
  const expected = open ? Math.round((plan * today.day) / today.days_in_month) : plan
  return (
    <>
      <div className="mph">DT PIP · {period.label}{open && <span>day {today.day} of {today.days_in_month}</span>}</div>
      <div className="mpb">
        <Ring value={done / plan} label={`${pct(done, plan)} of the month's plan`} />
        <div className="mps">
          <div><small>Plan</small><b>{fmt(plan)}</b></div>
          <div><small>Done</small><b style={{ color: 'var(--done-ink)' }}>{fmt(done)}</b></div>
          <div><small>{done >= plan ? 'Over plan' : 'Still to do'}</small><b style={{ color: done >= plan ? 'var(--done-ink)' : 'var(--pr)' }}>{fmt(Math.abs(plan - done))}</b></div>
        </div>
      </div>
      {period.future ? (
        <div className="mpn">This month has not started.</div>
      ) : (
        <>
          <div className="mpbar" title="Where the plan should be today">
            <i style={{ width: `${Math.min(100, (done / plan) * 100)}%` }} />
            <u style={{ left: `${Math.min(100, (expected / plan) * 100)}%` }} />
          </div>
          <div className="mpn"><PaceNote open={open} done={done} plan={plan} expected={expected} /></div>
        </>
      )}
    </>
  )
}

function PaceNote({ open, done, plan, expected }) {
  if (open) {
    return (
      <>By today the plan expects <b>{fmt(expected)}</b>: {done >= expected
        ? <b style={{ color: 'var(--done-ink)' }}>{fmt(done - expected)} ahead</b>
        : <b style={{ color: 'var(--pr)' }}>{fmt(expected - done)} behind</b>}</>
    )
  }
  if (done >= plan) return 'Plan met for the month.'
  return <>Plan missed by <b style={{ color: 'var(--pr)' }}>{fmt(plan - done)}</b>.</>
}

function Ring({ value, label, size = 78, stroke = 8 }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const [a] = useTween([Math.min(1, value || 0)], 550)
  return (
    <svg className="ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" style={{ stroke: 'var(--card2)' }} strokeWidth={stroke} />
      <circle className="fg" cx={size / 2} cy={size / 2} r={r} fill="none" style={{ stroke: 'var(--done)' }} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - a)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      <text x={size / 2} y={size / 2 + size * 0.08} textAnchor="middle" className="ringv">{`${Math.round((value || 0) * 100)}%`}</text>
    </svg>
  )
}
