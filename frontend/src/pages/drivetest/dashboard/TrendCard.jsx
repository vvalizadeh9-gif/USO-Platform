import InsightsCard, { Legend } from '../../../components/insights-kit/InsightsCard'
import { EachMonth, GapSinceStart } from '../../../components/insights-kit/TrendCharts'
import WordSwitch from '../../../components/insights-kit/WordSwitch'
import { basketName, monthFacts } from './model'

const legendOf = ({ basket, planned }, allYears) => [
  basket ? { mark: 'basket', label: basketName(allYears) } : { mark: 'tested', label: 'On air' },
  { mark: 'accepted', label: 'Drive-tested' },
  ...(planned ? [{ mark: 'plan', label: 'Plan' }, { mark: 'missed', label: 'Missed' }] : []),
]

/** Month by month (year by year for all years) against the plan, or the gap
 * since the project began. A contractor's account has no gap view. */
export default function TrendCard({ model, allYears, canSeeGap, view, onView, focus, onPick }) {
  const gapView = canSeeGap && view === 'gap'
  const views = [{ value: 'month', label: allYears ? 'Each year' : 'Each month' }, { value: 'gap', label: 'Gap, cumulative' }]
  const Chart = gapView ? GapSinceStart : EachMonth
  return (
    <InsightsCard area="trend" title={allYears ? 'Year by year' : 'Month by month'}
      beside={!gapView && <Legend items={legendOf(model, allYears)} />}
      tools={canSeeGap && <WordSwitch small label="Chart" options={views} value={gapView ? 'gap' : 'month'} onChange={onView} />}>
      <Chart model={model} factsOf={(month) => monthFacts(month, model, gapView)} focus={focus} onPick={onPick} ends={['on air', 'tested']} />
    </InsightsCard>
  )
}
