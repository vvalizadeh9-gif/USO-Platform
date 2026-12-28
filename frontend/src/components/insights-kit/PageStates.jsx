import { detailMessage } from '../../lib/apiError'
import { failureText } from '../../lib/apiError'
import Glyph from './Glyph'

/** Grey shapes in the page's own layout, while the first figures load. */
export function InsightsBones({ label = 'Loading the dashboard' }) {
  const bones = (area) => <div key={area} className={`ik-card ik-bones is-${area}`}><i /><i /></div>
  return (
    <>
      <div className="ik-totals is-bones">{['lead-1', 'lead-2', 'group'].map(bones)}</div>
      <div className="ik-board">{['trend', 'month', 'wait', 'why'].map(bones)}</div>
      <p className="sr-only" role="status">{label}</p>
    </>
  )
}

/** `error`: what the request threw. Refused is not a bad connection: the
 * server's own sentence says why, and trying again would not help. */
export function InsightsFailed({ onRetry, what = 'The dashboard', error = null }) {
  const refused = error?.response?.status === 403
  return (
    <div className="ik-card ik-failed" role="alert">
      <Glyph name="warning" size={22} />
      <b>{refused ? `${what} is not open for you yet` : `${what} did not load`}</b>
      <span>{refused ? detailMessage(error, 'Ask an admin for access.') : failureText(error)}</span>
      {!refused && <button type="button" className="ik-main-button" onClick={onRetry}>Try again</button>}
    </div>
  )
}
