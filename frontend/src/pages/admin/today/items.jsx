import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../../../api/client'
import { useReads } from '../../../lib/useReads'
import { PageWait } from '../kit/AdminPage'
import { useAdmin } from '../kit/adminContext'
import { ChangeList, Either, Face, Go, Quiet } from '../kit/parts'
import { Nights } from '../kit/pictures'
import { momentText, plural, seenText } from '../kit/words'
import { changeRow, decisionOf, takeWords } from '../data/changes'
import { MIN_PASSWORD, newPassword } from '../people/newPassword'
import PasswordField from '../people/PasswordField'
import { roleText } from '../people/roles'
import { PEOPLE } from '../people/usePeople'

/** Does the work, says it, and reads Today again. */
function useDone(reload) {
  const { say, fail } = useAdmin()
  const [busy, setBusy] = useState(false)
  const run = async (work, said) => {
    setBusy(true)
    try { await work(); say(said) } catch (err) { fail(err) }
    await reload()
    setBusy(false)
  }
  return [busy, run]
}

/** Someone said on the sign-in page that they cannot get in. */
function CannotSignIn({ reload }) {
  const navigate = useNavigate()
  const { data, error, reload: again } = useReads([{ url: '/admin/password-reset-requests' }, PEOPLE])
  const [password, setPassword] = useState(null)
  const [busy, run] = useDone(async () => { await Promise.all([again(), reload()]); setPassword(null) })
  const request = data?.[0].at(-1)
  if (!request) return data ? null : <PageWait error={error} onRetry={again} />
  const person = data[1].find((p) => p.id === request.user_id)
  const name = person?.full_name ?? request.submitted_identifier
  const first = person?.first_name ?? name
  const dismiss = () => run(() => api.post(`/admin/password-reset-requests/${request.id}/dismiss`, { reason: 'Closed on Admin Today' }), 'Request closed')
  if (!person) return (
    <>
      <h2>“{name}” can’t sign in</h2>
      <p>Someone asked for a new password {momentText(request.requested_at)}, but nobody in UEP has this name.</p>
      <div className="adm-acts"><Go disabled={busy} onClick={dismiss}>Close it</Go><Quiet onClick={() => navigate('/admin/people/new')}>Add a person</Quiet></div>
    </>
  )
  if (password !== null) return (
    <>
      <h2>Read this to {first}</h2>
      <p>Generated, or type your own. {first} chooses a new one after signing in.</p>
      <div className="adm-narrow"><PasswordField value={password} onChange={setPassword} /></div>
      <div className="adm-acts"><Go disabled={busy || password.length < MIN_PASSWORD} onClick={() => run(() => api.post(`/admin/users/${person.id}/reset-password`, { password }), `${first} can sign in again`)}>{first} has it</Go><Quiet onClick={() => setPassword(null)}>Back</Quiet></div>
    </>
  )
  return (
    <>
      <h2>{name} can’t sign in</h2>
      <p>They asked {momentText(request.requested_at)}. Check that it is really {first} before you help.</p>
      <button type="button" className="adm-person" onClick={() => navigate(`/admin/people/${person.id}`)}><Face name={name} /><span><b>{name}</b><small>{roleText(person.role.name)}, last here: {seenText(person.last_login_at).toLowerCase()}</small></span></button>
      <div className="adm-acts"><Go onClick={() => setPassword(newPassword())}>Give a new password</Go><Quiet disabled={busy} onClick={dismiss}>It isn’t {first}</Quiet></div>
    </>
  )
}

function Unknown({ data, reload }) {
  const navigate = useNavigate()
  const [busy, run] = useDone(reload)
  const { username, tries, last_at: at } = data.unknown_names[0]
  return (
    <>
      <h2>Someone tried “{username}”</h2>
      <p>Nobody in UEP has this name. They tried {plural(tries, 'time')}, the last one {momentText(at)}. Maybe it is a person who was never added.</p>
      <div className="adm-acts"><Go disabled={busy} onClick={() => run(() => api.post('/admin/today/unknown-names/close', { username }), 'Closed')}>Close it</Go><Quiet onClick={() => navigate('/admin/people/new')}>Add a person</Quiet></div>
    </>
  )
}

function Differences({ reload }) {
  const { data, error, reload: again } = useReads([{ url: '/admin/cpm/change-requests' }])
  const [kept, setKept] = useState([])
  const [busy, run] = useDone(() => Promise.all([again(), reload()]))
  if (!data) return <PageWait error={error} onRetry={again} />
  const rows = data[0].map((c) => ({ ...changeRow(c), id: c.id, take: !kept.includes(c.id) }))
  if (!rows.length) return null
  const sites = new Set(rows.map((r) => r.site)).size
  return (
    <>
      <h2>{plural(sites, 'site')} changed in the CPM file</h2>
      <p>UEP keeps its own value until you choose.</p>
      <ChangeList rows={rows} onTake={(id, take) => setKept(take ? kept.filter((k) => k !== id) : [...kept, id])} />
      <div className="adm-acts"><Go disabled={busy} onClick={() => run(() => api.post('/admin/cpm/change-requests/decide', { decisions: rows.map((r) => ({ id: r.id, decision: decisionOf(r) })) }), 'The sites are up to date')}>{takeWords(rows)}</Go></div>
    </>
  )
}

/** The server's day: it refuses a backup from tomorrow. */
export const serverDay = () => new Date().toISOString().slice(0, 10)

function Backup({ data, reload }) {
  const [busy, run] = useDone(reload)
  const { age_days: days } = data.backup
  return (
    <>
      <h2>{days === null ? 'No backup was ever confirmed' : `No backup confirmed for ${plural(days, 'day')}`}</h2>
      <p>Ask the database team if last night’s backup ran. Then tell UEP, so everyone can see it.</p>
      <Nights days={days ?? Infinity} />
      <div className="adm-acts"><Go disabled={busy} onClick={() => run(() => api.put('/admin/system-health/backup-confirmation', { date: serverDay(), note: null }), 'Backup confirmed')}>It ran last night</Go></div>
    </>
  )
}

function QuietPeople({ data, reload }) {
  const [kept, setKept] = useState([])
  const [busy, run] = useDone(reload)
  const rows = data.quiet_accounts
  // Provinces are given to someone else first (People > Provinces).
  const holds = (p) => p.role === 'Coordinator' && p.province_count > 0
  const stays = (p) => holds(p) || kept.includes(p.id)
  const off = rows.filter((p) => !stays(p)).map((p) => p.id)
  const decide = () => run(() => api.post('/admin/today/quiet-accounts', { switch_off: off, keep: rows.filter(stays).map((p) => p.id) }), off.length ? `${plural(off.length, 'account')} switched off` : 'Everyone stays')
  return (
    <>
      <h2>{plural(rows.length, 'person', 'people')} left UEP alone for a month</h2>
      <p>Accounts nobody uses are a risk. Their past work stays when you switch them off.</p>
      <ul className="adm-names">
        {rows.map((p) => (
          <li key={p.id}>
            <Face name={p.full_name} /><span><b>{p.full_name}</b><small>{p.days === null ? 'Never signed in' : plural(p.days, 'day')}{holds(p) && `, has ${plural(p.province_count, 'province')}`}</small></span>
            {holds(p) ? <small>Give the provinces to someone else first</small> : <Either label={p.full_name} value={!stays(p)} yes="Switch off" no="Keep" onChange={(stop) => setKept(stop ? kept.filter((id) => id !== p.id) : [...kept, p.id])} />}
          </li>
        ))}
      </ul>
      <div className="adm-acts"><Go disabled={busy} onClick={decide}>{off.length ? `Switch off ${off.length}` : 'Keep everyone'}</Go></div>
    </>
  )
}

/** By kind (shell/adminToday.js): the picture, the words in the queue, and the decision. */
export const ITEMS = {
  passwords: { icon: 'key', short: (d) => (d.password_requests === 1 ? 'Someone can’t sign in' : `${d.password_requests} people can’t sign in`), View: CannotSignIn },
  unknown: { icon: 'user', short: (d) => (d.unknown_names.length === 1 ? `Someone tried “${d.unknown_names[0].username}”` : `${d.unknown_names.length} unknown names tried`), View: Unknown },
  changes: { icon: 'compare', short: (d) => plural(d.cpm_changes, 'change in CPM', 'changes in CPM'), View: Differences },
  backup: { icon: 'database', short: () => 'Backup not confirmed', View: Backup },
  quiet: { icon: 'clock', short: () => 'Accounts nobody uses', View: QuietPeople },
}
