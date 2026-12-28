import { useState } from 'react'
import { fmtCount } from '../../../components/insights-kit/format'
import { useAuth } from '../../../context/AuthContext'
import { FEATURE, can } from '../../../lib/access'
import { CardHead } from '../../kit/Figures'
import { Row } from '../../lists/List'

const FIRST = 5

/** The site IDs behind a figure, the same ones as in the computer's panel.
 * @param {{ sites: ReturnType<typeof import('../../../pages/drivetest/dashboard/model').sitesOf>, note?: string }} props */
export default function SiteIds({ sites, note }) {
  const { user } = useAuth(), [isAll, setAll] = useState(false)
  if (!sites.length) return null
  const mayOpen = can(user, FEATURE.EXPLORER), shown = isAll ? sites : sites.slice(0, FIRST)
  return (
    <section className="pn-card" aria-label="Site IDs">
      <CardHead title="Site IDs" />
      <div className="pn-list">
        {shown.map(({ key, code, place, aside }) => (
          <Row key={key} row={{ title: code, note: place, end: aside, to: mayOpen ? `/explorer/sites/${key}` : undefined }} />
        ))}
      </div>
      {isAll && note && <p className="pn-hint">{note}</p>}
      {sites.length > FIRST && (
        <button type="button" className="pn-second" aria-expanded={isAll} onClick={() => setAll(!isAll)}>
          {isAll ? 'Show fewer' : `Show ${fmtCount(sites.length - FIRST)} more`}
        </button>
      )}
    </section>
  )
}
