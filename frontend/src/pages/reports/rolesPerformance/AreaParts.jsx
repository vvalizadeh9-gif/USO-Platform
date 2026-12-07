// Small pieces of the Area tab: the stage bar, the status pill and the
// "Pending formulas" disclosure.
import Icon from '../../../components/Icon'
import { Num } from './parts'
import { fmtCount, fmtRate } from './model'
import { STAGES, STATUS, stagePct } from './areaModel'

/** A 5px rounded bar: approved out of eligible. Full is drawn green. */
export function StageBar({ stages, stage, label }) {
  const pct = stagePct(stages, stage) ?? 0
  return (
    <span className={`ar-bar ar-bar-${stage}`} role="img"
      aria-label={label ?? `${fmtRate(pct)} approved`}>
      <span className="ar-bar-fill" style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
    </span>
  )
}

export function StatusPill({ status }) {
  const info = STATUS[status] ?? STATUS.ok
  return (
    <span className={`ar-status ar-status-${status}`}>
      <Icon name={info.icon} size={16} />
      {info.label}
    </span>
  )
}

/** The four equations, one card each, with the scope's own numbers. */
export function Formulas({ stages }) {
  return (
    <section className="ar-formulas" aria-label="Pending formulas">
      {STAGES.map((s) => (
        <div key={s.key} className="ar-formula">
          <p className="ar-formula-title">{s.label}</p>
          <p className="ar-formula-eq">{s.formula}</p>
          {stages && (
            <p className="ar-formula-nums">
              <Num>{fmtCount(stages[s.key].approved)}</Num> + <Num>{fmtCount(stages[s.key].pending)}</Num>
              {' = '}<Num><b>{fmtCount(stages.eligible)}</b></Num>
            </p>
          )}
        </div>
      ))}
    </section>
  )
}
