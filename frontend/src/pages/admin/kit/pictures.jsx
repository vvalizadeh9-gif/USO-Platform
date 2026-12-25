import { motion } from 'framer-motion'
import { memo } from 'react'
import { ALL, MAP_BOX, SMALL } from './provinces'

const CALM = [.2, .8, .2, 1]

/** A ring that fills to a share of 1. */
export function Ring({ share, size = 88, tone = '', children }) {
  const r = 42
  const length = 2 * Math.PI * r
  return (
    <span className={`adm-ring ${tone}`} style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r={r} />
        <motion.circle cx="50" cy="50" r={r} strokeDasharray={length} initial={{ strokeDashoffset: length }} animate={{ strokeDashoffset: length * (1 - Math.min(1, share)) }} transition={{ duration: .32, ease: CALM }} />
      </svg>
      <span>{children}</span>
    </span>
  )
}

/** Iran, small, with some provinces lit. */
export const MiniMap = memo(function MiniMap({ places }) {
  return (
    <span className={`adm-mini${places === ALL ? ' is-all' : ''}`} aria-hidden="true">
      <i />
      {places !== ALL && places.length > 0 && <svg viewBox={MAP_BOX}><path d={places.map((name) => SMALL[name]).join('')} /></svg>}
    </span>
  )
})

const NIGHTS = 14
/** The last 14 nights; the ones with a confirmed backup are green. */
export function Nights({ days }) {
  return (
    <span className="adm-nights" role="img" aria-label={days ? `No confirmed backup for ${days} days` : 'Confirmed today'}>
      {Array.from({ length: NIGHTS }, (_, i) => <i key={i} style={{ '--i': i }} className={NIGHTS - 1 - i >= days ? 'is-on' : ''} />)}
    </span>
  )
}
