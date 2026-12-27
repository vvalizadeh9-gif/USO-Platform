import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../../components/Icon'
import { formatNumber } from '../../lib/numbers'
import { shortName } from '../insights/map/coverageMap'
import { endsOf, percent, provinceLink, regionLink } from './rolloutModel'

/** ICT works by province, CRA by its own regions, as on the Map. */
const APPROVALS = [
  { field: 'ict', title: 'ICT by province', places: 'all', linkOf: provinceLink },
  { field: 'cra', title: 'CRA by region', places: 'regions', linkOf: regionLink },
]

/** The highest and the lowest place of each approval, by its share of the
 * drive-tested villages. A place opens on the Map; its count is the tooltip. */
export default function Approvals({ provinces }) {
  return (
    <div className="ra">
      {APPROVALS.map((approval) => <Approval key={approval.field} {...approval} places={provinces[approval.places]} />)}
    </div>
  )
}

function Approval({ field, title, places, linkOf }) {
  const { high, low } = useMemo(() => endsOf(places ?? [], field), [places, field])
  return (
    <section className="ik-card ra-card" aria-label={title}>
      <h2>{title}</h2>
      <p>Approved, of tested villages</p>
      {high ? <Place place={high} to={linkOf(high.key)} line="Highest" icon="arrow--up" /> : <p className="ra-none">Not enough tested villages yet</p>}
      {low && <Place place={low} to={linkOf(low.key)} line="Lowest" icon="arrow--down" />}
    </section>
  )
}

function Place({ place, to, line, icon }) {
  return (
    <Link to={to} className="ra-place" title={`${place.name}: ${formatNumber(place.done)} of ${formatNumber(place.of)} drive-tested villages`}>
      <i className="ik-nav-tile" aria-hidden="true"><Icon name={icon} size={16} /></i>
      <span><b>{shortName(place.name)}</b><span>{line}</span></span>
      <strong>{percent(place.rate)}</strong>
    </Link>
  )
}
