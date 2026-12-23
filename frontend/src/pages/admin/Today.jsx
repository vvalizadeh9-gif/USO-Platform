import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Glyph from '../../components/insights-kit/Glyph'
import { useAuth } from '../../context/AuthContext'
import { FEATURE as F, can } from '../../lib/access'
import { useReads } from '../../lib/useReads'
import { waitingKinds } from '../../shell/adminToday'
import { useShell } from '../../shell/shellContext'
import AdminPage, { PageWait } from './kit/AdminPage'
import { daysAgo, plural } from './kit/words'
import { ITEMS } from './today/items'

const WORDS = ['', 'One', 'Two', 'Three', 'Four', 'Five']
const FRESH_CPM_DAYS = 35
const titleFor = (n) => (n === 0 ? 'Nothing needs you' : `${WORDS[n]} ${n === 1 ? 'thing needs' : 'things need'} you`)

/** What is fine, so nobody has to look. */
function RunningWell({ user }) {
  const navigate = useNavigate()
  const reads = [
    can(user, F.SYSTEM_HEALTH) && { url: '/admin/system-health' },
    can(user, F.PROVINCE_ASSIGNMENTS) && { url: '/admin/province-assignments' },
  ].filter(Boolean)
  const { data } = useReads(reads)
  if (!data) return null
  const health = can(user, F.SYSTEM_HEALTH) ? data[0] : null
  const provinces = can(user, F.PROVINCE_ASSIGNMENTS) ? data.at(-1).regions.flatMap((r) => r.provinces) : []
  const cpmDays = health?.freshness.cpm ? daysAgo(health.freshness.cpm.at) : Infinity
  const well = [
    health?.summary.status === 'normal' && ['UEP and its database', '/admin/system'],
    cpmDays <= FRESH_CPM_DAYS && [cpmDays === 0 ? 'CPM data, from today' : `CPM data, ${plural(cpmDays, 'day')} old`, '/admin/data'],
    provinces.length > 0 && provinces.every((p) => p.coordinator_user_id) && ['Every province has a coordinator', '/admin/people?view=provinces'],
    health?.backups.state === 'ok' && ['Backup confirmed', '/admin/system'],
  ].filter(Boolean)
  if (!well.length) return null
  return (
    <section className="adm-well">
      <h3>Running well</h3>
      <ul>{well.map(([words, to]) => <li key={words}><button type="button" onClick={() => navigate(to)}><Glyph name="tick" size={18} />{words}</button></li>)}</ul>
    </section>
  )
}

/** One thing at a time: decide it here, and the next one slides in. */
export default function Today() {
  const { user } = useAuth()
  const { adminToday } = useShell()
  const { data, error, reload } = adminToday
  const [chosen, setChosen] = useState(null)
  if (!data) return <AdminPage title="Today"><PageWait error={error} onRetry={reload} /></AdminPage>
  const waiting = waitingKinds(data)
  const now = waiting.includes(chosen) ? chosen : waiting[0]
  const item = ITEMS[now]
  return (
    <AdminPage title={titleFor(waiting.length)}>
      <div className="adm-place adm-today">
        <section className="adm-card adm-focus" aria-live="polite">
          {item
            ? <div key={now} className="adm-slide"><span className="adm-tile"><Glyph name={item.icon} size={28} /></span><item.View data={data} reload={reload} /></div>
            : <div className="adm-slide adm-calm"><span className="adm-tile is-good"><Glyph name="tick" size={32} /></span><h2>You’re done</h2><p>UEP will put the next thing here.</p></div>}
        </section>
        <div className="adm-side">
          {waiting.length > 0 && (
            <nav aria-label="Waiting for you" className="adm-queue">
              {waiting.map((kind) => <button key={kind} type="button" aria-current={kind === now || undefined} onClick={() => setChosen(kind)}><Glyph name={ITEMS[kind].icon} size={20} />{ITEMS[kind].short(data)}</button>)}
            </nav>
          )}
          <RunningWell user={user} />
        </div>
      </div>
    </AdminPage>
  )
}
