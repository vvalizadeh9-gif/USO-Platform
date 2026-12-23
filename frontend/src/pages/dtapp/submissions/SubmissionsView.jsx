import DtAppPage from '../DtAppPage'
import { shamsiDay } from './format'
import { useSubmissions } from './submissionsContext'
import Glyph from '../../../components/insights-kit/Glyph'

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
 * notice, and its cards. Takes the props of DtAppPage. */
export default function SubmissionsView({ children, ...page }) {
  const { summary, views, flag, decisions } = useSubmissions()
  return (
    <DtAppPage title="Submissions" views={views} flag={flag} message={decisions.message} {...page}>
      <OldMojri mojri={summary.mojri} isPM={summary.is_pm} />
      {children}
    </DtAppPage>
  )
}
