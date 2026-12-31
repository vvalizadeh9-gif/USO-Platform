// Admin › User activity (UEP-48): who signed in and what they did, day by day.
// PM and Viewer only. Read from the audit log: an action is any audit row
// with a user (not the session rows); a sign-in is LOGIN_SUCCESS. The range
// (Today, 7 days, 30 days, Custom up to 92 days) lives in the URL.
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import CountUp from '../../../components/insights/CountUp'
import { useInsights } from '../../../components/insights/useInsights'
import InsightsCard from '../../../components/insights-kit/InsightsCard'
import InsightsPage from '../../../components/insights-kit/InsightsPage'
import { InsightsFailed } from '../../../components/insights-kit/PageStates'
import SelectField from '../../../components/insights-kit/SelectField'
import WordSwitch from '../../../components/insights-kit/WordSwitch'
import { formatNumber } from '../../../lib/numbers'
import { roleLabel } from '../../../lib/roles'
import Heatmap from './Heatmap'
import { RANGES, customRangeError, rangeQuery, selectedCell, sinceText } from './model'
import '../../../styles/user-activity.css'

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran' }).format(new Date())
const WORDS = RANGES.map(({ id, label }) => ({ value: id, label }))

export default function ActivityPage() {
  const [params, setParams] = useSearchParams()
  const [cell, setCell] = useState(null)
  const [names, setNames] = useState(false)
  const set = (changes) => {
    const p = new URLSearchParams(params)
    Object.entries(changes).forEach(([k, v]) => (v ? p.set(k, v) : p.delete(k)))
    setParams(p, { replace: true })
  }
  const [from, to, role, user] = ['from', 'to', 'role', 'user'].map((key) => params.get(key) || '')
  const range = params.get('range') || '7'
  const problem = range === 'custom' ? customRangeError(from, to, today()) : null
  const { data, error, retry } = useInsights(problem ? null : '/admin/activity/summary', rangeQuery({ range, from, to, role, user }))
  const picked = selectedCell(data, cell)

  return (
    <InsightsPage title="User activity" className="ua-page"
      switcher={<WordSwitch label="Range" options={WORDS} value={range} onChange={(value) => set({ range: value })} />}
      filters={(
        <>
          {range === 'custom' && <DayRange from={from} to={to} onChange={set} />}
          {data && (
            <>
              <SelectField label="Role" grow value={role} changed={Boolean(role)} onChange={(v) => set({ role: v, user: null })}
                options={[{ value: '', label: 'All roles' }, ...data.roles.map((r) => ({ value: r, label: roleLabel(r) }))]} />
              <SelectField label="User" grow value={user} changed={Boolean(user)} onChange={(v) => set({ user: v })}
                options={[{ value: '', label: 'All users' }, ...data.rows.map((r) => ({ value: String(r.user_id), label: r.name }))]} />
            </>
          )}
        </>
      )}>
      {problem && <p className="ik-card ua-say" role="alert">{problem}</p>}
      {!problem && !data && (error ? <InsightsFailed onRetry={retry} what="User activity" /> : <Bones />)}
      {!problem && data && (
        <>
          <Totals tiles={data.tiles} open={names && !picked} onNames={() => { setNames(!(names && !picked)); setCell(null) }} />
          <div className={`ua-board${picked || names ? '' : ' is-whole'}`}>
            <InsightsCard area="days" title="Actions per user, per day" sub="Choose a day to see what they did">
              <Heatmap data={data} picked={cell} onPick={setCell} />
            </InsightsCard>
            {picked ? <Feed picked={picked} /> : names && <Quiet quiet={data.quiet} />}
          </div>
        </>
      )}
    </InsightsPage>
  )
}

function DayRange({ from, to, onChange }) {
  return (
    <span className="ua-range">
      <input type="date" aria-label="From" value={from} max={to || today()} onChange={(e) => onChange({ from: e.target.value })} />
      <span>to</span>
      <input type="date" aria-label="To" value={to} min={from || undefined} max={today()} onChange={(e) => onChange({ to: e.target.value })} />
    </span>
  )
}

function Bones() {
  const bones = (area) => <div key={area} className={`ik-card ik-bones is-${area}`}><i /><i /></div>
  return (
    <>
      {bones('totals')}
      <div className="ua-board">{['days', 'side'].map(bones)}</div>
      <p className="sr-only" role="status">Loading User activity</p>
    </>
  )
}

/** The four totals of the range, in one line. */
function Totals({ tiles, open, onNames }) {
  const items = [
    ['Active users', tiles.active_users, `of ${formatNumber(tiles.accounts)}`],
    ['Actions', tiles.actions, `${formatNumber(tiles.actions_per_day)} a day`],
    ['Sign-ins', tiles.signins],
    ['Inactive users', tiles.quiet_users, 'no sign-in for 7 days'],
  ]
  return (
    <dl className="ik-card ua-totals">
      {items.map(([label, value, note]) => <div key={label}><dt>{label}</dt><dd><b><CountUp value={value} /></b>{label === 'Inactive users' ? <button type="button" className="ua-names" aria-expanded={open} onClick={onNames}>{open ? 'Hide names' : 'Show names'}</button> : note && <span>{note}</span>}</dd></div>)}
    </dl>
  )
}

/** What one person did on one day. */
function Feed({ picked }) {
  const { data } = useInsights('/admin/activity/feed', { user_id: picked.row.user_id, day: picked.day.date })
  return (
    <InsightsCard area="side" title={<bdi>{picked.row.name}</bdi>} sub={`${picked.day.shamsi}, ${formatNumber(picked.count)} ${picked.count === 1 ? 'action' : 'actions'}`}>
      {!data && <p className="ik-quiet" role="status">Loading</p>}
      {data?.items.length === 0 && <p className="ik-quiet">Nothing recorded that day.</p>}
      {data?.items.length > 0 && (
        <ol className="ua-list" tabIndex={0} aria-label="What they did">
          {data.items.map((item) => (
            <li key={item.id}>
              <time>{item.time}</time>
              <span>{item.action}{item.kind === 'export' && <small>Export</small>}{item.record && <small><bdi>{item.record}</bdi></small>}</span>
            </li>
          ))}
        </ol>
      )}
      {data?.truncated && <p className="ik-quiet">The latest 200 are shown.</p>}
    </InsightsCard>
  )
}

function Quiet({ quiet }) {
  return (
    <InsightsCard area="side" title="Inactive users" sub="No sign-in for 7 days or more">
      {quiet.length === 0 ? <p className="ik-quiet">Everyone has signed in this week.</p> : (
        <ul className="ua-list" tabIndex={0} aria-label="Inactive users">
          {quiet.map((person) => <li key={person.user_id}><span><b><bdi>{person.name}</bdi></b><small>{roleLabel(person.role)}</small><small>{sinceText(person.last_signin_days)}</small></span></li>)}
        </ul>
      )}
    </InsightsCard>
  )
}
