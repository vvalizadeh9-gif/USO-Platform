// ICT / CRA filing's status card (UEP-32 §2.2): the total of villages not
// approved, a stacked bar per bucket and the filter chips. A click filters
// the list; a second click, or Show all, clears it.
import { formatNumber } from '../../lib/numbers'
import { barSegments } from './panelModel'

export default function StatusCard({ groups, total, bucket, onBucket }) {
  const segments = barSegments(groups)
  const toggle = (key) => onBucket(bucket === key ? null : key)
  const dim = (key) => (bucket && bucket !== key ? ' is-dim' : '')
  return (
    <section className="fr-status" aria-label="Status">
      <div className="fr-status-total">
        <span className="fr-status-n">{formatNumber(total)}</span>
        <span className="fr-status-label">villages not approved</span>
      </div>
      <div className="fr-status-right">
        <div className="fr-bar" aria-hidden="true">
          {segments.map((s) => (
            <button
              key={s.key}
              type="button"
              tabIndex={-1}
              className={`fr-bar-seg${dim(s.key)}`}
              style={{ flexGrow: s.count, background: `var(${s.color})` }}
              onClick={() => toggle(s.key)}
            />
          ))}
        </div>
        <div className="fr-chips">
          {groups.filter((g) => g.chips.some((c) => c.count > 0)).map((g, gi) => (
            <div key={g.caption || gi} className="fr-chip-group">
              {g.caption && <span className="fr-chip-caption">{g.caption}</span>}
              {g.chips.filter((c) => c.count > 0).map((c) => (
                <button
                  key={c.key}
                  type="button"
                  className={`fr-chip${dim(c.key)}`}
                  aria-pressed={bucket === c.key}
                  onClick={() => toggle(c.key)}
                >
                  <i className="fr-chip-dot" style={{ background: `var(${c.color})` }} aria-hidden="true" />
                  {c.label}
                  <b>{formatNumber(c.count)}</b>
                </button>
              ))}
            </div>
          ))}
          {bucket && <button type="button" className="fr-link" onClick={() => onBucket(null)}>Show all</button>}
        </div>
      </div>
    </section>
  )
}
