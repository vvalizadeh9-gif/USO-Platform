// "How long they have waited" (UEP-48): a 4-part bar, Under 1 month to Over 6
// months, on the warm ramp (older is deeper), with each band's count and
// share. The bands come from the server (services/performance/waiting.py)
// and add up to the total; "No start date" is a fifth, grey part when present.
import { bandShares } from './insightsModel'

export default function AgeBands({ bands, title = 'How long they have waited', compact = false }) {
  const parts = bandShares(bands)
  const total = parts.reduce((sum, p) => sum + p.count, 0)
  return (
    <div className={`ins-ages${compact ? ' is-compact' : ''}`}>
      {title && <span className="ins-label">{title}</span>}
      <div className="ins-ages-bar" role="img"
        aria-label={`${title}: ${parts.map((p) => `${p.label} ${p.count}`).join(', ')}`}>
        {parts.map((p) => (
          <span key={p.key} className={`ins-age is-${p.key}`} style={{ flexGrow: p.count || 0.001 }}
            title={`${p.label}: ${p.count.toLocaleString('en-US')} (${p.pct}%)`} />
        ))}
      </div>
      {!compact && (
        <ul className="ins-ages-legend">
          {parts.map((p) => (
            <li key={p.key}>
              <i className={`ins-age is-${p.key}`} aria-hidden="true" />
              <span>{p.label}</span>
              <b className="num">{p.count.toLocaleString('en-US')}</b>
              <span className="ins-muted num">{total ? `${p.pct}%` : '—'}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
