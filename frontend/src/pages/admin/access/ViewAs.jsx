import { useReads } from '../../../lib/useReads'
import { homeFor } from '../../../lib/roles'
import AppTile from '../../../shell/AppTile'
import { appGroupsFor } from '../../../shell/appRegistry'
import { PageWait } from '../kit/AdminPage'
import { Sheet } from '../kit/parts'

/** The apps of someone with this access, and where they start. */
function Seen({ user }) {
  const apps = appGroupsFor(user).flatMap((g) => g.apps)
  return (
    <>
      <p className="adm-say">Starts on {homeFor(user)}</p>
      <h3>Apps</h3>
      {apps.length === 0 && <p className="adm-hint">No apps</p>}
      <ul className="adm-seen">{apps.map((app) => <li key={app.id}><AppTile app={app} size={32} /><span><b>{app.name}</b><small>{app.pages.map((p) => p.label).join(', ')}</small></span></li>)}</ul>
    </>
  )
}

/** What people with this role see, with what is not saved yet. */
export function RoleSeen({ role, name, grants, onClose }) {
  const user = {
    role: { name: role.name },
    access: {
      features: Object.fromEntries(Object.entries(grants).filter(([, level]) => level !== 'none')),
      hidden_in_menus: role.hidden_in_menus, exceptions: [], landing: role.landing, role: role.name, data_scope_type: role.data_scope_type,
    },
  }
  return <Sheet label={`What ${name} sees`} onClose={onClose}><h2 className="adm-huge">What {name} sees</h2><Seen user={user} /></Sheet>
}

/** What one person sees now, read by the server for them. Nothing can be done from here. */
export function PersonSeen({ person, onClose }) {
  const { data, error, reload } = useReads([{ url: `/admin/access/users/${person.id}/preview` }])
  const seen = data?.[0]
  const waiting = seen?.home?.groups.flatMap((g) => g.tickets).filter((t) => t.count > 0) ?? []
  return (
    <Sheet label={`What ${person.full_name} sees`} onClose={onClose}>
      <h2 className="adm-huge">What {person.full_name} sees</h2>
      {!seen && <PageWait error={error} onRetry={reload} />}
      {seen && (
        <>
          <Seen user={{ role: { name: seen.user.role }, access: seen.access }} />
          <h3>Waiting on Home</h3>
          {waiting.length === 0 && <p className="adm-hint">{seen.home ? 'Nothing is waiting' : 'This person has no Home page'}</p>}
          <ul className="adm-lately">{waiting.map((t) => <li key={t.queue_key}><span>{t.label}</span><b>{t.count.toLocaleString('en-US')}</b></li>)}</ul>
        </>
      )}
    </Sheet>
  )
}
