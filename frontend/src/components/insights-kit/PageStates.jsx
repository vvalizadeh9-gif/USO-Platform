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

export function InsightsFailed({ onRetry, what = 'The dashboard' }) {
  return (
    <div className="ik-card ik-failed" role="alert">
      <Glyph name="warning" size={28} />
      <b>{what} did not load</b>
      <span>Check your connection, then try again.</span>
      <button type="button" className="ik-main-button" onClick={onRetry}>Try again</button>
    </div>
  )
}
