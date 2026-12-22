/** What a card says until its own figures are there. */
export default function CardState({ error, onRetry }) {
  if (!error) return <p className="ik-note" role="status">Loading…</p>
  return (
    <div className="ik-note" role="alert">
      <p>This did not load.</p>
      <button type="button" className="ik-second-button" onClick={onRetry}>Try again</button>
    </div>
  )
}
