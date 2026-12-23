import { useState } from 'react'
import api from '../../../api/client'
import { useAuth } from '../../../context/AuthContext'
import { FEATURE as F, can as may } from '../../../lib/access'
import { useReads } from '../../../lib/useReads'
import HistorySheet from '../kit/HistorySheet'
import { PageWait } from '../kit/AdminPage'
import { useAdmin } from '../kit/adminContext'
import { Link, Pick, SaveBar } from '../kit/parts'
import { plural } from '../kit/words'
import { FIX_TEAM, SPECIALITIES, choiceOf, roleChoices, roleText, rolesInOrder } from '../people/roles'
import AccessEditor from './AccessEditor'
import { NewRole, RoleSettings } from './RoleSheets'
import { RoleSeen } from './ViewAs'
import { KEEPS, changesOf } from './apps'
import { accessHistory } from './historyRows'

const people = (n) => plural(n, 'person', 'people')

/** What each role may open. Nothing changes for anyone until Save. */
export default function RoleAccess() {
  const { user, refreshAccess } = useAuth()
  const { say, fail } = useAdmin()
  const { data, error, reload } = useReads([{ url: '/admin/access/features' }, { url: '/admin/access/roles' }])
  const [at, setAt] = useState(null)
  const [draft, setDraft] = useState({})
  const [sheet, setSheet] = useState(null)
  const [busy, setBusy] = useState(false)
  if (!data) return <PageWait error={error} onRetry={reload} />

  const [catalogue, given] = data
  const canEdit = may(user, F.ACCESS, 'edit')
  const roles = rolesInOrder(given)
  const role = roles.find((r) => r.id === at) ?? roles[0]
  const choice = choiceOf(role.name)
  const inChoice = (c) => roles.filter((r) => choiceOf(r.name) === c)
  const changed = roles.map((r) => ({ role: r, to: changesOf(r.grants, draft[r.id] ?? {}) })).filter((c) => Object.keys(c.to).length)
  const count = changed.reduce((n, c) => n + Object.keys(c.to).length, 0)
  const again = () => Promise.all([reload(), refreshAccess()])

  const change = (next) => {
    const kept = KEEPS[role.name]?.some((key) => (next[key] ?? 'none') !== role.grants[key])
    if (kept) { say('Administrators always keep People and Access'); return }
    setDraft({ ...draft, [role.id]: next })
  }
  const put = async (list) => { for (const c of list) await api.put(`/admin/access/roles/${c.role.id}`, { grants: c.to }) }
  const save = async () => {
    const back = changed.map((c) => ({ role: c.role, to: Object.fromEntries(Object.keys(c.to).map((key) => [key, c.role.grants[key] ?? 'none'])) }))
    setBusy(true)
    try {
      await put(changed)
      setDraft({})
      say('Access is saved', async () => { await put(back); await again() })
    } catch (err) { fail(err) }
    await again()
    setBusy(false)
  }
  return (
    <>
      <section className="adm-card adm-roleaccess" aria-label="Access">
        <ul className="adm-rolelist" aria-label="Roles">
          {roleChoices(given).map(([key, name]) => (
            <li key={key}><button type="button" aria-pressed={choice === key} onClick={() => setAt(inChoice(key)[0].id)}><b>{name}</b><small>{people(inChoice(key).reduce((n, r) => n + r.user_count, 0))}</small></button></li>
          ))}
        </ul>
        <div className="adm-rolebody">
          <p className="adm-access-line">
            {choice === FIX_TEAM ? <Pick label="Speciality" value={role.id} options={inChoice(FIX_TEAM).map((r) => [r.id, SPECIALITIES[r.name]])} onChange={setAt} /> : <span>{role.description}</span>}
            <span className="adm-links">
              {canEdit && <Link onClick={() => setSheet('settings')}>Settings</Link>}
              <Link onClick={() => setSheet('seen')}>See as this role</Link>
              <Link onClick={() => setSheet('history')}>History</Link>
              {canEdit && <Link onClick={() => setSheet('new')}>New role</Link>}
            </span>
          </p>
          <AccessEditor catalogue={catalogue} can={draft[role.id] ?? role.grants} base={role.grants} onChange={change} disabled={!canEdit || busy} />
        </div>
      </section>
      {count > 0 && (
        <SaveBar onSave={save} onDiscard={() => setDraft({})} busy={busy}>
          <b>{plural(count, 'change')}</b> for {changed.map((c) => roleText(c.role.name)).join(', ')}. {people(changed.reduce((n, c) => n + c.role.user_count, 0))} will notice.
        </SaveBar>
      )}
      {sheet === 'settings' && <RoleSettings role={role} onSaved={again} onGone={async () => { setAt(null); await reload() }} onClose={() => setSheet(null)} />}
      {sheet === 'new' && <NewRole source={role} onMade={async (made) => { await reload(); setAt(made.id) }} onClose={() => setSheet(null)} />}
      {sheet === 'seen' && <RoleSeen role={role} name={roleText(role.name)} grants={draft[role.id] ?? role.grants} onClose={() => setSheet(null)} />}
      {sheet === 'history' && <HistorySheet title="Access changes" url="/admin/access/history" rows={accessHistory(catalogue)} onClose={() => setSheet(null)} />}
    </>
  )
}
