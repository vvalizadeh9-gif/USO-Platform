import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import api from '../../../api/client'
import Glyph from '../../../components/insights-kit/Glyph'
import WordSwitch from '../../../components/insights-kit/WordSwitch'
import { useAuth } from '../../../context/AuthContext'
import { FEATURE as F, can } from '../../../lib/access'
import { useReads } from '../../../lib/useReads'
import HistorySheet from '../kit/HistorySheet'
import { PageWait } from '../kit/AdminPage'
import { useAdmin } from '../kit/adminContext'
import { Face, Link } from '../kit/parts'
import { PROVINCES, englishName } from '../kit/provinces'
import { plural } from '../kit/words'
import Land from './Land'
import ManagersView from './ManagersView'

const API = '/admin/province-assignments'
const KEEPERS = [{ value: 'coordinators', label: 'Coordinators' }, { value: 'managers', label: 'Regional managers' }]

const historyRows = (canEdit) => (changes) => changes.map((c) => ({
  key: c.change_id, at: c.at, who: c.by,
  did: c.changes.map((line) => `${line.old === line.new ? 'kept' : 'gave'} ${line.names.join(', ')} ${line.old === line.new ? 'with' : 'to'} ${line.new ?? 'nobody'}`).join('; '),
  undo: canEdit ? () => api.post(`${API}/revert/${c.change_id}`) : undefined,
}))

/** Which coordinator has which province: pick a person, then press provinces. */
function CoordinatorsView({ switcher }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const { say, fail } = useAdmin()
  const { data, error, reload } = useReads([{ url: API }])
  const [who, setWho] = useState(null)
  const [history, setHistory] = useState(false)
  if (!data) return <PageWait error={error} onRetry={reload} />

  const canEdit = can(user, F.PROVINCE_ASSIGNMENTS, 'edit')
  const team = data[0].coordinators
  const rows = Object.fromEntries(data[0].regions.flatMap((r) => r.provinces).map((p) => [englishName(p.fa), p]))
  const me = team.find((p) => p.user_id === who) ?? team[0]
  const keeperOf = (name) => team.find((p) => p.user_id === rows[name]?.coordinator_user_id)
  const free = PROVINCES.map((p) => p.name).filter((name) => rows[name] && !keeperOf(name))
  const first = (p) => p.name.split(' ')[0]

  const give = async (name) => {
    const row = rows[name]
    if (!canEdit || !me || !row) return
    if (row.coordinator_user_id === me.user_id) { say(`${name} is already with ${first(me)}. Pick another person to move it.`); return }
    try {
      const { data: saved } = await api.put(API, { changes: [{ province_id: row.id, coordinator_user_id: me.user_id, expected_coordinator_user_id: row.coordinator_user_id }] })
      say(`${name} now belongs to ${first(me)}`, async () => { await api.post(`${API}/revert/${saved.change_id}`); await reload() })
    } catch (err) { fail(err) }
    await reload()
  }
  const shade = (name) => {
    const keeper = keeperOf(name)
    if (!keeper) return 'none'
    return keeper === me ? 'me' : team.indexOf(keeper) % 3
  }
  return (
    <section className="adm-card adm-map" aria-label="Provinces">
      <Land shade={shade} says={(name) => keeperOf(name)?.name ?? 'Nobody yet'} does={() => `Press to give to ${first(me)}`} onPress={canEdit && me ? give : undefined} />
      <div className="adm-keepers">
        {switcher ?? <h2>{canEdit ? 'Give provinces to' : 'Coordinators'}</h2>}
        <ul>{team.map((p) => (
          <li key={p.user_id}><button type="button" aria-pressed={me === p} onClick={() => setWho(p.user_id)}><Face name={p.name} /><span><b>{p.name}</b><small>{plural(p.provinces, 'province')}</small></span></button></li>
        ))}</ul>
        {team.length === 0 && <p className="adm-hint">No coordinator yet. Add one in People first.</p>}
        {canEdit && team.length > 0 && <p className="adm-hint">Pick a person, then press provinces on the map. A province has one coordinator.</p>}
        {free.length > 0 && <p className="adm-warn"><Glyph name="warning" size={20} />Nobody has {free.length > 2 ? `${free.length} provinces` : free.join(' and ')}</p>}
        <p className="adm-links">
          {me && can(user, F.USERS) && <Link onClick={() => navigate(`/admin/people/${me.user_id}`)}>Open {me.name}</Link>}
          <Link onClick={() => setHistory(true)}>History</Link>
        </p>
      </div>
      {history && <HistorySheet title="Province changes" url={`${API}/history`} rows={historyRows(canEdit)} onUndone={reload} onClose={() => setHistory(false)} />}
    </section>
  )
}

/** Who has each province: its coordinator, and for a PM its regional manager too. */
export default function ProvincesView() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  if (!can(user, F.KPI_MAPPING)) return <CoordinatorsView />
  const by = params.get('by') === 'managers' ? 'managers' : 'coordinators'
  const switcher = <WordSwitch small label="Whose provinces" options={KEEPERS} value={by} onChange={(next) => setParams({ view: 'provinces', ...(next === 'managers' && { by: next }) })} />
  return by === 'managers' ? <ManagersView switcher={switcher} /> : <CoordinatorsView switcher={switcher} />
}
