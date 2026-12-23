import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../../api/client'
import Glyph from '../../components/insights-kit/Glyph'
import CountUp from '../../components/work-kit/CountUp'
import { useAuth } from '../../context/AuthContext'
import { FEATURE as F, can } from '../../lib/access'
import { useReads } from '../../lib/useReads'
import AdminPage, { PageWait } from './kit/AdminPage'
import { useAdmin } from './kit/adminContext'
import { Face, Find, Go, Line, Quiet, Sheet, Switch } from './kit/parts'
import { MAP_BOX, PROVINCES, provinceOf } from './kit/provinces'
import { plural } from './kit/words'
import { PEOPLE } from './people/usePeople'

const API = '/admin/contractors'
const JOBS = [['hc', 'Health check', 'pulse'], ['dt', 'Drive test', 'car'], ['acceptance', 'Acceptance', 'approved'], ['plan', 'Monthly plan', 'calendar']]
const EVERY = (on) => Object.fromEntries(JOBS.map(([job]) => [job, on]))
const LONGEST_NAME = 150

const sitesOf = (firm) => firm.sites.reduce((n, s) => n + s.sites, 0)
const isShown = (firm) => JOBS.some(([job]) => firm.jobs[job])

function FirmTable({ firms, at, onPick, onOver, onTurn, canEdit }) {
  return (
    <section className="adm-card adm-firmlist" aria-label="Contractors">
      <header><h2>Shown when you assign</h2><p>Off means the name is not in the list. Open work and history stay.</p></header>
      <div className="adm-scrollx">
        <table>
          <thead><tr><th scope="col">Contractor</th>{JOBS.map(([job, name, icon]) => <th key={job} scope="col"><Glyph name={icon} size={20} />{name}</th>)}<th scope="col">All</th></tr></thead>
          <tbody>
            {firms.map((f) => {
              const every = JOBS.every(([job]) => f.jobs[job])
              return (
                <tr key={f.id} className={isShown(f) ? '' : 'is-off'} onPointerEnter={() => onOver(f)} onPointerLeave={() => onOver(null)}>
                  <th scope="row"><button type="button" aria-pressed={at === f.id} onClick={() => onPick(at === f.id ? null : f.id)}>{f.name}<small>{isShown(f) ? plural(sitesOf(f), 'site') : 'Hidden'}</small></button></th>
                  {JOBS.map(([job, name]) => {
                    const on = f.jobs[job]
                    return <td key={job}><button type="button" className="adm-check" role="checkbox" aria-checked={on} aria-label={`${f.name} in ${name}`} disabled={!canEdit} onClick={() => onTurn(f, { [job]: !on }, `${f.name} is ${on ? 'hidden' : 'shown'} in ${name.toLowerCase()}`)}><Glyph name="tick" size={18} /></button></td>
                  })}
                  <td><Switch label={`${f.name} everywhere`} on={every} disabled={!canEdit} onChange={() => onTurn(f, EVERY(!every), `${f.name} is ${every ? 'hidden' : 'shown'} everywhere`)} /></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {!firms.length && <p className="adm-hint">No contractor fits.</p>}
    </section>
  )
}

/** Where one contractor works, or all of them, from the sites in CPM. */
function FirmMap({ firms, firm, over, onAll }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const everyone = useReads(can(user, F.USERS) ? [PEOPLE] : []).data?.[0] ?? []
  const sites = {}
  for (const f of firm ? [firm] : firms) for (const s of f.sites) sites[s.province] = (sites[s.province] ?? 0) + s.sites
  const known = Object.entries(sites).filter(([name]) => provinceOf(name))
  const most = Math.max(...known.map(([, n]) => n), 1)
  const total = Object.values(sites).reduce((a, b) => a + b, 0)
  const people = firm ? everyone.filter((p) => p.contractor_id === firm.id && p.status !== 'Inactive') : []
  return (
    <section className="adm-card adm-firmmap" aria-label="Where they work">
      <header><div><h2>{firm ? firm.name : 'Where they work'}</h2><p>{firm?.source === 'manual' ? 'Added by hand' : 'Read from CPM'}</p></div><strong><CountUp value={total} /><small>{total === 1 ? 'site' : 'sites'}</small></strong></header>
      <svg viewBox={MAP_BOX} role="img" aria-label={known.map(([name, n]) => `${name} ${n}`).join(', ') || 'No sites yet'}>
        {PROVINCES.map((p) => <path key={p.name} d={p.path} className={sites[p.name] ? 'is-on' : ''} style={sites[p.name] ? { fillOpacity: .35 + .65 * (sites[p.name] / most) } : undefined}><title>{`${p.name}: ${plural(sites[p.name] ?? 0, 'site')}`}</title></path>)}
        {!firm && over?.sites.map((s) => provinceOf(s.province) && <path key={s.province} d={provinceOf(s.province).path} className="is-edge" />)}
        {known.map(([name, n]) => <text key={name} x={provinceOf(name).at[0]} y={provinceOf(name).at[1] + 12}>{n}</text>)}
      </svg>
      <footer>
        {!firm && <p className="adm-hint">Press a contractor to see only its provinces.</p>}
        {people.map((p) => <button key={p.id} type="button" className="adm-person" onClick={() => navigate(`/admin/people/${p.id}`)}><Face name={p.full_name} size="is-small" />{p.full_name}</button>)}
        {firm && can(user, F.USERS, 'edit') && <Quiet onClick={() => navigate(`/admin/people/new?firm=${firm.id}`)}><Glyph name="plus" size={18} />Add a person here</Quiet>}
        {firm && <Quiet onClick={onAll}>Show all</Quiet>}
      </footer>
    </section>
  )
}

/** Contractors come with the CPM file; this is for one that is not in it yet. */
function NewFirm({ firms, onAdded, onClose }) {
  const { say, fail } = useAdmin()
  const [name, setName] = useState('')
  const [jobs, setJobs] = useState(EVERY(true))
  const [busy, setBusy] = useState(false)
  const clean = name.trim().replace(/\s+/g, ' ')
  const twin = firms.some((f) => f.name.toLowerCase() === clean.toLowerCase())
  const add = async () => {
    setBusy(true)
    try { await api.post(API, { name: clean, jobs }); say(`${clean} is added`); await onAdded(); onClose() } catch (err) { fail(err); setBusy(false) }
  }
  return (
    <Sheet label="Add a contractor" onClose={onClose} foot={<><Go disabled={!clean || twin || busy} onClick={add}>Add contractor</Go><Quiet onClick={onClose}>Cancel</Quiet>{twin && <span className="adm-hint">UEP already has this contractor</span>}</>}>
      <h2 className="adm-huge">Add a contractor</h2>
      <p className="adm-say">Contractors in the CPM file are here already. Add one only if it is not in the file yet. UEP fills its provinces from its sites.</p>
      <Line big label="Company name, as written in CPM" value={name} onChange={setName} maxLength={LONGEST_NAME} />
      <h3>Shown in</h3>
      <div className="adm-chips">{JOBS.map(([job, label]) => <button key={job} type="button" aria-pressed={jobs[job]} onClick={() => setJobs({ ...jobs, [job]: !jobs[job] })}>{label}</button>)}</div>
    </Sheet>
  )
}

/** Admin > Contractors: who can be picked in UEP, job by job, and where each one works. */
export default function Contractors() {
  const { user } = useAuth()
  const { say, fail } = useAdmin()
  const { data, error, reload } = useReads([{ url: API }])
  const [at, setAt] = useState(null)
  const [over, setOver] = useState(null)
  const [find, setFind] = useState('')
  const [adding, setAdding] = useState(false)
  const canEdit = can(user, F.CONTRACTORS, 'edit')
  const firms = data?.[0]
  const typed = find.trim().toLowerCase()
  const shown = firms?.filter((f) => `${f.name} ${f.sites.map((s) => s.province).join(' ')}`.toLowerCase().includes(typed))
  const turn = async (firm, jobs, said) => {
    const was = Object.fromEntries(Object.keys(jobs).map((job) => [job, firm.jobs[job]]))
    const put = (next) => api.patch(`${API}/${firm.id}`, { jobs: next })
    try { await put(jobs); say(said, async () => { await put(was); await reload() }) } catch (err) { fail(err) }
    await reload()
  }
  const filters = <><Find band label="Find a contractor" placeholder="Name or province" value={find} onChange={setFind} />{canEdit && <Go onClick={() => setAdding(true)}><Glyph name="plus" size={18} />Add a contractor</Go>}</>
  return (
    <AdminPage title="Contractors" filters={filters}>
      <div className="adm-place">
        {!firms ? <PageWait error={error} onRetry={reload} /> : (
          <div className="adm-firmpage">
            <FirmTable firms={shown} at={at} onPick={setAt} onOver={setOver} onTurn={turn} canEdit={canEdit} />
            <FirmMap firms={shown} firm={firms.find((f) => f.id === at)} over={over} onAll={() => setAt(null)} />
          </div>
        )}
      </div>
      {adding && <NewFirm firms={firms} onAdded={reload} onClose={() => setAdding(false)} />}
    </AdminPage>
  )
}
