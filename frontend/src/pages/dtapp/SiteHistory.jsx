import SitePath from '../../components/work-kit/SitePath'
import SiteStory from '../../components/work-kit/SiteStory'
import { stepNow } from '../../components/work-kit/siteStory'
import { useSiteHistory } from './useSiteHistory'

/** What the reader sees while a site's history (or `what`) loads, or when it did not. */
export function HistoryState({ error, onRetry, what = 'The history' }) {
  if (error) {
    return (
      <p className="dta-failed" role="alert">
        {what} did not load. <button type="button" className="wk-link" onClick={onRetry}>Try again</button>
      </p>
    )
  }
  return <div className="dta-story-bones" role="status" aria-label="Loading"><i /><i /><i /><i /></div>
}

/** One site's path and everything that happened to it.
 * @param {{ workItemId: number, version?: unknown, path?: boolean }} props
 *   version: read it again when this changes. path: draw the four steps above. */
export default function SiteHistory({ workItemId, version, path = true }) {
  const { site, events, error, reload } = useSiteHistory(workItemId, version)
  if (!site) return <HistoryState error={error} onRetry={reload} />
  return (
    <>
      {path && <SitePath step={site.step} />}
      <SiteStory siteKey={workItemId} events={events} now={stepNow(site)} />
    </>
  )
}
