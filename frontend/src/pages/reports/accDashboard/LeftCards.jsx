import AgeColumns from '../../../components/insights-kit/AgeColumns'
import Glyph from '../../../components/insights-kit/Glyph'
import InsightsCard, { Legend, RoundButton } from '../../../components/insights-kit/InsightsCard'
import RankedLines from '../../../components/insights-kit/RankedLines'
import { fmtCount } from '../../../components/insights-kit/format'
import { streamOf } from './model'

/** What is left is always as of today, so beside a past year it says so. */
const NowTag = ({ past }) => (past ? <span className="ik-tag">Now</span> : null)

/** How long the remaining has waited; `line` is the chosen line of the last
 * card, or null for everything. */
export function WaitingCard({ waiting, line, stream, unit, past, onClear, onOpen }) {
  const { bands, noDate, total } = waiting
  const count = fmtCount(total)
  return (
    <InsightsCard area="wait" title="Waiting time"
      beside={(
        <>
          {noDate > 0 && <span className="ik-quiet">{fmtCount(noDate)} with no date</span>}
          <NowTag past={past} />
        </>
      )}
      tools={(
        <>
          <span className="ik-quiet is-count">{count} remaining</span>
          <RoundButton glyph="arrow" label={line?.openName ? `See the ${line.openName.toLowerCase()} ${unit}` : `See ${count} ${unit}`} onClick={onOpen} />
        </>
      )}>
      <AgeColumns bands={bands} />
      {line ? (
        <p className="ik-legend">
          <button type="button" className="ik-chip" onClick={onClear}>
            <span>{line.name}</span><Glyph name="close" size={14} /><span className="sr-only">, show everything remaining again</span>
          </button>
        </p>
      ) : <Legend items={streamOf(stream).states.map(({ mark, name }) => ({ mark, label: name }))} />}
    </InsightsCard>
  )
}

/** Where it is stuck, or why it was rejected. A line filters Waiting time. */
export function CausesCard({ causes, picked, unit, past, onPick, onOpen }) {
  return (
    <InsightsCard area="why" title={causes.title} beside={<NowTag past={past} />}
      tools={<RoundButton glyph="arrow" label={`See the ${causes.openName.toLowerCase()} ${unit}`} onClick={onOpen} />}>
      {causes.lines.length > 0
        ? <RankedLines lines={causes.lines} selected={picked} onSelect={onPick} />
        : <p className="ik-note">Nothing is rejected.</p>}
    </InsightsCard>
  )
}
