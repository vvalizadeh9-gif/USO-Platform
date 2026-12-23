import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../../../api/client'
import Glyph from '../../../components/insights-kit/Glyph'
import { useAuth } from '../../../context/AuthContext'
import { FEATURE as F, can } from '../../../lib/access'
import { useReads } from '../../../lib/useReads'
import HistorySheet from '../kit/HistorySheet'
import { PageWait } from '../kit/AdminPage'
import { useAdmin } from '../kit/adminContext'
import { Face, Link, Quiet } from '../kit/parts'
import { MAP_BOX, PROVINCES, englishName, provinceOf } from '../kit/provinces'
import { plural } from '../kit/words'

const API = '/admin/province-assignments'
/** The provinces with room for their name on the map. */
const ROOMY = ['Semnan', 'Isfahan', 'Yazd', 'Fars', 'Kerman', 'Hormozgan', 'Razavi Khorasan', 'South Khorasan', 'Khuzestan', 'Mazandaran', 'Sistan & Baluchestan']
const LONG = 7

const historyRows = (canEdit) => (changes) => changes.map((c) => ({
  key: c.change_id, at: c.at, who: c.by,
  did: c.changes.map((line) => `${line.old === line.new ? 'kept' : 'gave'} ${line.names.join(', ')} ${line.old === line.new ? 'with' : 'to'} ${line.new ?? 'nobody'}`).join('; '),
  undo: canEdit ? () => api.post(`${API}/revert/${c.change_id}`) : undefined,
}))

function MapName({ name }) {
  const { at } = provinceOf(name)
  const words = name.split(/(?<=&) | (?=Khorasan)/)
  return (
    <text className={name.length > LONG ? 'is-long' : ''} x={at[0]} y={at[1]}>
      {words.map((word, i) => <tspan key={word} x={at[0]} dy={i ? 28 : words.length > 1 ? -6 : 8}>{word}</tspan>)}
    </text>
  )
}

/** Which coordinator has which province: pick a person, then press provinces. */
export default function ProvincesView() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const { say, fail } = useAdmin()
  const { data, error, reload } = useReads([{ url: API }])
  const [who, setWho] = useState(null)
  const [over, setOver] = useState('')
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
  const press = (name) => (canEdit && me ? {
    role: 'button', 'aria-label': `${name}, ${keeperOf(name)?.name ?? 'nobody yet'}. Press to give to ${first(me)}`,
    onClick: () => give(name), onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); give(name) } },
  } : { role: 'img', 'aria-label': `${name}, ${keeperOf(name)?.name ?? 'nobody yet'}` })
  const shade = (name) => {
    const keeper = keeperOf(name)
    if (!keeper) return 'none'
    return keeper === me ? 'me' : team.indexOf(keeper) % 3
  }
  return (
    <section className="adm-card adm-map" aria-label="Provinces">
      <div className="adm-land">
        <svg viewBox={MAP_BOX} role="group" aria-label="The provinces">
          {PROVINCES.map((p) => (
            <path key={p.name} d={p.path} tabIndex={0} data-keeper={shade(p.name)} {...press(p.name)}
              onPointerEnter={() => setOver(p.name)} onPointerLeave={() => setOver('')} onFocus={() => setOver(p.name)} onBlur={() => setOver('')} />
          ))}
          {over && <path d={provinceOf(over).path} className="adm-edge" />}
          {ROOMY.map((name) => <MapName key={name} name={name} />)}
        </svg>
        <p className="adm-land-say" aria-live="polite">{over ? <><b>{over}</b><span>{keeperOf(over)?.name ?? 'Nobody yet'}</span></> : <span>Hold the pointer over a province</span>}</p>
      </div>
      <div className="adm-keepers">
        <h2>{canEdit ? 'Give provinces to' : 'Coordinators'}</h2>
        <ul>{team.map((p) => (
          <li key={p.user_id}><button type="button" aria-pressed={me === p} onClick={() => setWho(p.user_id)}><Face name={p.name} /><span><b>{p.name}</b><small>{plural(p.provinces, 'province')}</small></span></button></li>
        ))}</ul>
        {team.length === 0 && <p className="adm-hint">No coordinator yet. Add one in People first.</p>}
        {canEdit && team.length > 0 && <p className="adm-hint">Pick a person, then press provinces on the map. A province has one coordinator.</p>}
        {free.length > 0 && <p className="adm-warn"><Glyph name="warning" size={20} />Nobody has {free.length > 2 ? `${free.length} provinces` : free.join(' and ')}</p>}
        {me && can(user, F.USERS) && <Quiet onClick={() => navigate(`/admin/people/${me.user_id}`)}>Open {me.name}</Quiet>}
        <p className="adm-links">
          <Link onClick={() => setHistory(true)}>History</Link>
          {can(user, F.KPI_MAPPING) && <Link onClick={() => navigate('/admin/province-owners')}>Province owners</Link>}
        </p>
      </div>
      {history && <HistorySheet title="Province changes" url={`${API}/history`} rows={historyRows(canEdit)} onUndone={reload} onClose={() => setHistory(false)} />}
    </section>
  )
}
