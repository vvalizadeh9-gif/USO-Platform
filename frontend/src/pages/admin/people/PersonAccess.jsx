import { useState } from 'react'
import api from '../../../api/client'
import AccessEditor from '../access/AccessEditor'
import { KEEPS, appsOf, changesOf, LEVEL_NAME } from '../access/apps'
import { useAdmin } from '../kit/adminContext'
import { Go, Line, Link, Pick, Sheet } from '../kit/parts'
import { dayText, plural } from '../kit/words'
import { ownOf } from './personDraft'
import { roleText } from './roles'

const LONGEST_REASON = 500
const tomorrow = () => new Date(Date.now() + 86400000).toISOString().slice(0, 10)

/** What one person may open: the role's access, and where this person differs. */
export default function PersonAccess({ id, p, set, role, catalogue, grants, access, people, canGive }) {
  const { say, fail } = useAdmin()
  const [more, setMore] = useState(false)
  const given = grants.find((r) => r.id === role.id)?.grants ?? {}
  const own = Object.keys(p.own).length
  const can = { ...given, ...p.own }
  const change = (next) => {
    if (KEEPS[role.name]?.some((key) => next[key] !== given[key])) { say('Administrators always keep People and Access'); return }
    set({ own: changesOf(given, next) })
  }
  const copy = async (from) => {
    try {
      const { data } = await api.get(`/admin/access/users/${from}`)
      const theirs = { ...(grants.find((r) => r.name === data.user.role)?.grants ?? {}), ...ownOf(data) }
      change(Object.fromEntries(catalogue.map((f) => [f.key, theirs[f.key] ?? 'none'])))
    } catch (err) { fail(err) }
  }
  const others = people.filter((x) => x.id !== id && x.status !== 'Inactive').map((x) => [x.id, x.full_name])
  return (
    <>
      <p className="adm-access-line">
        <span>{own ? `${plural(own, 'tab')} different from the role ${roleText(role.name)}` : `The same as everyone with the role ${roleText(role.name)}`}</span>
        {own > 0 && canGive && <Link onClick={() => set({ own: {} })}>Back to role</Link>}
        {own > 0 && <Link onClick={() => setMore(true)}>Reason and end date</Link>}
        {canGive && <Pick label="Copy the access of" value={null} empty="Copy from a person" options={others} onChange={copy} />}
      </p>
      <AccessEditor catalogue={catalogue} can={can} base={given} onChange={change} disabled={!canGive} />
      {more && <Reasons own={p.own} p={p} set={set} catalogue={catalogue} access={access} canGive={canGive} onClose={() => setMore(false)} />}
    </>
  )
}

/** Why someone differs from the role, and until when. */
function Reasons({ own, p, set, catalogue, access, canGive, onClose }) {
  const names = Object.fromEntries(appsOf(catalogue).flatMap((app) => app.tabs.map((tab) => [tab.key, `${app.name}: ${tab.name}`])))
  const known = Object.fromEntries((access?.features ?? []).filter((f) => f.exception?.active).map((f) => [f.key, f.exception]))
  const until = (key) => known[key]?.expires_at && `until ${dayText(known[key].expires_at)}`
  return (
    <Sheet label="Reason and end date" onClose={onClose} foot={<Go onClick={onClose}>Done</Go>}>
      <h2 className="adm-huge">Reason and end date</h2>
      <ul className="adm-seen">
        {Object.entries(own).map(([key, level]) => (
          <li key={key}><span><b>{names[key]}</b><small>{[LEVEL_NAME[level], known[key]?.reason, until(key)].filter(Boolean).join(', ')}</small></span></li>
        ))}
      </ul>
      {canGive && (
        <>
          <Line label="Reason" note="optional" value={p.reason ?? ''} onChange={(reason) => set({ reason })} maxLength={LONGEST_REASON} />
          <Line label="Ends on" note="optional" type="date" min={tomorrow()} value={p.until ?? ''} onChange={(day) => set({ until: day })} />
          <p className="adm-say adm-hint">Both are saved with the person, for all the tabs above. After the end date the role decides again.</p>
        </>
      )}
    </Sheet>
  )
}
