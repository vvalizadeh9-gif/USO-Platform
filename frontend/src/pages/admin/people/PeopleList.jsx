import { useNavigate } from 'react-router-dom'
import Glyph from '../../../components/insights-kit/Glyph'
import { MiniMap } from '../kit/pictures'
import { ALL, placesText } from '../kit/provinces'
import { Face, Go } from '../kit/parts'
import { seenText } from '../kit/words'
import { SPECIALITIES, choiceName, choiceOf } from './roles'
import { placesOf } from './usePeople'

const STATE = { Suspended: 'Suspended', Inactive: 'Deactivated' }
export const SWITCHED_OFF = 'switched-off'

/** Everyone in UEP; a press opens the person. */
export default function PeopleList({ people, firms, role, find, canAdd }) {
  const navigate = useNavigate()
  const typed = find.trim().toLowerCase()
  const rows = people.map((p) => ({ ...p, places: placesOf(p, firms), part: partOf(p, firms) })).filter((p) => {
    const off = p.status === 'Inactive'
    if (role === SWITCHED_OFF ? !off : off || (role && choiceOf(p.role.name) !== role)) return false
    const said = `${p.full_name} ${p.username} ${p.email ?? ''} ${p.phone ?? ''} ${p.part} ${p.places === ALL ? 'all of iran' : p.places.join(' ')}`
    return said.toLowerCase().includes(typed)
  })
  return (
    <section className="adm-card adm-plist" aria-label="People">
      <div className="adm-plist-head" aria-hidden="true"><span>Name</span><span>Role</span><span>Provinces</span><span>Last sign-in</span></div>
      <ul>
        {rows.map((p) => (
          <li key={p.id}>
            <button type="button" className={p.status === 'Active' ? '' : 'is-off'} onClick={() => navigate(`/admin/people/${p.id}`)}>
              <Face name={p.full_name} off={p.status !== 'Active'} /><b>{p.full_name}</b>
              <span>{choiceName(choiceOf(p.role.name))}{p.part && <small>{p.part}</small>}</span>
              <span className="adm-pwhere"><MiniMap places={p.places} />{placesText(p.places)}</span>
              <span>{STATE[p.status] ?? seenText(p.last_login_at)}</span><Glyph name="chevron" size={18} />
            </button>
          </li>
        ))}
      </ul>
      {!rows.length && <div className="adm-none"><h2>No matches</h2>{canAdd && <Go onClick={() => navigate('/admin/people/new')}>Add a person</Go>}</div>}
    </section>
  )
}

/** The company of a contractor, or the speciality of the fix team. */
export const partOf = (p, firms) => SPECIALITIES[p.role.name] ?? firms.find((f) => f.id === p.contractor_id)?.name ?? ''
