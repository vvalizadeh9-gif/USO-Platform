import { useState } from 'react'
import api from '../../../api/client'
import { useAdmin } from '../kit/adminContext'
import { Go, Line, Pick, Quiet, Sheet } from '../kit/parts'
import { roleText } from '../people/roles'

const SCOPES = [['all', 'All of Iran'], ['provinces', 'Their provinces'], ['cra_regions', 'Their provinces, one coordinator each'], ['contractor', 'Their company'], ['team_basket', 'Their team’s basket'], ['none', 'No sites']]
const STARTS = [['standard', 'Home'], ['region', 'Region home'], ['work', 'Work home'], ['/explorer', 'Explorer'], ['/reports/drive-test', 'Drive test dashboard'], ['/reports/status', 'Status'], ['/admin', 'Admin']]
const LONGEST_NAME = 50
const LONGEST_NOTE = 255

/** A role of one's own starts as a copy of another. */
export function NewRole({ source, onMade, onClose }) {
  const { say, fail } = useAdmin()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const make = async () => {
    setBusy(true)
    try {
      const { data } = await api.post('/admin/access/roles', { source_role_id: source.id, name: name.trim() })
      say(`${data.name} is added`)
      await onMade(data)
      onClose()
    } catch (err) { fail(err); setBusy(false) }
  }
  return (
    <Sheet label="New role" onClose={onClose} foot={<><Go disabled={busy || !name.trim()} onClick={make}>Add role</Go><Quiet onClick={onClose}>Cancel</Quiet></>}>
      <h2 className="adm-huge">New role</h2>
      <p className="adm-say">It starts with the access of {roleText(source.name)}. Change it after you add it, then give it to people.</p>
      <Line big label="Name of the role" value={name} onChange={setName} maxLength={LONGEST_NAME} />
    </Sheet>
  )
}

/** Where a role starts and which sites it covers; a role nobody has can go. */
export function RoleSettings({ role, onSaved, onGone, onClose }) {
  const { say, fail } = useAdmin()
  const [note, setNote] = useState(role.description ?? '')
  const [landing, setLanding] = useState(role.landing)
  const [scope, setScope] = useState(role.data_scope_type)
  const [busy, setBusy] = useState(false)
  const name = roleText(role.name)
  const starts = STARTS.some(([key]) => key === landing) ? STARTS : [...STARTS, [landing, landing]]
  const run = async (work, said, then) => {
    setBusy(true)
    try { await work(); say(said); await then(); onClose() } catch (err) { fail(err); setBusy(false) }
  }
  const save = () => run(() => api.put(`/admin/access/roles/${role.id}`, { description: note.trim(), landing, data_scope_type: scope }), `${name} is saved`, onSaved)
  const remove = () => run(() => api.delete(`/admin/access/roles/${role.id}`), `${name} is deleted`, onGone)
  const canGo = !role.is_system && role.user_count === 0
  return (
    <Sheet label={`Settings of ${name}`} onClose={onClose} foot={<><Go disabled={busy} onClick={save}>Save</Go><Quiet onClick={onClose}>Cancel</Quiet>{canGo && <Quiet bad disabled={busy} onClick={remove}>Delete role</Quiet>}</>}>
      <h2 className="adm-huge">{name}</h2>
      <Line label="What the role is for" value={note} onChange={setNote} maxLength={LONGEST_NOTE} />
      <h3>Starts on</h3>
      <Pick label="Starts on" value={landing} options={starts} onChange={setLanding} />
      <h3>Sees sites of</h3>
      <Pick label="Sees sites of" value={scope} options={SCOPES} onChange={setScope} disabled={role.is_system} />
      {!role.is_system && role.user_count > 0 && <p className="adm-say adm-hint">Give its people another role before you delete it.</p>}
    </Sheet>
  )
}
