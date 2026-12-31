import MonthPlot, { Box } from './MonthPlot'
import { pointsOf, scaleOf, smooth } from './chartMath'
import { fmtSigned } from './format'
import { spoken } from './periods'

/**
 * The month chart of a page. `model` is
 * { planned, basket, months: [{ key, label, short, future, first, done, plan,
 * goal, gap, end, totalTested, totalDone }] }: `first` is what came in (or, with
 * `basket`, what was there on day 1), `totalTested` its running total.
 * `factsOf(month)` gives the tooltip's rows.
 */

/** The months as the plot's columns, each with its facts as a tooltip and as
 * the button's name. */
function columnsOf(months, factsOf, marksOf) {
  return months.map((month) => {
    const facts = factsOf(month)
    return { key: month.key, short: month.short, future: month.future, label: spoken(month.label, facts), tip: { title: month.label, rows: facts }, marks: marksOf(month) }
  })
}

export function PlanLine({ months, y }) {
  const points = pointsOf(months, (m) => m.plan, y)
  // One planned month alone is a short line of its own.
  const curve = points.length === 1 ? `M${points[0][0] - 0.4},${points[0][1]}h0.8` : smooth(points)
  // Solid up to the open month, dotted after it.
  const past = points.filter(([x]) => !months[Math.floor(x)].future)
  const now = past.length ? past[past.length - 1][0] + (points.length === 1 ? 0.4 : 0) : 0
  return (
    <>
      <clipPath id="ik-plan-past"><rect x="0" y="-10" width={now} height="120" /></clipPath>
      <path className="ik-line-later" d={curve} />
      <path className="ik-line-plan" clipPath="url(#ik-plan-past)" d={curve} data-testid="plan-line" />
    </>
  )
}

/** Each month: what is done fills the column up to the plan line; what is missing
 * under the line is red. For one contractor the column is the basket. */
export function EachMonth({ model, factsOf, focus, onPick }) {
  const { months, planned, basket } = model
  const top = (m) => Math.max(m.future ? 0 : m.first, m.done, m.plan ?? 0)
  const y = scaleOf(months.map(top))
  const missed = (m) => planned && m.gap != null && m.gap < 0
  // The missed number is the only one always on the page.
  const marks = (m) => !m.future && (
    <>
      {!basket && <span className="ik-slim is-tested" style={{ height: `${y(m.first)}%` }} />}
      <span className="ik-tower">
        {basket && <Box mark="basket" height={y(m.first)} />}
        {missed(m) && <Box mark="missed" bottom={y(m.done)} height={y(m.goal) - y(m.done)} />}
        <Box mark="accepted" height={y(m.done)} />
      </span>
      {missed(m) && <b style={{ bottom: `${y(top(m))}%` }}>{fmtSigned(m.gap)}</b>}
    </>
  )
  return (
    <MonthPlot kind="blocks" columns={columnsOf(months, factsOf, marks)} focus={focus} onPick={onPick}>
      {planned && <PlanLine months={months} y={y} />}
    </MonthPlot>
  )
}
