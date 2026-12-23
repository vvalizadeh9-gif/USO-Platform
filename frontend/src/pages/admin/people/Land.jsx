import { useState } from 'react'
import { MAP_BOX, PROVINCES, provinceOf } from '../kit/provinces'

/** The provinces with room for their name on the map. */
const ROOMY = ['Semnan', 'Isfahan', 'Yazd', 'Fars', 'Kerman', 'Hormozgan', 'Razavi Khorasan', 'South Khorasan', 'Khuzestan', 'Mazandaran', 'Sistan & Baluchestan']
const LONG = 7

function MapName({ name }) {
  const { at } = provinceOf(name)
  const words = name.split(/(?<=&) | (?=Khorasan)/)
  return (
    <text className={name.length > LONG ? 'is-long' : ''} x={at[0]} y={at[1]}>
      {words.map((word, i) => <tspan key={word} x={at[0]} dy={i ? 28 : words.length > 1 ? -6 : 8}>{word}</tspan>)}
    </text>
  )
}

/**
 * The map where every province has one keeper: `shade(name)` is its tone,
 * `says(name)` who has it. With `onPress` a province is a button that does
 * what `does(name)` says.
 */
export default function Land({ shade, says, onPress, does }) {
  const [over, setOver] = useState('')
  const press = (name) => (onPress ? {
    role: 'button', 'aria-label': `${name}, ${says(name)}. ${does(name)}`,
    onClick: () => onPress(name), onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPress(name) } },
  } : { role: 'img', 'aria-label': `${name}, ${says(name)}` })
  return (
    <div className="adm-land">
      <svg viewBox={MAP_BOX} role="group" aria-label="The provinces">
        {PROVINCES.map((p) => (
          <path key={p.name} d={p.path} tabIndex={0} data-keeper={shade(p.name)} {...press(p.name)}
            onPointerEnter={() => setOver(p.name)} onPointerLeave={() => setOver('')} onFocus={() => setOver(p.name)} onBlur={() => setOver('')} />
        ))}
        {over && <path d={provinceOf(over).path} className="adm-edge" />}
        {ROOMY.map((name) => <MapName key={name} name={name} />)}
      </svg>
      <p className="adm-land-say" aria-live="polite">{over ? <><b>{over}</b><span>{says(over)}</span></> : <span>Hold the pointer over a province</span>}</p>
    </div>
  )
}
