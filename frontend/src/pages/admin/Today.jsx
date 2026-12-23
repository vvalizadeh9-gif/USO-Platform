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

const FRESH_CPM_DAYS = 35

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

/** Everything that waits, in one list, with the answer in each row. */
export default function Today() {
  const { user } = useAuth()
  const { adminToday } = useShell()
  const { data, error, reload } = adminToday
  const [chosen, setChosen] = useState(null)
  if (!data) return <AdminPage title="Today"><PageWait error={error} onRetry={reload} /></AdminPage>
  const waiting = waitingKinds(data)
  return (
    <AdminPage title="Today">
      <div className="adm-place">
        {waiting.length > 0
          ? <ul className="adm-card adm-todos" aria-label="Waiting for you">{waiting.map((kind) => { const Item = ITEMS[kind]; return <Item key={kind} data={data} reload={reload} open={chosen === kind || waiting.length === 1} onOpen={() => setChosen(kind)} /> })}</ul>
          : <section className="adm-card adm-calm"><span className="adm-tile is-good"><Glyph name="tick" size={28} /></span><h2>Nothing needs you</h2><p>UEP will put the next thing here.</p></section>}
        <RunningWell user={user} />
      </div>
    </AdminPage>
  )
}
