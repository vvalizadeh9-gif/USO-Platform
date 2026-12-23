import MonthPlot, { Box } from './MonthPlot'
import { between, pointsOf, scaleOf, smooth, toGround, zoomOf } from './chartMath'
import { fmtCount, fmtSigned } from './format'
import { spoken } from './periods'

/**
 * The month chart of a dashboard, in its two views. `model` is
 * { planned, basket, months: [{ key, label, short, future, first, done, plan,
 * goal, gap, end, totalTested, totalDone }] }: `first` is what came in (or, with
 * `basket`, what was there on day 1), `totalTested` its running total.
 * `factsOf(month)` gives the tooltip's rows.
 */

/** The smallest band, in percent of the height, with room for a number. */
const ROOM_FOR_GAP = 19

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

const Fades = () => (
  <defs>
    <linearGradient id="ik-fade-accepted" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" className="ik-fade-accepted-top" /><stop offset="1" className="ik-fade-accepted-low" />
    </linearGradient>
    <linearGradient id="ik-fade-gap">
      <stop offset="0" className="ik-fade-gap-early" /><stop offset="1" className="ik-fade-gap-late" />
    </linearGradient>
  </defs>
)

/** Both running totals since the project began, named by `ends`; the band
 * between the two lines is the gap, with its number in every month. */
export function GapSinceStart({ model, factsOf, focus, onPick, ends }) {
  const months = model.months.filter((m) => !m.future)
  if (!months.length) return null
  const y = zoomOf(months.flatMap((m) => [m.totalTested, m.totalDone]))
  const tested = pointsOf(months, (m) => m.totalTested, y)
  const done = pointsOf(months, (m) => m.totalDone, y)
  const inside = months.every((m) => y(m.totalTested) - y(m.totalDone) > ROOM_FOR_GAP)
  const middle = (m) => (y(m.totalTested) + y(m.totalDone)) / 2
  const marks = (m) => (
    <>
      <u style={{ bottom: `${y(m.totalTested)}%` }} />
      <u className="is-accepted" style={{ bottom: `${y(m.totalDone)}%` }} />
      <b className={inside ? 'is-inside' : undefined} style={{ bottom: `${inside ? middle(m) : y(m.totalTested)}%` }}>{fmtCount(m.end)}</b>
    </>
  )
  const last = months[months.length - 1]
  return (
    <div className="ik-gap" data-testid="gap-view">
      <MonthPlot kind="totals" columns={columnsOf(months, factsOf, marks)} focus={focus} onPick={onPick}>
        <Fades />
        <path className="ik-fill-accepted" d={toGround(done)} />
        <path className="ik-fill-gap" d={between(tested, done)} />
        <path className="ik-line-tested" d={smooth(tested)} />
        <path className="ik-line-accepted" d={smooth(done)} />
      </MonthPlot>
      <div className="ik-ends" aria-hidden="true">
        <div style={{ '--at': middle(last) / 100 }}>
          <p><b>{fmtCount(last.totalTested)}</b> {ends[0]}</p>
          <p className="is-gap">Gap</p>
          <p><b>{fmtCount(last.totalDone)}</b> {ends[1]}</p>
        </div>
      </div>
    </div>
  )
}
