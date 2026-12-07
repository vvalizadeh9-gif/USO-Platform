// The breakdown as card-rows: the entity and its status, then the four
// stages side by side. A row opens the detail drawer. Only this list scrolls.
import Icon from '../../../components/Icon'
import { Num } from './parts'
import { fmtCount, fmtRate } from './model'
import { STAGES, alertOf, stagePct } from './areaModel'
import { StageBar, StatusPill } from './AreaParts'

export default function AreaList({ rows, focus, noun, onOpen, empty }) {
  return (
    <section className="ar-list" aria-label={`Stages by ${noun}`}>
      <div className="ar-grid ar-list-head" aria-hidden="true">
        <span className="ar-col-entity">{noun}</span>
        {STAGES.map((s) => (
          <span key={s.key} className={colClass(focus, s.key)}>{s.label}</span>
        ))}
        <span />
      </div>
      {rows.length === 0 ? (
        <p className="ar-empty">{empty}</p>
      ) : (
        <ol className="ar-rows">
          {rows.map((row) => (
            <li key={row.name}>
              <button type="button" className="ar-grid ar-row" onClick={() => onOpen(row)}
                aria-label={`${row.name}: open details`}>
                <span className="ar-col-entity ar-entity">
                  <span className="ar-name" dir="auto">{row.name}</span>
                  <StatusPill status={row.status} />
                </span>
                {STAGES.map((s) => <StageSlot key={s.key} row={row} stage={s} focus={focus} />)}
                <Icon name="chevron--right" size={16} className="ar-chevron" />
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

function colClass(focus, key) {
  if (!focus) return 'ar-slot'
  return `ar-slot ${focus === key ? 'ar-slot-focus' : 'ar-slot-dim'}`
}

function StageSlot({ row, stage, focus }) {
  const st = row.stages[stage.key]
  const pct = stagePct(row.stages, stage.key)
  const alert = alertOf(row, stage.key)
  return (
    <span className={colClass(focus, stage.key)}>
      <span className="ar-slot-top">
        <Num className="ar-slot-approved">{fmtCount(st.approved)}</Num>
        <Num className="ar-slot-pct">{fmtRate(pct)}</Num>
      </span>
      <StageBar stages={row.stages} stage={stage.key}
        label={`${stage.label} ${fmtRate(pct)} approved`} />
      <span className={`ar-pending${alert ? ` ar-pending-${alert}` : ''}`}>
        <Num>{fmtCount(st.pending)}</Num> pending
      </span>
    </span>
  )
}
