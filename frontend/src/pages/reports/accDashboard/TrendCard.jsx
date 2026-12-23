import InsightsCard, { Legend } from '../../../components/insights-kit/InsightsCard'
import { EachMonth, GapSinceStart } from '../../../components/insights-kit/TrendCharts'
import WordSwitch from '../../../components/insights-kit/WordSwitch'
import { basketName, monthFacts, streamOf } from './model'

function legendOf({ basket, planned }, done, allYears) {
  return [
    basket ? { mark: 'basket', label: basketName(allYears) } : { mark: 'tested', label: 'Drive-tested' },
    { mark: 'accepted', label: done },
    ...(planned ? [{ mark: 'plan', label: 'Plan' }, { mark: 'missed', label: 'Missed' }] : []),
  ]
}

/**
 * Month by month (year by year for all years): drive-tested and accepted
 * against the plan, or the gap since the project began. A contractor's
 * account has no gap view.
 */
export default function TrendCard({ model, stream, allYears, canSeeGap, view, onView, focus, onPick, undated }) {
  const { done } = streamOf(stream)
  const gapView = canSeeGap && view === 'gap'
  const factsOf = (month) => monthFacts(month, model, { done, gapView })
  const views = [{ value: 'month', label: allYears ? 'Each year' : 'Each month' }, { value: 'gap', label: 'Gap, cumulative' }]
  const Chart = gapView ? GapSinceStart : EachMonth
  return (
    <InsightsCard area="trend" title={allYears ? 'Year by year' : 'Month by month'}
      beside={!gapView && <Legend items={legendOf(model, done, allYears)} />}
      tools={canSeeGap && <WordSwitch small label="Chart" options={views} value={gapView ? 'gap' : 'month'} onChange={onView} />}>
      {undated && !gapView && (
        <p className="ik-undated" role="status">
          No approvals are dated this year yet. Dates come from the CPM letter dates (ICT BG, CRA BO) or from approvals made in UEP.
        </p>
      )}
      <Chart model={model} factsOf={factsOf} focus={focus} onPick={onPick} ends={['tested', stream === 'village' ? 'accepted' : 'approved']} />
    </InsightsCard>
  )
}
