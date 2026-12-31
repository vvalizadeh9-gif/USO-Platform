import InsightsCard, { Legend } from '../../../components/insights-kit/InsightsCard'
import WordSwitch from '../../../components/insights-kit/WordSwitch'
import { between, smooth } from '../../../components/insights-kit/chartMath'
import { fmtCount, fmtSigned } from '../../../components/insights-kit/format'
import { useTip } from '../../../components/insights-kit/tip'
import { basketName, monthFacts } from './model'
import useSize from '../../rollout/chart/useSize'
import '../../../styles/dt-trend.css'

/** Room for the month names, and over the tallest column for its number. */
const NAMES = 27, OVER = 32

/** What a month is held against: its plan where every month has one, else what came in. */
function readModel(model) {
  const seen = model.months.filter((m) => !m.future), byPlan = seen.every((m) => m.goal != null)
  return { byPlan, basket: model.basket, months: byPlan ? model.months : seen, aim: (m) => (m.future ? m.plan : byPlan ? m.goal : m.first) }
}
function legendOf({ byPlan, basket }, allYears) {
  return [
    ...(byPlan && !basket ? [{ mark: 'tested', label: 'On air' }] : []), { mark: 'accepted', label: 'Drive-tested' },
    byPlan ? { mark: 'missed', label: 'Missed' } : basket ? { mark: 'basket', label: basketName(allYears) } : { mark: 'missed', label: 'On air, not tested' },
  ]
}

/** Month by month: each column is the plan and the tests fill it. Gap,
 * cumulative: both totals since the project began, on the page's yellow. */
export default function DtTrend({ model, allYears, canSeeGap, view, onView, focus, onPick }) {
  const isGap = canSeeGap && view === 'gap', read = readModel(model)
  const views = [{ value: 'month', label: allYears ? 'Each year' : 'Each month' }, { value: 'gap', label: 'Gap, cumulative' }]
  const Chart = isGap ? GapLines : Columns
  return (
    <InsightsCard area={`trend${isGap ? ' is-yellow' : ''}`} title={allYears ? 'Year by year' : 'Month by month'}
      beside={!isGap && <Legend items={legendOf(read, allYears)} />}
      tools={canSeeGap && <WordSwitch small label="Chart" options={views} value={isGap ? 'gap' : 'month'} onChange={onView} />}>
      <Chart key={String(isGap)} model={model} read={read} focus={focus} onPick={onPick} />
    </InsightsCard>
  )
}

function Month({ month, at, facts, isAt, style, onPick, children }) {
  const tipOf = useTip()
  return (
    <button type="button" className={`dtt-month${month.future ? ' is-future' : ''}`} style={style} data-month={at} aria-pressed={isAt} onClick={onPick}
      aria-label={`${month.label}: ${facts.map((f) => `${f.label} ${f.value ?? ''}`.trim()).join(', ')}`} {...tipOf({ title: month.label, rows: facts })}>
      {children}<span className="ik-mon">{month.month ? month.label.split(' ')[0] : month.short}</span>
    </button>
  )
}

function pillOf(gap, { byPlan, basket }) {
  const n = fmtCount(Math.abs(gap))
  if (!gap) return byPlan ? 'On plan' : null
  if (byPlan) return `${n} ${gap < 0 ? 'behind' : 'ahead'}`
  return basket ? (gap < 0 ? `${n} left` : null) : `${n} ${gap < 0 ? 'more' : 'fewer'} pending`
}

function Columns({ model, read, focus, onPick }) {
  const { months, aim, byPlan, basket } = read, isAir = byPlan && !basket
  const top = Math.max(1, ...months.flatMap((m) => [aim(m), m.future ? 0 : m.done, isAir && !m.future ? m.onAir : 0]))
  const tall = (n) => ({ height: `calc((100% - ${NAMES + OVER}px) * ${n / top})` })
  return (
    <div className="dtt-columns">
      {months.map((m, i) => {
        const goal = aim(m), gap = m.future ? 0 : m.done - goal, high = Math.max(goal, m.future ? 0 : m.done), pill = m.open && pillOf(gap, read)
        return (
          <Month key={i} at={i} month={m} facts={monthFacts(m, model, false)} isAt={i === focus} onPick={() => onPick(i)}>
            {isAir && !m.future && <i className="dtt-air" style={tall(m.onAir)} />}
            <span className={`dtt-column${basket && !byPlan ? ' is-basket' : ''}`} style={tall(high)}>
              {m.future ? <b>{fmtCount(goal)}</b> : (
                <>
                  <i style={{ height: `${high ? m.done / high * 100 : 0}%` }}><b>{fmtCount(m.done)}</b></i>
                  {gap > 0 && <u style={{ bottom: `${goal / high * 100}%` }} />}
                  {pill ? <strong className="dtt-pill">{pill}</strong> : !m.open && gap !== 0 && !(basket && !byPlan) && <em className={gap > 0 ? 'is-over' : undefined}>{fmtSigned(gap)}</em>}
                </>
              )}
            </span>
          </Month>
        )
      })}
    </div>
  )
}

function GapLines({ model, focus, onPick }) {
  const [box, { w, h }] = useSize()
  const months = model.months.filter((m) => !m.future), step = (w - 110) / months.length, x = (i) => step * (i + 0.5)
  const all = months.flatMap((m) => [m.totalTested, m.totalDone]), least = Math.min(...all), most = Math.max(...all), low = Math.max(0, least - (most - least) * 0.12)
  const y = (n) => h - NAMES - 12 - (n - low) / Math.max(1, most - low) * (h - NAMES - 12 - 24)
  const air = months.map((m, i) => [x(i), y(m.totalTested)]), done = months.map((m, i) => [x(i), y(m.totalDone)])
  const last = months.length - 1, now = months[last]
  return (
    <div className="dtt-gap" ref={box} data-testid="gap-view">
      {w > 0 && now && (
        <>
          <svg width={w} height={h} aria-hidden="true" focusable="false">
            {months.map((m, i) => <line key={m.key} className="is-month-line" x1={x(i)} x2={x(i)} y1={8} y2={h - NAMES} />)}
            <line className="is-ground" x1={0} x2={w} y1={h - NAMES} y2={h - NAMES} />
            <path className="is-between" d={between(air, done)} />
            <path className="is-air" d={smooth(air)} />
            <path className="is-done" pathLength="1" d={smooth(done)} />
            {done.slice(0, -1).map(([a, b]) => <circle key={a} className="is-dot" cx={a} cy={b} r="4" />)}
            <circle className="is-air-now" cx={x(last)} cy={air[last][1]} r="6" />
            <circle className="is-done-now" cx={x(last)} cy={done[last][1]} r="6" />
          </svg>
          {months.map((m, i) => <Month key={i} at={i} month={m} facts={monthFacts(m, model, true)} isAt={i === focus} style={{ left: x(i) - step / 2, width: step }} onPick={() => onPick(i)} />)}
          {months.slice(0, step < 120 ? -2 : -1).map((m, i) => <span key={m.key} className="dtt-inside" style={{ left: x(i), top: (air[i][1] + done[i][1]) / 2 }}>{fmtCount(m.end)}</span>)}
          <strong className="dtt-pill" style={{ left: x(last) - 58, top: (air[last][1] + done[last][1]) / 2 }}>{fmtCount(now.end)} pending</strong>
          <p className="dtt-end" style={{ left: x(last) + 15, top: air[last][1] }}><b>{fmtCount(now.totalTested)}</b>On air</p>
          <p className="dtt-end" style={{ left: x(last) + 15, top: Math.max(done[last][1], air[last][1] + 42) }}><b>{fmtCount(now.totalDone)}</b>Drive-tested</p>
        </>
      )}
    </div>
  )
}
