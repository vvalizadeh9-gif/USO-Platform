import InsightsPage from '../../../components/insights-kit/InsightsPage'
import { useAdminJobs } from './jobs'
import { Quiet } from './parts'

/** Reading, or could not read. Nothing once there is something to show. */
export function PageWait({ error, onRetry }) {
  if (!error) return <p className="adm-wait" role="status">Loading</p>
  if (error === 'denied') return <p className="adm-wait">You do not have access to this page.</p>
  return <div className="adm-wait" role="alert"><p>This page could not be loaded.</p><Quiet onClick={onRetry}>Try again</Quiet></div>
}

/**
 * The frame of an Admin page (UEP-84): the Insights frame, whose search also
 * finds what can be done in Admin. `find` is the search of the page's own list;
 * `head` replaces the title row.
 */
export default function AdminPage({ title, switcher, filters, find, head, className = '', children }) {
  const here = useAdminJobs()
  return (
    <InsightsPage title={title} switcher={switcher} filters={filters} find={find} head={head && <div className="adm-app ik-head">{head}</div>} here={here} className={`adm-page ${className}`} stageClass="adm-app" headClass="adm-app">
      {children}
    </InsightsPage>
  )
}
