import { useState } from 'react'
import api from '../../api/client'
import Glyph from '../../components/insights-kit/Glyph'
import CountUp from '../../components/work-kit/CountUp'
import { useAuth } from '../../context/AuthContext'
import { FEATURE as F, can } from '../../lib/access'
import { useReads } from '../../lib/useReads'
import AdminPage, { PageWait } from './kit/AdminPage'
import { useAdmin } from './kit/adminContext'
import { Go, NameInPlace, Pick, Quiet, Stepper, Switch } from './kit/parts'
import { Ring } from './kit/pictures'
import { plural } from './kit/words'
import { SPECIALITIES, roleText } from './people/roles'

const API = '/admin/problem-categories'
const LONGEST_NAME = 100
/** The first five categories have a picture of their own; the rest share one. */
const ICONS = [[/power/i, 'pulse'], [/project/i, 'buildings'], [/huawei|clean/i, 'checks'], [/nwg|rnd|plan/i, 'mast'], [/transmission|link/i, 'link']]
const iconOf = (name) => ICONS.find(([word]) => word.test(name))?.[1] ?? 'tools'
/** A ring is full at this many open fixes, and warns from half. */
const FULL = 10

function Category({ c, teams, canEdit, canTime, onEdit, onDays }) {
  const { say } = useAdmin()
  const turn = (active) => {
    if (!active && c.open_fixes) { say(`${c.name} has ${plural(c.open_fixes, 'open fix', 'open fixes')}. Close them first.`); return }
    onEdit(c, { active }, active ? `${c.name} is in use` : `${c.name} is off`)
  }
  return (
    <li className={`adm-card${c.active ? '' : ' is-off'}`}>
      <header><span className="adm-tile"><Glyph name={iconOf(c.name)} size={26} /></span><Switch label={`${c.name} in use`} on={c.active} disabled={!canEdit} onChange={turn} /></header>
      <NameInPlace label="Name of the problem" value={c.name} disabled={!canEdit} max={LONGEST_NAME} onSave={(name) => onEdit(c, { name }, `Now called ${name}`)} />
      <div className="adm-cat-body">
        <Ring share={c.open_fixes / FULL} tone={c.open_fixes >= FULL / 2 ? 'is-high' : ''}><b><CountUp value={c.open_fixes} /></b><small>open</small></Ring>
        <p><small>Repaired by</small><Pick label="Repaired by" value={c.owner_role_id} options={teams} disabled={!canEdit} onChange={(id) => onEdit(c, { owner_role_id: id }, `${teams.find(([key]) => key === id)[1]} repairs ${c.name}`)} /><small>{plural(c.total_fixes, 'fix', 'fixes')} so far</small></p>
      </div>
      <footer><span>Time to repair</span><Stepper label={`Time to repair ${c.name}`} value={c.sla_days} disabled={!canTime || !c.active} onChange={(days) => onDays(c, days)} /></footer>
    </li>
  )
}

function NewCategory({ teams, onAdd }) {
  const [fresh, setFresh] = useState(null)
  if (!fresh) return <button type="button" className="adm-pcard is-new" onClick={() => setFresh({ name: '', team: null })}><span className="adm-face is-big"><Glyph name="plus" size={28} /></span><b>Add a problem category</b></button>
  const add = async (e) => {
    e.preventDefault()
    if (await onAdd({ name: fresh.name.trim(), owner_role_id: fresh.team })) setFresh(null)
  }
  return (
    <form className="adm-card adm-newcat" onSubmit={add}>
      <h2>New problem</h2>
      <input autoFocus aria-label="Name" placeholder="Name" value={fresh.name} maxLength={LONGEST_NAME} onChange={(e) => setFresh({ ...fresh, name: e.target.value })} />
      <p>Repaired by <Pick label="Repaired by" value={fresh.team} options={teams} onChange={(team) => setFresh({ ...fresh, team })} /></p>
      <div className="adm-acts"><Go type="submit" disabled={!fresh.name.trim() || !fresh.team}>Add</Go><Quiet onClick={() => setFresh(null)}>Cancel</Quiet></div>
    </form>
  )
}

/** Admin > Problem categories: what a health check can find, who repairs it, and how fast. */
export default function ProblemCategories() {
  const { user } = useAuth()
  const { say, fail } = useAdmin()
  const { data, error, reload } = useReads([{ url: API }, { url: '/reference/roles' }])
  const canEdit = can(user, F.PROBLEM_CATEGORIES, 'edit')
  const run = async (work, said, undo) => {
    let worked = true
    try { await work(); say(said, undo && (async () => { await undo(); await reload() })) } catch (err) { fail(err); worked = false }
    await reload()
    return worked
  }
  const edit = (c, change, said) => {
    const was = Object.fromEntries(Object.keys(change).map((key) => [key, c[key]]))
    return run(() => api.patch(`${API}/${c.id}`, change), said, () => api.patch(`${API}/${c.id}`, was))
  }
  // The days are one SLA with the others (Admin > SLA).
  const setDays = (c, days) => {
    const put = (to, from) => api.put('/admin/sla-policies', { changes: [{ step_key: `remediation:${c.id}`, days: to, expected_days: from }] })
    return run(() => put(days, c.sla_days), `${c.name}: ${plural(days, 'day')}`, () => put(c.sla_days, days))
  }
  if (!data) return <AdminPage title="Problem categories"><PageWait error={error} onRetry={reload} /></AdminPage>
  const [categories, roles] = data
  const teams = roles.filter((r) => r.is_category_owner).map((r) => [r.id, SPECIALITIES[r.name] ?? roleText(r.name)])
  return (
    <AdminPage title="Problem categories">
      <div className="adm-place">
        <ul className="adm-cats">
          {categories.map((c) => <Category key={c.id} c={c} teams={teams} canEdit={canEdit} canTime={canEdit && can(user, F.SLA_POLICIES, 'edit')} onEdit={edit} onDays={setDays} />)}
          {canEdit && <li key="new"><NewCategory teams={teams} onAdd={(body) => run(() => api.post(API, body), `${body.name} is added`)} /></li>}
        </ul>
      </div>
    </AdminPage>
  )
}
