// The card a page shows while its data loads, or when it could not.
import Icon from '../../../components/Icon'
import './parts.css'

/**
 * A card with its own loading skeleton, error (with retry) and empty states.
 * The skeleton shows only before the first data: a refetch keeps the last
 * figures on screen, so the control that asked for it keeps its focus.
 */
export function RpCard({ loading, error, onRetry, empty, emptyText = 'Nothing to show yet.',
  className = '', label, children }) {
  let body = children
  if (error) {
    body = (
      <div className="rp-state rp-state-error" role="alert">
        <Icon name="warning--alt" size={16} />
        <span>{error}</span>
        {onRetry && (
          <button type="button" className="rp-retry" onClick={onRetry}>Retry</button>
        )}
      </div>
    )
  } else if (loading) body = <Skeleton />
  else if (empty) body = <p className="rp-state">{emptyText}</p>
  return (
    <section className={`rp-card ${className}`.trim()} aria-label={label}
      aria-busy={loading || undefined}>
      {body}
    </section>
  )
}

function Skeleton({ lines = 4 }) {
  return (
    <div className="rp-skeleton" aria-label="Loading">
      {Array.from({ length: lines }, (_, i) => (
        <span key={i} className="rp-skeleton-line" style={{ width: `${90 - i * 16}%` }} />
      ))}
    </div>
  )
}
