// A rate drawn as a ring that draws itself (UEP-48, the Map's panel), with
// "+n pts vs 64%" beside it when a national rate is given.
import CountUp from './CountUp'
import { gapPts } from './insightsModel'

const R = 30
const C = 2 * Math.PI * R

export default function RateRing({ value, label, national, band }) {
  const pct = value == null ? 0 : Math.max(0, Math.min(100, value))
  const gap = gapPts(value, national)
  return (
    <div className="ins-ring">
      <svg viewBox="0 0 76 76" aria-hidden="true">
        <circle cx="38" cy="38" r={R} className="ins-ring-track" />
        <circle cx="38" cy="38" r={R} className={`ins-ring-value${band != null ? ` cov-f${band}` : ''}`}
          style={{ strokeDasharray: C, '--c': C, '--off': C * (1 - pct / 100) }} />
      </svg>
      <div className="ins-ring-text">
        <span className="ins-label">{label}</span>
        <b className="ins-mid num">
          {value == null ? '—' : <><CountUp value={value} />%</>}
        </b>
        {gap != null && (
          <span className="ins-sub">
            <span className={`ins-pill ${gap >= 0 ? 'is-ok' : 'is-bad'}`}>{gap >= 0 ? '+' : '−'}{Math.abs(gap)} pts</span>
            {' '}vs {Math.round(national)}%
          </span>
        )}
      </div>
    </div>
  )
}
