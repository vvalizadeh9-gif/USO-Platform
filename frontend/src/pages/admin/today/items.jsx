import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../../../api/client'
import Glyph from '../../../components/insights-kit/Glyph'
import { useReads } from '../../../lib/useReads'
import { PageWait } from '../kit/AdminPage'
import { useAdmin } from '../kit/adminContext'
import { ChangeList, Either, Face, Go, Link, Quiet } from '../kit/parts'
import { Nights } from '../kit/pictures'
import { momentText, plural, seenText } from '../kit/words'
import { changeRow, decisionOf, takeWords } from '../data/changes'
import { MIN_PASSWORD, newPassword } from '../people/newPassword'
import PasswordField from '../people/PasswordField'
import { roleText } from '../people/roles'
import { PEOPLE } from '../people/usePeople'

/** One thing that waits: what it is, and the answer in the same row. What must
 * be read or filled in first opens under it. */
function Row({ icon, title, note, acts, children }) {
  return (
    <li className="adm-todo">
      <span className="adm-tile"><Glyph name={icon} size={22} /></span>
      <div><h2>{title}</h2><p>{note}</p></div>
      <div className="adm-acts">{acts}</div>
      {children && <div className="adm-todo-body">{children}</div>}
    </li>
  )
}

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
  if (!person) return <Row icon="key" title={`“${name}” can’t sign in`} note={`They asked for a new password ${momentText(request.requested_at)}, but nobody in UEP has this name.`}
    acts={<><Quiet onClick={() => navigate('/admin/people/new')}>Add a person</Quiet><Go disabled={busy} onClick={dismiss}>Close it</Go></>} />
  if (password !== null) return (
    <Row icon="key" title={`Read this to ${first}`} note={`Generated, or type your own. ${first} chooses a new one after signing in.`}
      acts={<><Quiet onClick={() => setPassword(null)}>Back</Quiet><Go disabled={busy || password.length < MIN_PASSWORD} onClick={() => run(() => api.post(`/admin/users/${person.id}/reset-password`, { password }), `${first} can sign in again`)}>{first} has it</Go></>}>
      <div className="adm-narrow"><PasswordField value={password} onChange={setPassword} /></div>
    </Row>
  )
  return <Row icon="key" title={`${name} can’t sign in`} note={<>{roleText(person.role.name)}, asked {momentText(request.requested_at)}. Last here: {seenText(person.last_login_at).toLowerCase()}. Check that it is really {first}. <Link onClick={() => navigate(`/admin/people/${person.id}`)}>Open</Link></>}
    acts={<><Quiet disabled={busy} onClick={dismiss}>It isn’t {first}</Quiet><Go onClick={() => setPassword(newPassword())}>Give a new password</Go></>} />
}

function Unknown({ data, reload }) {
  const navigate = useNavigate()
  const [busy, run] = useDone(reload)
  const { username, tries, last_at: at } = data.unknown_names[0]
  return <Row icon="user" title={`Someone tried “${username}”`} note={`Nobody in UEP has this name. ${plural(tries, 'try', 'tries')}, the last one ${momentText(at)}.`}
    acts={<><Quiet onClick={() => navigate('/admin/people/new')}>Add a person</Quiet><Go disabled={busy} onClick={() => run(() => api.post('/admin/today/unknown-names/close', { username }), 'Closed')}>Close it</Go></>} />
}

function Differences({ reload, open, onOpen }) {
  const { data, error, reload: again } = useReads([{ url: '/admin/cpm/change-requests' }])
  const [kept, setKept] = useState([])
  const [busy, run] = useDone(() => Promise.all([again(), reload()]))
  if (!data) return <PageWait error={error} onRetry={again} />
  const rows = data[0].map((c) => ({ ...changeRow(c), id: c.id, take: !kept.includes(c.id) }))
  if (!rows.length) return null
  const sites = new Set(rows.map((r) => r.site)).size
  return (
    <Row icon="compare" title={`${plural(sites, 'site')} changed in the CPM file`} note="UEP keeps its own value until you choose."
      acts={open ? <Go disabled={busy} onClick={() => run(() => api.post('/admin/cpm/change-requests/decide', { decisions: rows.map((r) => ({ id: r.id, decision: decisionOf(r) })) }), 'The sites are up to date')}>{takeWords(rows)}</Go> : <Go onClick={onOpen}>Choose</Go>}>
      {open && <ChangeList rows={rows} onTake={(id, take) => setKept(take ? kept.filter((k) => k !== id) : [...kept, id])} />}
    </Row>
  )
}

/** The server's day: it refuses a backup from tomorrow. */
export const serverDay = () => new Date().toISOString().slice(0, 10)

function Backup({ data, reload }) {
  const [busy, run] = useDone(reload)
  const { age_days: days, automatic } = data.backup
  // It runs by itself: pressing a button would hide that it stopped.
  if (automatic) return <Row icon="database" title={`No backup for ${plural(days, 'day')}`} note="The nightly backup stopped. The reason is in backups/backup.log on the server."
    acts={<span className="adm-todo-nights"><Nights days={days} /></span>} />
  return <Row icon="database" title={days === null ? 'No backup was ever confirmed' : `No backup confirmed for ${plural(days, 'day')}`} note="Ask the database team if last night’s backup ran. Then tell UEP."
    acts={<><span className="adm-todo-nights"><Nights days={days ?? Infinity} /></span><Go disabled={busy} onClick={() => run(() => api.put('/admin/system-health/backup-confirmation', { date: serverDay(), note: null }), 'Backup confirmed')}>It ran last night</Go></>} />
}

function QuietPeople({ data, reload, open, onOpen }) {
  const [kept, setKept] = useState([])
  const [busy, run] = useDone(reload)
  const rows = data.quiet_accounts
  // Provinces are given to someone else first (People > Provinces).
  const holds = (p) => p.role === 'Coordinator' && p.province_count > 0
  const stays = (p) => holds(p) || kept.includes(p.id)
  const off = rows.filter((p) => !stays(p)).map((p) => p.id)
  const decide = () => run(() => api.post('/admin/today/quiet-accounts', { switch_off: off, keep: rows.filter(stays).map((p) => p.id) }), off.length ? `${plural(off.length, 'account')} switched off` : 'Everyone stays')
  return (
    <Row icon="clock" title={`${plural(rows.length, 'person', 'people')} did not use UEP for a month`} note="Accounts nobody uses are a risk. Their past work stays when you switch them off."
      acts={open ? <Go disabled={busy} onClick={decide}>{off.length ? `Switch off ${off.length}` : 'Keep everyone'}</Go> : <Go onClick={onOpen}>Choose</Go>}>
      {open && <ul className="adm-names">
        {rows.map((p) => (
          <li key={p.id}>
            <Face name={p.full_name} /><span><b>{p.full_name}</b><small>{p.days === null ? 'Never signed in' : plural(p.days, 'day')}{holds(p) && `, has ${plural(p.province_count, 'province')}`}</small></span>
            {holds(p) ? <small>Give the provinces to someone else first</small> : <Either label={p.full_name} value={!stays(p)} yes="Switch off" no="Keep" onChange={(stop) => setKept(stop ? kept.filter((id) => id !== p.id) : [...kept, p.id])} />}
          </li>
        ))}
      </ul>}
    </Row>
  )
}

/** By kind (shell/adminToday.js), as rows. The two that need choices open. */
export const ITEMS = { passwords: CannotSignIn, unknown: Unknown, changes: Differences, backup: Backup, quiet: QuietPeople }
