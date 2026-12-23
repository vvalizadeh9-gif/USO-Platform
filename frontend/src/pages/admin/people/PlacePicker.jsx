import { useState } from 'react'
import Glyph from '../../../components/insights-kit/Glyph'
import { Find, Link } from '../kit/parts'
import { ALL, BY_NAME, MAP_BOX, PROVINCES, provinceOf } from '../kit/provinces'

/** The provinces with room for their name on this map. */
const ON_MAP = ['Semnan', 'Isfahan', 'Yazd', 'Fars', 'Kerman']

/** Provinces are chosen on the map or in the list of names; typing finds one. */
export default function PlacePicker({ value, onChange }) {
  const [over, setOver] = useState('')
  const [find, setFind] = useState('')
  const all = value === ALL
  const names = all ? PROVINCES.map((p) => p.name) : value
  const chosen = (name) => names.includes(name)
  const flip = (name) => {
    const next = chosen(name) ? names.filter((n) => n !== name) : [...names, name]
    onChange(next.length === PROVINCES.length ? ALL : next)
  }
  const typed = find.trim().toLowerCase()
  const found = typed ? BY_NAME.filter((p) => p.name.toLowerCase().includes(typed)) : []
  const first = (found.find((p) => p.name.toLowerCase().startsWith(typed)) ?? found[0])?.name
  const lit = (name) => (over === name || found.some((p) => p.name === name) ? 'is-over' : '')
  const enter = (e) => {
    if (e.key !== 'Enter' || !first) return
    e.preventDefault()
    flip(first)
    setFind('')
  }
  const press = (name) => ({
    tabIndex: 0, role: 'checkbox', 'aria-checked': chosen(name), 'aria-label': name, className: lit(name),
    onPointerEnter: () => setOver(name), onPointerLeave: () => setOver(''), onClick: () => flip(name),
    onKeyDown: (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(name) } },
  })
  const said = () => {
    if (over) return over
    if (typed) return first ?? 'No such province'
    return names.length ? `${names.length} of ${PROVINCES.length}` : 'None yet'
  }
  return (
    <div className="adm-places">
      <Find label="Find a province" placeholder="Type a province, press Enter" value={find} onChange={setFind} onKeyDown={enter} />
      <p className="adm-places-foot">
        <span aria-live="polite"><b>{said()}</b></span>
        {!all && <Link onClick={() => onChange(ALL)}>All of Iran</Link>}
        {names.length > 0 && <Link onClick={() => onChange([])}>Clear</Link>}
      </p>
      <PlaceMap label="Map of the provinces" role="group">{PROVINCES.map((p) => <path key={p.name} d={p.path} {...press(p.name)} />)}</PlaceMap>
      <div className="adm-picklist" role="group" aria-label="List of the provinces">
        {BY_NAME.map((p) => <span key={p.name} {...press(p.name)}>{p.name}{chosen(p.name) && <Glyph name="tick" size={16} />}</span>)}
      </div>
    </div>
  )
}

function PlaceMap({ label, role, children }) {
  return (
    <svg className="adm-pickmap" viewBox={MAP_BOX} role={role} aria-label={label}>
      {children}
      {ON_MAP.map((name) => <text key={name} x={provinceOf(name).at[0]} y={provinceOf(name).at[1] + 8}>{name}</text>)}
    </svg>
  )
}

/** Where someone works, to look at: it follows the company or the role. */
export function PlaceView({ places, children }) {
  return (
    <div className="adm-places is-still">
      <p>{children}</p>
      <PlaceMap label={places === ALL ? 'All of Iran' : places.join(', ')} role="img">
        {PROVINCES.map((p) => <path key={p.name} d={p.path} aria-checked={places === ALL || places.includes(p.name)} />)}
      </PlaceMap>
    </div>
  )
}
