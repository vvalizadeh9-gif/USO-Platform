// Admin › User activity (UEP-48): who signed in and what they did, day by day.
// PM and Viewer only. Read from the audit log: an action is any audit row
// with a user (not the session rows); a sign-in is LOGIN_SUCCESS. The range
// (Today, 7 days, 30 days, Custom up to 92 days) lives in the URL.
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import PageHeader from '../../../components/PageHeader'
import CountUp from '../../../components/insights/CountUp'
import QueryTabs from '../../../components/insights/QueryTabs'
import { useInsights } from '../../../components/insights/useInsights'
import { useFillPage } from '../../../components/pageMode'
import { RpCard } from '../../insights/shared/parts'
import { RANGES, cellLevel, customRangeError, rangeQuery, selectedCell, sinceText } from './model'
import '../../../styles/insights.css'

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran' }).format(new Date())
const fmt = (n) => Number(n ?? 0).toLocaleString('en-US')

export default function ActivityPage() {
  useFillPage()
  const [params, setParams] = useSearchParams()
  const [cell, setCell] = useState(null)
  const set = (changes) => {
    const p = new URLSearchParams(params)
    Object.entries(changes).forEach(([k, v]) => (v ? p.set(k, v) : p.delete(k)))
    setParams(p, { replace: true })
  }
  const range = params.get('range') || '7'
  const from = params.get('from') || ''
  const to = params.get('to') || ''
  const role = params.get('role') || ''
  const user = params.get('user') || ''
  const problem = range === 'custom' ? customRangeError(from, to, today()) : null
  const query = rangeQuery({ range, from, to, role, user })
  const { data, error, loading, retry } = useInsights(problem ? null : '/admin/activity/summary', query)
  const picked = selectedCell(data, cell)

  const groups = data ? [
    { id: 'role', label: 'Role', value: role, onChange: (v) => set({ role: v, user: null }),
      options: [{ value: '', label: 'All roles' }, ...data.roles.map((r) => ({ value: r, label: r }))] },
    { id: 'user', label: 'User', value: user, onChange: (v) => set({ user: v }),
      options: [{ value: '', label: 'All users' }, ...data.rows.map((r) => ({ value: String(r.user_id), label: r.name }))] },
  ] : []
  const summary = `${role || 'All roles'} · ${user ? data?.rows.find((r) => String(r.user_id) === user)?.name ?? 'One user' : 'All users'}`

  return (
    <div className="ins ins-activity">
      <PageHeader
        title="User activity"
        note="PM and general manager only"
        tabs={<QueryTabs tabs={RANGES} value={range} param="range" label="Range" />}
        tabsEnd={range === 'custom' && (
          <span className="ins-range">
            <input type="date" aria-label="From" value={from} max={to || today()} onChange={(e) => set({ from: e.target.value })} />
            <span className="ins-muted">to</span>
            <input type="date" aria-label="To" value={to} min={from || undefined} max={today()} onChange={(e) => set({ to: e.target.value })} />
          </span>
        )}
        filterSummary={summary}
        filterGroups={groups}
        onResetFilters={() => set({ role: null, user: null })}
      />
      <main className="ins-main">
        {problem ? (
          <p className="ins-card ins-note" role="alert">{problem}</p>
        ) : data ? (
          <>
            <Tiles tiles={data.tiles} />
            <div className="ins-actb">
              <Heatmap data={data} picked={cell} onPick={setCell} />
              <aside className="ins-card ins-rise" style={{ '--i': 5 }} aria-label="Activity">
                {picked ? <Feed picked={picked} /> : <Quiet quiet={data.quiet} />}
              </aside>
            </div>
          </>
        ) : (
          <RpCard label="User activity" loading={loading} error={error} onRetry={retry} />
        )}
      </main>
    </div>
  )
}

function Tiles({ tiles }) {
  const items = [
    ['Active users', <><CountUp value={tiles.active_users} /> <span className="ins-muted ins-of">of {fmt(tiles.accounts)}</span></>, 'signed in or did at least one thing'],
    ['Actions', <CountUp value={tiles.actions} />, `${tiles.actions_per_day.toLocaleString('en-US')} a day on average`],
    ['Sign-ins', <CountUp value={tiles.signins} />, 'from the sign-in log'],
    ['Quiet users', <CountUp value={tiles.quiet_users} />, 'no sign-in for 7 days or more'],
  ]
  return (
    <section className="ins-kp">
      {items.map(([label, value, sub], i) => (
        <div key={label} className="ins-ch ins-rise" style={{ '--i': i }}>
          <span className="ins-label">{label}</span>
          <span className="ins-mid num">{value}</span>
          <span className="ins-sub">{sub}</span>
        </div>
      ))}
    </section>
  )
}

function Heatmap({ data, picked, onPick }) {
  // Cells keep a 24px target (WCAG 2.5.8); long ranges scroll sideways.
  const cols = `minmax(120px, 180px) repeat(${data.days.length}, minmax(24px, 1fr)) 48px`
  const labelEvery = Math.ceil(data.days.length / 15)
  return (
    <section className="ins-card ins-heat ins-rise" style={{ '--i': 4 }} aria-label="Actions per user per day">
      <h2 className="ins-h">Actions per user, per day<span className="ins-h-r">click a day to see what they did</span></h2>
      <div className="ins-heat-grid" role="group" aria-label="Actions per person per day" style={{ '--cols': cols }}>
        <div className="ins-heat-row is-head" aria-hidden="true">
          <span>User</span>
          {data.days.map((d, i) => (
            <span key={d.date} className={d.friday ? 'is-fri' : undefined} title={d.label_fa}>
              {i % labelEvery === 0 ? d.shamsi.split(' ')[0] : ''}
            </span>
          ))}
          <span className="n">Total</span>
        </div>
        {data.rows.map((r) => (
          <div key={r.user_id} className="ins-heat-row">
            <span className="ins-heat-name"><b dir="auto">{r.name}</b><small>{r.role}</small></span>
            {r.cells.map((v, i) => {
              const day = data.days[i]
              const on = picked?.user === r.user_id && picked?.day === day.date
              return (
                <button key={day.date} type="button"
                  className={`ins-hc l${cellLevel(v, data.max_cell)}${day.friday ? ' is-fri' : ''}${on ? ' is-on' : ''}`}
                  aria-label={`${r.name}, ${day.shamsi}: ${v} actions`} aria-pressed={on}
                  onClick={() => onPick(on ? null : { user: r.user_id, day: day.date })} />
              )
            })}
            <b className="n num">{fmt(r.total)}</b>
          </div>
        ))}
      </div>
    </section>
  )
}

function Feed({ picked }) {
  const { data, loading } = useInsights('/admin/activity/feed', { user_id: picked.row.user_id, day: picked.day.date })
  return (
    <>
      <h2 className="ins-h" dir="auto">{picked.row.name}<span className="ins-h-r">{picked.day.shamsi} · {fmt(picked.count)} actions</span></h2>
      {loading && !data && <p className="ins-note">Loading…</p>}
      {data && data.items.length === 0 && <p className="ins-empty">Nothing recorded that day.</p>}
      {data && data.items.length > 0 && (
        <ol className="ins-feed">
          {data.items.map((it) => (
            <li key={it.id} className={`is-${it.kind}`}>
              <span className="ins-muted num">{it.time}</span>
              <span>{it.action}</span>
              <span className="ins-muted" dir="auto">{it.record ?? ''}</span>
            </li>
          ))}
        </ol>
      )}
      {data?.truncated && <p className="ins-note">Showing the latest 200.</p>}
    </>
  )
}

function Quiet({ quiet }) {
  return (
    <>
      <h2 className="ins-h">Quiet users<span className="ins-h-r">no sign-in for 7 days or more</span></h2>
      {quiet.length === 0 ? <p className="ins-empty">Everyone has signed in this week.</p> : (
        <ul className="ins-quiet">
          {quiet.map((q) => (
            <li key={q.user_id}><b dir="auto">{q.name}</b><span className="ins-muted">{q.role}</span><span className="ins-muted">{sinceText(q.last_signin_days)}</span></li>
          ))}
        </ul>
      )}
    </>
  )
}
