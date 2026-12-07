// One entity in detail: eligible villages, the four stages with their
// equations, the main bottleneck, and its own CSV.
import { Link } from 'react-router-dom'
import Icon from '../../../components/Icon'
import { Drawer } from '../../../components/ui'
import { Num } from './parts'
import { fmtCount, fmtRate, gapsLink } from './model'
import { STAGES, stagePct } from './areaModel'
import { StageBar, StatusPill } from './AreaParts'

export default function AreaDrawer({ row, breakdown, onClose, onExport }) {
  if (!row) return null
  const stages = row.stages
  const neck = STAGES.find((s) => s.key === row.bottleneck)
  const neckPending = stages[neck.key].pending
  return (
    <Drawer
      open
      onClose={onClose}
      title={<span dir="auto">{row.name}</span>}
      footer={(
        <>
          {row.gaps_key && (
            <Link to={gapsLink(breakdown, row)} className="rp-button">Open in Lifecycle Gaps</Link>
          )}
          <button type="button" className="rp-button ar-primary" onClick={() => onExport(row)}>
            <Icon name="download" size={16} />Export entity CSV
          </button>
        </>
      )}
    >
      <div className="ar-drawer">
        <div className="ar-drawer-head">
          <p className="ar-drawer-eligible">
            <Num className="ar-drawer-figure">{fmtCount(stages.eligible)}</Num>
            <span>eligible (on-air) villages</span>
          </p>
          <StatusPill status={row.status} />
        </div>
        <ul className="ar-drawer-stages">
          {STAGES.map((s) => {
            const st = stages[s.key]
            const pct = stagePct(stages, s.key)
            return (
              <li key={s.key} className="ar-drawer-stage">
                <span className="ar-drawer-stage-top">
                  <span className="ar-drawer-stage-name">{s.label}</span>
                  <Num className="ar-slot-pct">{fmtRate(pct)}</Num>
                </span>
                <StageBar stages={stages} stage={s.key} label={`${s.label} ${fmtRate(pct)} approved`} />
                <span className="ar-drawer-eq">
                  <Num>{fmtCount(st.approved)}</Num> approved + <Num>{fmtCount(st.pending)}</Num> pending
                  {' = '}<Num><b>{fmtCount(stages.eligible)}</b></Num> eligible
                </span>
              </li>
            )
          })}
        </ul>
        <div className={`ar-neck ar-neck-${row.status}`}>
          <p className="ar-neck-title"><Icon name="warning--alt" size={16} />Main bottleneck: {neck.label}</p>
          <p className="ar-neck-text">
            <Num>{fmtCount(neckPending)}</Num> villages are still pending {neck.short}
            {stages.eligible > 0 && <>, <Num>{fmtRate((100 * neckPending) / stages.eligible)}</Num> of eligible</>}.
          </p>
        </div>
      </div>
    </Drawer>
  )
}
