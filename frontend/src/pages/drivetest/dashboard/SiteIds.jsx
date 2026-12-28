import { useState } from 'react'
import { Link } from 'react-router-dom'
import { fmtCount } from '../../../components/insights-kit/format'
import { useAuth } from '../../../context/AuthContext'
import { FEATURE, can } from '../../../lib/access'

/** So many are shown at first, so that the provinces stay in view under them. */
const FIRST = 8

/**
 * The site IDs behind a figure, one per line. A line opens the site in Explorer
 * for a person who may use it.
 * @param {{ sites: { key: number, code: string, place: string, aside: string }[], note?: string }} props
 *   note: which ones these are, when there are more.
 */
export default function SiteIds({ sites, note }) {
  const { user } = useAuth()
  const [isAll, setAll] = useState(false)
  if (!sites.length) return null
  const mayOpen = can(user, FEATURE.EXPLORER)
  const shown = isAll ? sites : sites.slice(0, FIRST)
  return (
    <section className="ik-site-ids">
      <h3>Site IDs</h3>
      <ul aria-label="Site IDs">
        {shown.map(({ key, code, place, aside }) => {
          const line = <><b title={code}>{code}</b> <span title={place}>{place}</span> <small>{aside}</small></>
          return <li key={key}>{mayOpen ? <Link to={`/explorer/sites/${key}`}>{line}</Link> : <div>{line}</div>}</li>
        })}
      </ul>
      {sites.length > FIRST && (
        <button type="button" className="ik-second-button" aria-expanded={isAll} onClick={() => setAll(!isAll)}>
          {isAll ? 'Show fewer' : `Show ${fmtCount(sites.length - FIRST)} more`}
        </button>
      )}
      {isAll && note && <p>{note}</p>}
    </section>
  )
}
