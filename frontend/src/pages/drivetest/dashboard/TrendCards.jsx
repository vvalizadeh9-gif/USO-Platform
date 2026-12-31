import InsightsCard from '../../../components/insights-kit/InsightsCard'
import MonthPlot from '../../../components/insights-kit/MonthPlot'
import { between, pointsOf, scaleOf, smooth, zoomOf } from '../../../components/insights-kit/chartMath'
import { fmtCount } from '../../../components/insights-kit/format'
import { spoken } from '../../../components/insights-kit/periods'
import { gapWords, inPageColours, namedGaps, toPlan } from './board'
import { basketName, monthFacts } from './model'

const columnsOf = (months, model, marksOf, gapView = false) => months.map((month, i) => {
  const facts = inPageColours(monthFacts(month, model, gapView))
  return { key: month.key, short: month.short, future: month.future, label: spoken(month.label, facts), tip: { title: month.label, rows: facts }, marks: marksOf(month, i) }
})

function Key({ items }) {
  return <p className="ik-legend">{items.map(({ tone, name }) => <span key={name}><i className={`db-key is-${tone}`} />{name}</span>)}</p>
}

/** What went on air and what was drive-tested in each month, with the plan as a
 * mark over it and how far the month is from it. */
export function ProgressCard({ model, allYears, focus, onPick }) {
  const { months, planned, basket } = model
  const y = scaleOf(months.flatMap((m) => [m.future ? 0 : m.first, m.done, m.plan ?? 0]))
  const marks = (m) => {
    // The open month is measured by today; one that is still to come by its plan.
    const goal = m.goal ?? m.plan
    return (
      <span className="db-pair">
        {!m.future && <><i className="is-air" style={{ height: `${y(m.first)}%` }} /><i className="is-done" style={{ height: `${y(m.done)}%` }} /></>}
        {goal != null && <u className={m.future ? 'is-later' : undefined} style={{ bottom: `${y(goal)}%` }} />}
        {!m.future && m.gap != null && <b className={m.gap < 0 ? 'is-late' : undefined} style={{ bottom: `${y(Math.max(goal, m.done))}%` }}>{toPlan(m.gap)}</b>}
      </span>
    )
  }
  const key = [
    { tone: 'air', name: basket ? basketName(allYears) : 'On air' }, { tone: 'done', name: 'Drive-tested' },
    ...(planned ? [{ tone: 'plan', name: 'Plan, and how far from it' }] : []),
  ]
  return (
    <InsightsCard area="progress" title={allYears ? 'Progress each year' : 'Progress each month'} beside={<Key items={key} />}>
      <MonthPlot kind="blocks" columns={columnsOf(months, model, marks)} focus={focus} onPick={onPick} />
    </InsightsCard>
  )
}

/** The smallest band, in percent of the height, with room for its number. */
const ROOM = 17

/** All that is on air and all that is drive-tested since the project began. The
 * band between the two lines is the gap: what is still pending. */
export function GapCard({ model, year, focus, onPick }) {
  const months = model.months.filter((m) => !m.future)
  const words = gapWords(months, year)
  const last = months.at(-1)
  const y = zoomOf(months.flatMap((m) => [m.totalTested, m.totalDone]))
  const air = pointsOf(months, (m) => m.totalTested, y)
  const done = pointsOf(months, (m) => m.totalDone, y)
  const inside = months.every((m) => y(m.totalTested) - y(m.totalDone) > ROOM)
  const named = namedGaps(months.length, focus)
  const marks = (m, i) => named.includes(i) && (
    <b style={{ bottom: `${inside ? (y(m.totalTested) + y(m.totalDone)) / 2 : y(m.totalTested)}%` }} className={inside ? 'is-inside' : undefined}>{fmtCount(m.end)}</b>
  )
  return (
    <InsightsCard area="gap" title="Gap" beside={words && <p className="db-grew">{words.way}{!words.none && <> <b>{words.by}</b></>} {words.when}</p>}>
      {last && (
        <>
          <p className="ik-legend">
            <span><i className="db-key is-line-air" />On air <b>{fmtCount(last.totalTested)}</b></span>
            <span><i className="db-key is-line-done" />Drive-tested <b>{fmtCount(last.totalDone)}</b></span>
          </p>
          <MonthPlot kind="totals" columns={columnsOf(months, model, marks, true)} focus={focus} onPick={onPick}>
            <path className="db-band" d={between(air, done)} />
            <path className="db-line-air" d={smooth(air)} />
            <path className="db-line-done" d={smooth(done)} />
          </MonthPlot>
        </>
      )}
    </InsightsCard>
  )
}
