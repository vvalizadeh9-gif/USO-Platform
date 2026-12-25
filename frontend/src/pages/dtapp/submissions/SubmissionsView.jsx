import { shamsiDay } from '../../../lib/shamsi'
import { InsightsFailed } from '../../../components/insights-kit/PageStates'
import WorkCard from '../../../components/work-kit/WorkCard'
import DtAppPage from '../DtAppPage'
import { useSubmissions } from './submissionsContext'
import Glyph from '../../../components/insights-kit/Glyph'
import ListHead from '../ListHead'

/** The Mojri file is old: what the pages say about Mojri may be old too. */
function OldMojri({ mojri, isPM }) {
  if (!mojri?.stale) return null
  const since = mojri.as_of ? `The Mojri file is from ${shamsiDay(mojri.as_of)}.` : 'No Mojri file has been imported yet.'
  return (
    <div className="dta-note is-line" role="note">
      <Glyph name="warning" size={20} />
      <p><b>{since}</b> Follow up waits for a newer one.{isPM && ' Import it in Data.'}</p>
    </div>
  )
}

/** The frame of one view of Submissions: its title row, the old Mojri file's
 * notice, and its cards. A view that did not load keeps the way to the others.
 * Takes the props of DtAppPage. */
export default function SubmissionsView({ children, load, ...page }) {
  const { summary, decisions, views } = useSubmissions()
  const failed = load.data == null && load.error
  return (
    <DtAppPage title="Submissions" views={views} message={decisions.message} load={failed ? undefined : load} {...page}>
      <OldMojri mojri={summary.mojri} isPM={summary.is_pm} />
      {failed ? <WorkCard label="Submissions" head={<ListHead />}><InsightsFailed what="This list" onRetry={load.reload} /></WorkCard> : children}
    </DtAppPage>
  )
}
