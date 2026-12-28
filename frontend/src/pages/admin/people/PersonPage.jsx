import { useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import api from '../../../api/client'
import Glyph from '../../../components/insights-kit/Glyph'
import WordSwitch from '../../../components/insights-kit/WordSwitch'
import { useAuth } from '../../../context/AuthContext'
import { FEATURE as F, can as may } from '../../../lib/access'
import { describeAuditEntry } from '../../../lib/auditLog'
import { roleLabel } from '../../../lib/roles'
import { useReads } from '../../../lib/useReads'
import { PersonSeen } from '../access/ViewAs'
import AdminPage, { PageWait } from '../kit/AdminPage'
import HistorySheet from '../kit/HistorySheet'
import { useAdmin } from '../kit/adminContext'
import { Face, Go, Line, Link, Pick, Quiet, Secret, Sheet } from '../kit/parts'
import { MiniMap } from '../kit/pictures'
import { ALL, englishName, placesText } from '../kit/provinces'
import { plural, seenText } from '../kit/words'
import PasswordField from './PasswordField'
import PersonAccess from './PersonAccess'
import PlacePicker, { PlaceView } from './PlacePicker'
import { accountChange, accountOf, newPerson, personOf, stillNeeded, usernameFor, worksIn } from './personDraft'
import { FIX_TEAM, SPECIALITIES, choiceName, choiceOf, roleChoices } from './roles'
import { HAS_COMPANY, picksPlaces, usePeople } from './usePeople'

/** What was typed and not saved yet waits here, also when the page is left. */
const waiting = new Map()
const NEW = 'new'
const TABS = [['details', 'Details'], ['provinces', 'Provinces'], ['access', 'Access'], ['password', 'Password']]
const PEOPLE_PAGE = '/admin/people'

const historyRows = ({ items }) => items.map((e) => ({ key: e.id, at: e.created_at, who: '', did: describeAuditEntry(e), bad: e.result === 'Failure' }))

export default function PersonPage() {
  const { id } = useParams()
  const { user } = useAuth()
  const isNew = id === NEW
  const seesAccess = may(user, F.ACCESS)
  const all = usePeople()
  const rest = useReads([
    { url: '/reference/provinces' },
    ...(seesAccess ? [{ url: '/admin/access/features' }, { url: '/admin/access/roles' }] : []),
    ...(seesAccess && !isNew ? [{ url: `/admin/access/users/${id}` }] : []),
  ])
  const error = all.error ?? rest.error
  const reload = () => Promise.all([all.reload(), rest.reload()])
  if (!all.ready || !rest.data) return <AdminPage title="People"><PageWait error={error} onRetry={reload} /></AdminPage>
  const [provinces, catalogue, grants, access] = rest.data
  const saved = isNew ? null : all.people.find((p) => p.id === Number(id))
  if (!isNew && !saved) return <AdminPage title="People"><p className="adm-wait">This person is not in UEP.</p></AdminPage>
  return <Person key={id} saved={saved} people={all.people} roles={all.roles} firms={all.firms} provinces={provinces} catalogue={catalogue} grants={grants} access={access} reload={reload} />
}

/** One person: a short summary at the side, and one thing at a time in tabs.
 * A new person goes through the same tabs. */
function Person({ saved, people, roles, firms, provinces, catalogue, grants, access, reload }) {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { user: me, refreshAccess } = useAuth()
  const { say, fail } = useAdmin()
  const isNew = !saved
  const key = saved?.id ?? NEW
  const [draft, setDraftNow] = useState(() => waiting.get(key) ?? {})
  const [tab, setTab] = useState('details')
  const [made, setMade] = useState(null)
  const [sheet, setSheet] = useState(null)
  const [busy, setBusy] = useState(false)

  const canEdit = may(me, F.USERS, 'edit')
  const canGive = may(me, F.ACCESS, 'edit')
  const before = isNew ? newPerson(Number(params.get('firm')), roles.find((r) => r.data_scope_type === HAS_COMPANY)) : personOf(saved, choiceOf, access)
  const setDraft = (next) => { waiting.set(key, next); setDraftNow(next) }
  const set = (next) => setDraft({ ...draft, ...next })
  const { password = '', ...typed } = draft
  const p = { ...before, ...typed }
  const role = roles.find((r) => r.id === p.roleId)
  const scope = role?.data_scope_type
  const places = worksIn(p, role, firms)
  const taken = people.filter((x) => x.id !== saved?.id).map((x) => x.username)
  const username = p.username || usernameFor(p.first, p.last, taken)
  const changed = isNew ? Object.keys(draft).length > 0 : Boolean(password) || Object.keys(typed).some((k) => JSON.stringify(typed[k]) !== JSON.stringify(before[k]))
  const needs = stillNeeded({ p, role, username, taken, password, isNew })
  const missing = Object.values(needs).flat()
  const keepers = scope === 'cra_regions' && p.places !== ALL
    ? people.filter((x) => x.id !== saved?.id && x.role.data_scope_type === 'cra_regions' && x.status !== 'Inactive' && !x.sees_all_provinces) : []
  const fromOthers = keepers.length ? provinces.filter((row) => p.places.includes(nameOf(row)) && keepers.some((x) => x.provinces.some((q) => q.id === row.id))) : []
  const tabs = TABS.filter(([k]) => (k !== 'access' || catalogue) && (k !== 'password' || canEdit))
  const back = () => navigate(PEOPLE_PAGE)
  const forget = () => { waiting.delete(key); setDraftNow({}) }
  const clear = () => { forget(); if (isNew) back() }

  const setState = async (status, said) => {
    const was = saved.status
    const put = (next) => api.post(`/admin/users/${saved.id}/status`, { status: next })
    setBusy(true)
    try { await put(status); say(said, async () => { await put(was); await reload() }) } catch (err) { fail(err) }
    await reload()
    setBusy(false)
  }
  /** Every tab that is, or was, different from the role, at its new level. */
  const levelsFor = (own, was, roleId) => {
    const given = grants?.find((r) => r.id === roleId)?.grants ?? {}
    return Object.fromEntries([...new Set([...Object.keys(own), ...Object.keys(was)])].map((k) => [k, own[k] ?? given[k] ?? 'none']))
  }
  const give = (userId, levels, why = {}) => (Object.keys(levels).length ? api.put(`/admin/access/users/${userId}/overrides`, { levels, ...why }) : null)
  const why = { ...(p.reason?.trim() && { reason: p.reason.trim() }), ...(p.until && { expires_on: p.until }) }
  const ownChanged = Boolean(draft.own) || Boolean(draft.reason) || Boolean(draft.until)

  const add = async () => {
    const { data } = await api.post('/admin/users', { ...accountOf(p, role, provinces), username, password })
    // The account is there from here on; what fails next is told on its page.
    forget()
    try { await give(data.id, levelsFor(p.own, {}, role.id), why) } catch (err) { fail(err) }
    setMade({ name: data.full_name, first: p.first.trim(), role: roleName(p, role, firms), places, username, password })
    say(`${p.first.trim()} can sign in`)
  }
  const change = async () => {
    const old = accountOf(before, roles.find((r) => r.id === before.roleId), provinces)
    const next = accountOf(p, role, provinces)
    const account = JSON.stringify(old) !== JSON.stringify(next)
    const undo = async () => {
      if (account) await api.patch(`/admin/users/${saved.id}`, accountChange(next, old))
      if (ownChanged) await give(saved.id, levelsFor(before.own, p.own, before.roleId))
      await reload()
    }
    if (account) await api.patch(`/admin/users/${saved.id}`, accountChange(old, next))
    if (ownChanged) await give(saved.id, levelsFor(p.own, before.own, role.id), why)
    if (password) await api.post(`/admin/users/${saved.id}/reset-password`, { password })
    forget()
    if (password) setMade({ name: `${p.first} ${p.last}`, first: p.first, role: roleName(p, role, firms), places, username, password })
    say(`Saved for ${p.first}`, password ? undefined : undo)
  }
  const save = async () => {
    setBusy(true)
    try { await (isNew ? add() : change()) } catch (err) { fail(err) }
    await Promise.all([reload(), refreshAccess()])
    setBusy(false)
  }
  const setChoice = (choice) => {
    if (choice === p.choice) return
    const only = choice === FIX_TEAM ? null : roles.find((r) => r.name === choice)
    set({ choice, roleId: only?.id ?? null, firm: null, places: [], own: {} })
  }
  const closeMade = () => { setMade(null); if (isNew) back() }

  const name = `${p.first} ${p.last}`.trim()
  const states = {
    Active: [['Suspended', 'Suspend', `${p.first} is suspended`], ['Inactive', 'Deactivate', `${p.first}’s account is deactivated`]],
    Suspended: [['Inactive', 'Deactivate', `${p.first}’s account is deactivated`], ['Active', 'Reactivate', `${p.first}’s account is active`]],
    Inactive: [['Active', 'Reactivate', `${p.first}’s account is active`]],
  }
  const seen = { Active: seenText(saved?.last_login_at), Suspended: 'Suspended', Inactive: 'Deactivated' }[saved?.status]
  const head = (
    <header className="adm-one-head">
      <button type="button" className="adm-back" aria-label="Back to People" onClick={back}><Glyph name="left" size={22} /></button>
      <h1>{name || 'Add a person'}</h1>
      {seen && <span className="adm-one-state">{seen}</span>}
      {canEdit && (
        <span className="adm-one-acts">
          {!isNew && changed && missing.length > 0 && <span>Needs {missing.length > 2 ? `${missing[0]} and ${missing.length - 1} more` : missing.join(' and ')}</span>}
          {!isNew && !changed && states[saved.status].map(([to, label, said]) => {
            const Press = to === 'Active' ? Go : Quiet
            return <Press key={to} disabled={busy} onClick={() => setState(to, said)}>{label}</Press>
          })}
          {(isNew || changed) && <Quiet disabled={busy} onClick={clear}>{isNew ? 'Cancel' : 'Discard'}</Quiet>}
          {(isNew ? tab === 'password' : changed) && <Go disabled={busy || missing.length > 0} onClick={save}>{isNew ? 'Add' : 'Save'}</Go>}
        </span>
      )}
    </header>
  )
  const next = tabs[tabs.findIndex(([k]) => k === tab) + 1]?.[0]
  return (
    <AdminPage title={name} head={head} className="is-one">
      <div className="adm-one">
        <section className={`adm-card adm-one-card${tab === 'provinces' ? ' is-map' : ''}${isNew ? ' is-fresh' : ''}`} aria-label={name || 'New person'}>
          <WordSwitch label="Show" value={tab} onChange={setTab} options={tabs.map(([k, label], i) => ({ value: k, label: isNew ? `${i + 1}. ${label}` : label }))} />
          <aside>
            <Face name={name || '+'} size="is-big" />
            <dl>
              <div><dt>Role</dt><dd>{p.choice ? roleName(p, role, firms) : 'Not chosen'}</dd></div>
              <div><dt>Phone number</dt><dd>{p.phone || 'None'}</dd></div>
              <div><dt>Provinces</dt><dd>{placesText(places)}</dd></div>
            </dl>
            <MiniMap places={places} />
            {!isNew && <p className="adm-links"><Link onClick={() => setSheet('history')}>History</Link>{canGive && <Link onClick={() => setSheet('seen')}>View as {p.first}</Link>}</p>}
          </aside>
          <div className="adm-one-main">
            <fieldset className="adm-one-tab" key={tab} disabled={!canEdit || busy}>
              {tab === 'details' && <Details p={p} set={set} username={username} isNew={isNew} roles={roles} firms={firms} scope={scope} setChoice={setChoice} />}
              {tab === 'provinces' && (picksPlaces(scope, p.held && scope === 'all') && canEdit
                ? <><PlacePicker value={p.places} onChange={(to) => set({ places: to })} />{changed && fromOthers.length > 0 && <p className="adm-warn"><Glyph name="warning" size={20} />{plural(fromOthers.length, 'province')} will move here from another coordinator</p>}</>
                : <PlaceView places={places}>{whereFrom(role, scope, places)}</PlaceView>)}
              {tab === 'access' && (role
                ? <PersonAccess id={saved?.id} p={p} set={set} role={role} catalogue={catalogue} grants={grants} access={role.id === before.roleId ? access : null} people={people} canGive={canGive} />
                : <p className="adm-hint">Choose a role in Details first. It sets the usual access.</p>)}
              {tab === 'password' && (
                <div className="adm-narrow">
                  <PasswordField label={isNew ? 'Password' : 'New password'} empty={isNew ? undefined : 'Leave empty to keep the old one'} value={password} onChange={(v) => set({ password: v })} />
                  <p className="adm-hint">{p.first || 'The person'} chooses a new one after signing in.</p>
                </div>
              )}
            </fieldset>
            {isNew && next && <footer><Go disabled={needs[tab].length > 0} onClick={() => setTab(next)}>Next</Go>{needs[tab].length > 0 && <span className="adm-hint">Still needed: {needs[tab].join(', ')}</span>}</footer>}
          </div>
        </section>
      </div>
      {made && <SignInCard made={made} onDone={closeMade} onMore={isNew ? () => { setMade(null); setTab('details') } : null} />}
      {sheet === 'history' && <HistorySheet title={name} url={`/admin/users/${saved.id}/audit-logs`} rows={historyRows} onClose={() => setSheet(null)} />}
      {sheet === 'seen' && <PersonSeen person={saved} onClose={() => setSheet(null)} />}
    </AdminPage>
  )
}

/** What to read to the person: the only time the password is shown. */
function SignInCard({ made, onDone, onMore }) {
  return (
    <Sheet label="To sign in" onClose={onDone} foot={<><Go onClick={onDone}>Done</Go>{onMore && <Quiet onClick={onMore}>Add another</Quiet>}</>}>
      <div className="adm-badge"><Face name={made.name} size="is-big" /><h2>{made.name}</h2><p>{made.role}</p><MiniMap places={made.places} /><p>{placesText(made.places)}</p></div>
      <h3>To sign in</h3>
      <Secret value={made.username} />
      <Secret value={made.password} />
      <p className="adm-say adm-hint">You see this password only now. {made.first} chooses a new one after signing in.</p>
    </Sheet>
  )
}

function Details({ p, set, username, isNew, roles, firms, scope, setChoice }) {
  return (
    <div className="adm-details">
      <Line label="First name" value={p.first} onChange={(first) => set({ first })} maxLength={80} />
      <Line label="Last name" value={p.last} onChange={(last) => set({ last })} maxLength={80} />
      <Line label="Email" note="optional" inputMode="email" value={p.email} onChange={(email) => set({ email })} />
      <Line label="Phone number" note="optional" inputMode="tel" value={p.phone} onChange={(phone) => set({ phone })} />
      <Line label="Username" value={username} readOnly={!isNew} placeholder="Made from the name" maxLength={80} onChange={(v) => set({ username: v.toLowerCase().replace(/\s/g, '') })} />
      <Choice label="Role" value={p.choice} empty="Choose a role" options={roleChoices(roles)} onChange={setChoice} />
      {scope === HAS_COMPANY && <Choice label="Company" value={p.firm} empty="Choose a company" options={firms.map((f) => [f.id, f.name])} onChange={(firm) => set({ firm })} />}
      {p.choice === FIX_TEAM && <Choice label="Speciality" value={p.roleId} empty="Choose a speciality" options={roles.filter((r) => r.name in SPECIALITIES).map((r) => [r.id, SPECIALITIES[r.name]])} onChange={(roleId) => set({ roleId, own: {} })} />}
    </div>
  )
}
const Choice = ({ label, ...pick }) => <span className="adm-line"><span className="adm-label">{label}</span><Pick label={label} {...pick} /></span>

const nameOf = (row) => englishName(row.name)
const roleName = (p, role, firms) => [choiceName(p.choice), SPECIALITIES[role?.name] ?? firms.find((f) => f.id === p.firm)?.name].filter(Boolean).join(', ')
function whereFrom(role, scope, places) {
  if (!role) return 'Choose a role in Details first.'
  if (scope === HAS_COMPANY) return places.length ? 'They work where their company has sites.' : 'Their company has no sites yet. UEP fills the map from CPM.'
  if (picksPlaces(scope)) return 'The provinces they work in.'
  return `A ${roleLabel(role.name)} works in all of Iran.`
}
