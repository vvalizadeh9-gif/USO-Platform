import { useState } from 'react'
import api from '../../../api/client'
import Glyph from '../../../components/insights-kit/Glyph'
import { useReads } from '../../../lib/useReads'
import { PageWait } from '../kit/AdminPage'
import { useAdmin } from '../kit/adminContext'
import { Either, Face, Go, Line, Link, Pick, Quiet, Sheet } from '../kit/parts'
import { englishName } from '../kit/provinces'
import { plural } from '../kit/words'
import Land from './Land'

const API = '/kpi/mapping'
const NOT_LINKED = ''
const today = () => new Date().toISOString().slice(0, 10)

/**
 * One province: its CRA region and regional manager. A typing mistake is
 * corrected in place; a real change closes the old row on its day, so earlier
 * results stay with the manager of that time.
 */
function OwnerSheet({ row, managers, onSaved, onClose }) {
  const { say, fail } = useAdmin()
  const [region, setRegion] = useState(row.cra_region)
  const [manager, setManager] = useState(row.regional_manager)
  const [changes, setChanges] = useState(true)
  const [day, setDay] = useState(today)
  const [busy, setBusy] = useState(false)
  const same = region.trim() === row.cra_region && manager.trim() === row.regional_manager
  const ready = region.trim() && manager.trim() && !same && (!changes || day)
  const save = async () => {
    setBusy(true)
    const body = { cra_region: region.trim(), regional_manager: manager.trim(), pso_coordinator: row.pso_coordinator }
    try {
      if (changes) await api.post(`${API}/${row.id}/reassign`, { ...body, effective_from: day })
      else await api.put(`${API}/${row.id}`, body)
      say(`${row.province_en} is saved`)
      await onSaved()
      onClose()
    } catch (err) { fail(err); setBusy(false) }
  }
  return (
    <Sheet label={row.province_en} onClose={onClose} foot={<><Go disabled={!ready || busy} onClick={save}>{busy ? 'Saving' : 'Save'}</Go><Quiet disabled={busy} onClick={onClose}>Cancel</Quiet></>}>
      <h2 className="adm-huge">{row.province_en}</h2>
      <p className="adm-say">With {row.regional_manager} since {row.effective_from}. The coordinator is {row.pso_coordinator}.</p>
      <Line label="Regional manager" value={manager} onChange={setManager} />
      <div className="adm-chips">{managers.map((name) => <button key={name} type="button" aria-pressed={manager === name} onClick={() => setManager(name)}>{name}</button>)}</div>
      <Line label="CRA region" value={region} onChange={setRegion} />
      <h3>What is this?</h3>
      <Either label="What is this" value={changes} yes="A change from a day" no="A typing mistake" onChange={setChanges} />
      {changes ? <Line label="From" type="date" value={day} onChange={setDay} /> : <p className="adm-say">The row is corrected in place. Earlier results move to the new name too.</p>}
    </Sheet>
  )
}

/** Which account is which person. An account with no name cannot open Insights. */
function AccountsSheet({ onClose }) {
  const { say, fail } = useAdmin()
  const { data, error, reload } = useReads([{ url: `${API}/links` }, { url: `${API}/names` }])
  const link = async (person, name) => {
    try { await api.put(`${API}/links/${person.id}`, { kpi_person_name: name || null }); say(`${person.full_name} is ${name ? `linked to ${name}` : 'not linked'}`) } catch (err) { fail(err) }
    await reload()
  }
  const namesFor = (person) => (person.role_name === 'RegionalManager' ? data[1].regional_managers : data[1].coordinators)
  return (
    <Sheet label="Accounts" onClose={onClose}>
      <h2 className="adm-huge">Accounts</h2>
      <p className="adm-say">A regional manager or coordinator sees Insights only after the account has a name from this list.</p>
      {!data && <PageWait error={error} onRetry={reload} />}
      {data && !data[0].length && <p className="adm-hint">No regional manager or coordinator has an account yet.</p>}
      <ul className="adm-names">
        {data?.[0].map((person) => (
          <li key={person.id}>
            <Face name={person.full_name} /><b>{person.full_name}</b>
            <Pick label={`Name for ${person.full_name}`} value={person.kpi_person_name ?? NOT_LINKED} empty="Not linked" options={[[NOT_LINKED, 'Not linked'], ...namesFor(person).map((name) => [name, name])]} onChange={(name) => link(person, name)} />
          </li>
        ))}
      </ul>
    </Sheet>
  )
}

/** Which regional manager has which province, and from when. */
export default function ManagersView({ switcher }) {
  const { data, error, reload } = useReads([{ url: API }])
  const [who, setWho] = useState(null)
  const [open, setOpen] = useState(null)
  const [accounts, setAccounts] = useState(false)
  if (!data) return <PageWait error={error} onRetry={reload} />

  const { rows, people, unmapped_provinces: free } = data[0]
  const managers = people.regional_managers
  const byName = Object.fromEntries(rows.map((r) => [r.province_en, r]))
  const me = managers.find((m) => m.name === who) ?? managers[0]
  const shade = (name) => {
    const keeper = byName[name]?.regional_manager
    if (!keeper) return 'none'
    return keeper === me?.name ? 'me' : managers.findIndex((m) => m.name === keeper) % 3
  }
  return (
    <section className="adm-card adm-map" aria-label="Regional managers">
      <Land shade={shade} says={(name) => (byName[name] ? `${byName[name].regional_manager}, region ${byName[name].cra_region}` : 'Nobody yet')} does={() => 'Press to change'} onPress={(name) => byName[name] && setOpen(byName[name])} />
      <div className="adm-keepers">
        {switcher}
        <ul>{managers.map((m) => (
          <li key={m.name}><button type="button" aria-pressed={me === m} onClick={() => setWho(m.name)}><Face name={m.name} /><span><b>{m.name}</b><small>{plural(m.count, 'province')}</small></span></button></li>
        ))}</ul>
        <p className="adm-hint">Press a province on the map to change its regional manager or CRA region.</p>
        {free.length > 0 && <p className="adm-warn"><Glyph name="warning" size={20} />Nobody has {free.map(englishName).join(', ')}</p>}
        <p className="adm-links"><Link onClick={() => setAccounts(true)}>Accounts</Link></p>
      </div>
      {open && <OwnerSheet row={open} managers={managers.map((m) => m.name)} onSaved={reload} onClose={() => setOpen(null)} />}
      {accounts && <AccountsSheet onClose={() => setAccounts(false)} />}
    </section>
  )
}
