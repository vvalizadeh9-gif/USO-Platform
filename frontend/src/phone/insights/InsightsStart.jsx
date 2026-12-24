import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { BandHead } from '../kit/Heads'
import Symbol from '../kit/Symbol'
import Screen from '../shell/Screen'
import { useRead } from '../shell/useRead'
import { reportsFor } from '../start'
import { FACTS } from './facts'

/** One report and its number. A number that did not come leaves the way in open. */
function ReportTile({ page: { id, label, route, icon } }) {
  const { path, params, factOf } = FACTS[id], { data, error } = useRead(path, params)
  const [value, note] = data ? factOf(data) : ['–', error ? 'no answer' : 'loading']
  return (
    <Link to={route}>
      <Symbol name={icon} /><strong>{label}</strong> <b dir="auto">{value}</b> <small dir="auto">{note}</small>
    </Link>
  )
}

/** Insights on a phone: every report this person has. */
export default function InsightsStart() {
  const { user } = useAuth()
  return (
    <Screen title="Insights" head={<BandHead title="Insights" />}>
      <div className="pn-fit"><nav className="pn-hub" aria-label="Reports">{reportsFor(user).map((page) => <ReportTile key={page.id} page={page} />)}</nav></div>
    </Screen>
  )
}
