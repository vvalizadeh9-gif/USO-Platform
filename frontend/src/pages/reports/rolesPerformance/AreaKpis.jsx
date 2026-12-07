// The four stage cards. A click spotlights that stage's column in the list
// below; a second click (or "Clear focus") lets it go.
import Icon from '../../../components/Icon'
import { Num } from './parts'
import { fmtCount, fmtRate } from './model'
import { STAGES, stagePct } from './areaModel'
import { StageBar } from './AreaParts'

export default function AreaKpis({ stages, focus, onFocus }) {
  return (
    <section className="ar-kpis" aria-label="Stages">
      {STAGES.map((s) => {
        const on = focus === s.key
        const st = stages[s.key]
        return (
          <button key={s.key} type="button" className="ar-kpi" aria-pressed={on}
            onClick={() => onFocus(on ? null : s.key)}>
            <span className="ar-kpi-head">
              <span className="ar-kpi-title">{s.label}</span>
              <Icon name={on ? 'close' : 'chevron--right'} size={16} className="ar-kpi-icon" />
            </span>
            <span className="ar-kpi-mid">
              <Num className="ar-kpi-pct">{fmtRate(stagePct(stages, s.key))}</Num>
              <StageBar stages={stages} stage={s.key} label={`${s.label} ${fmtRate(stagePct(stages, s.key))} approved`} />
            </span>
            <span className="ar-kpi-foot">
              <span>Approved <Num><b>{fmtCount(st.approved)}</b></Num></span>
              <span>Pending <Num><b>{fmtCount(st.pending)}</b></Num></span>
            </span>
          </button>
        )
      })}
    </section>
  )
}
