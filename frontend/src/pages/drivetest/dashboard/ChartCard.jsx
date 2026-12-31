import { useState } from 'react'
import MonthPlot from '../../../components/insights-kit/MonthPlot'
import { between, pointsOf, scaleOf, smooth, zoomOf } from '../../../components/insights-kit/chartMath'
import { fmtCount } from '../../../components/insights-kit/format'
import { spoken } from '../../../components/insights-kit/periods'
import TabCard from './TabCard'
import { gapWords, inPageColours, toPlan } from './board'
import { basketName, monthFacts } from './model'

const columnsOf = (months, factsOf, marksOf) => months.map((month, i) => {
  const facts = factsOf(month)
  return { key: month.key, short: month.short, future: month.future, label: spoken(month.label, facts), tip: { title: month.label, rows: facts }, marks: marksOf(month, i) }
})

function Key({ tone, children }) {
  return <span><i className={`db-key db-${tone}`} />{children}</span>
}

/** What came in and what was done in each month as two bars, with the plan as a
 * mark. Acceptance draws its months with it too. How far the month is from it is written on the chosen month only; the
 * others say it in their tooltip. */
export function PairPlot({ months, factsOf, focus, onPick }) {
  const y = scaleOf(months.flatMap((m) => [m.future ? 0 : m.first, m.done, m.plan ?? 0]))
  const marks = (m, i) => {
    // The open month is measured by today; one that is still to come by its plan.
    const goal = m.goal ?? m.plan
    return (
      <span className="db-pair">
        {!m.future && <><i className="db-air" style={{ height: `${y(m.first)}%` }} /><i className="db-done" style={{ height: `${y(m.done)}%` }} /></>}
        {goal != null && <em className={m.future ? 'is-later' : undefined} style={{ bottom: `${y(goal)}%` }} />}
        {i === focus && m.gap != null && <b className={m.gap < 0 ? 'is-late' : undefined} style={{ bottom: `${y(Math.max(goal, m.done))}%` }}>{toPlan(m.gap)}</b>}
      </span>
    )
  }
  return <MonthPlot kind="blocks" columns={columnsOf(months, factsOf, marks)} focus={focus} onPick={onPick} />
}

/** The smallest band, in percent of the height, with room for its number. */
const ROOM = 17

/** All that is on air and all that is drive-tested since the project began. The
 * band between the two lines is the gap: what is still pending. */
function Gap({ months, model, focus, onPick }) {
  const y = zoomOf(months.flatMap((m) => [m.totalTested, m.totalDone]))
  const air = pointsOf(months, (m) => m.totalTested, y)
  const done = pointsOf(months, (m) => m.totalDone, y)
  const inside = months.every((m) => y(m.totalTested) - y(m.totalDone) > ROOM)
  const marks = (m) => (
    <>
      <u className="db-point-air" style={{ bottom: `${y(m.totalTested)}%` }} />
      <u className="db-point-done" style={{ bottom: `${y(m.totalDone)}%` }} />
      <b className={inside ? 'is-inside' : undefined} style={{ bottom: `${inside ? (y(m.totalTested) + y(m.totalDone)) / 2 : y(m.totalTested)}%` }}>{fmtCount(m.end)}</b>
    </>
  )
  return (
    <MonthPlot kind="totals" columns={columnsOf(months, (m) => inPageColours(monthFacts(m, model, true)), marks)} focus={focus} onPick={onPick}>
      <path className="db-band" d={between(air, done)} />
      <path className="db-line-air" d={smooth(air)} />
      <path className="db-line-done" d={smooth(done)} />
    </MonthPlot>
  )
}

/** The one big chart (UEP-122): what each month did, or the gap it left. */
export default function ChartCard({ model, year, hasGap, focus, onPick }) {
  const [chosen, setChosen] = useState('progress')
  const tab = hasGap ? chosen : 'progress'
  const allYears = year == null
  const months = model.months.filter((m) => !m.future)
  const words = gapWords(months, year)
  const last = months.at(-1)
  const tabs = [{ key: 'progress', name: allYears ? 'Progress each year' : 'Progress each month' }, ...(hasGap ? [{ key: 'gap', name: 'Gap' }] : [])]
  const legend = tab === 'gap' ? last && (
    <p className="ik-legend">
      <Key tone="line-air">On air <b>{fmtCount(last.totalTested)}</b></Key>
      <Key tone="line-done">Drive-tested <b>{fmtCount(last.totalDone)}</b></Key>
      {words && <span>{words.way} {words.by && <b>{words.by}</b>} {words.when}</span>}
    </p>
  ) : (
    <p className="ik-legend">
      <Key tone="air">{model.basket ? basketName(allYears) : 'On air'}</Key>
      <Key tone="done">Drive-tested</Key>
      {model.planned && <Key tone="plan">Plan</Key>}
    </p>
  )
  return (
    <TabCard heading={allYears ? 'Year by year' : 'Month by month'} area="chart" tabs={tabs} tab={tab} onTab={setChosen} beside={legend}>
      {tab === 'gap' ? <Gap months={months} model={model} focus={focus} onPick={onPick} /> : <PairPlot months={model.months} factsOf={(m) => inPageColours(monthFacts(m, model, false))} focus={focus} onPick={onPick} />}
    </TabCard>
  )
}
