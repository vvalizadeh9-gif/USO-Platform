import { Link } from 'react-router-dom'
import { Fa } from '../../components/work/parts'

/** A village on Explorer's pages: its name and ID. A link with `to`, a button
 * with `onClick`, plain text with neither. */
export default function VillageTag({ village, to, onClick, pressed, children }) {
  const body = children ?? <><Fa>{village.name}</Fa><small>{village.code || '—'}</small></>
  if (to) return <Link className="xp-village" to={to}>{body}</Link>
  if (onClick) return <button type="button" className="xp-village" aria-pressed={pressed} onClick={onClick}>{body}</button>
  return <span className="xp-village">{body}</span>
}
