import AgeColumns from '../../../components/insights-kit/AgeColumns'
import Glyph from '../../../components/insights-kit/Glyph'
import InsightsCard, { Legend, RoundButton } from '../../../components/insights-kit/InsightsCard'
import RankedLines from '../../../components/insights-kit/RankedLines'
import { fmtCount } from '../../../components/insights-kit/format'
import { WAITING_LEGEND } from './model'

/** What is pending is always as of today, so beside a past year it says so. */
const NowTag = ({ past }) => (past ? <span className="ik-tag">Now</span> : null)

/** How long the pending has waited, everything or one reason. */
export function WaitingCard({ waiting: { bands, noDate, total }, reason, unit, past, onClear, onOpen }) {
  return (
    <InsightsCard area="wait" title="Waiting time" beside={<NowTag past={past} />}
      sub={`${fmtCount(total)} pending${noDate ? `, ${fmtCount(noDate)} no start date` : ''}`}
      tools={<RoundButton glyph="arrow" label={reason ? `See the ${unit} of ${reason}` : `See the pending ${unit}`} onClick={onOpen} />}>
      <AgeColumns bands={bands} />
      {reason ? (
        <p className="ik-legend">
          <button type="button" className="ik-chip" aria-label={`${reason}, show all pending again`} onClick={onClear}>
            <span>{reason}</span><Glyph name="close" size={14} />
          </button>
        </p>
      ) : <Legend items={WAITING_LEGEND} />}
    </InsightsCard>
  )
}

/** Why sites are problematic. A line filters Waiting time. */
export function ReasonsCard({ lines, picked, unit, past, onPick, onOpen }) {
  return (
    <InsightsCard area="why" title="Why problematic" beside={<NowTag past={past} />}
      tools={<RoundButton glyph="arrow" label={`See the problematic ${unit}`} onClick={onOpen} />}>
      {lines.length > 0
        ? <RankedLines lines={lines} selected={picked} onSelect={onPick} />
        : <p className="ik-note">No problematic sites</p>}
    </InsightsCard>
  )
}
