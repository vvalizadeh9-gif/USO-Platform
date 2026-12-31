import { PairPlot } from '../../drivetest/dashboard/ChartCard'
import TabCard from '../../drivetest/dashboard/TabCard'
import { inPageColours } from '../../drivetest/dashboard/board'
import { monthFacts, streamOf } from './model'

const NO_DATES = 'No approvals are dated this year yet. Dates come from the CPM letters or from approvals made in UEP.'

/** What was drive-tested and what was accepted in each month, with the plan as
 * a mark (UEP-123). `undated`: the year has no approval with a date to draw. */
export default function ChartCard({ model, stream, allYears, focus, onPick, undated }) {
  const { done } = streamOf(stream)
  const facts = (month) => inPageColours(monthFacts(month, model, { done, gapView: false }))
  const beside = undated ? <p className="db-old" role="status">{NO_DATES}</p> : (
    <p className="ik-legend">
      <span><i className="db-key db-air" />Drive-tested</span>
      <span><i className="db-key db-done" />{done}</span>
      {model.planned && <span data-testid="plan-key"><i className="db-key db-plan" />Plan</span>}
    </p>
  )
  const name = allYears ? 'Progress each year' : 'Progress each month'
  return (
    <TabCard heading={allYears ? 'Year by year' : 'Month by month'} area="chart" tabs={[{ key: 'progress', name }]} tab="progress" beside={beside}>
      <PairPlot months={model.months} factsOf={facts} focus={focus} onPick={onPick} />
    </TabCard>
  )
}
