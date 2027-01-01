import { BACK, INK, NEXT, SEEN, STEPS, add, biggest, gapsOf, inT } from './model'
import { Plot } from './plot'

/** Extra cost is drawn in stripes of its step's colour. */
const stripes = (key) => `url(#budget-stripes-${key})`
const Stripes = () => (
  <defs>
    {STEPS.map(({ key, color }) => (
      <pattern key={key} id={`budget-stripes-${key}`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="6" height="6" fill="var(--uep-hm-card)" /><rect width="6" height="6" fill={color} opacity=".28" /><rect width="3" height="6" fill={color} />
      </pattern>
    ))}
  </defs>
)

/** The names at the left, the totals at the right. */
const LEFT = 114, RIGHT = 58

/** A gap of one year under its column; the year with the biggest one is marked. */
function GapCell({ gap, i, x, y, line }) {
  const v = gap.years[i], over = v <= -SEEN, seen = v >= SEEN
  return (
    <g>
      {biggest(gap) === i && <rect className="bu-most" x={x - 21} y={y - line + 5.5} width={42} height={line - 2} rx={6} />}
      <text className={`bu-amount${seen && biggest(gap) === i ? ' is-gap' : ''}${!seen && !over ? ' is-none' : ''}`} x={x} y={y} textAnchor="middle">{seen && inT(v)}{over && `+${inT(-v)}`}{!seen && !over && '–'}</text>
    </g>
  )
}

/** The frame of both designs: the chart on top, and under each year its
 * allocated budget and its gaps. `place` gives each year its x and width. */
function Frame({ view, label, place, children }) {
  const { rows, at, press, tipOf, allocated } = view, gaps = gapsOf(view)
  return (
    <Plot label={label}>{(w, h) => {
      const line = h < 300 ? 17 : 20, base = h - line * (gaps.length + 2) - 8
      const columns = place(LEFT, w - RIGHT), rowAt = (n) => base + line * (n + 1)
      return (
        <>
          <Stripes />
          <rect className="bu-now" x={0} y={0} width={columns[at].w + 6} height={h} rx={10} style={{ transform: `translateX(${columns[at].x - 3}px)` }} />
          <text className="bu-label is-soft" x={0} y={rowAt(0)}>Year</text>
          <text className="bu-label is-soft" x={w} y={rowAt(0)} textAnchor="end">All years</text>
          <text className="bu-label" x={0} y={rowAt(1)}>Allocated</text>
          <text className="bu-amount" x={w} y={rowAt(1)} textAnchor="end">{inT(allocated)}</text>
          {gaps.map((gap, n) => (
            <g key={gap.key}>
              <line className="bu-rule" x1={0} x2={w} y1={rowAt(n + 1) + 5} y2={rowAt(n + 1) + 5} />
              <text className="bu-label" x={0} y={rowAt(n + 2)}>{gap.name}</text>
              <text className="bu-amount" x={w} y={rowAt(n + 2)} textAnchor="end">{inT(add(gap.years))}</text>
            </g>
          ))}
          {rows.map((r, i) => {
            const column = columns[i], mid = column.x + column.w / 2
            return (
              <g key={r.year} className="bu-year" {...press(i)} {...tipOf(i)}>
                <rect x={column.x} y={0} width={column.w} height={h} fill="transparent" />
                <text className={`bu-when ${at === i ? 'is-strong' : ''}`} x={mid} y={rowAt(0)} textAnchor="middle">{r.year}</text>
                <text className="bu-amount" x={mid} y={rowAt(1)} textAnchor="middle">{inT(r.budget)}</text>
                {gaps.map((gap, n) => <GapCell key={gap.key} gap={gap} i={i} x={mid} y={rowAt(n + 2)} line={line} />)}
                {children({ r, i, column, mid, base, gaps })}
              </g>
            )
          })}
        </>
      )
    }}</Plot>
  )
}

/** What the sites of a year need over its budget, on top of the used bar. */
function Over({ r, x, w, y }) {
  const parts = [[r.next, NEXT], [r.sent_back, BACK]].filter(([amount]) => amount >= SEEN)
  let up = r.used
  return parts.map(([amount, color], i) => {
    const low = y(up)
    up += amount
    return (
      <g key={color}>
        <rect x={x} width={w} y={y(up)} height={Math.max(1, low - y(up) - 3)} rx={3} fill={color} />
        {i === parts.length - 1 && w > 24 && <text className="bu-amount" x={x + w / 2} y={y(up) - 5} textAnchor="middle">+{inT(add(parts.map(([a]) => a)))}</text>}
      </g>
    )
  })
}

/** One amount of one year; the dashed part on top is the gap to the amount before it. */
function Bar({ step, amount, extra, gap, x, w, y, base }) {
  const top = y(amount), tall = top - y(amount + gap)
  return (
    <>
      {amount >= SEEN && <rect x={x} width={w} y={top} height={base - top} rx={2} fill={step.color} />}
      {extra >= SEEN && <rect x={x} width={w} y={top} height={y(amount - extra) - top} fill={stripes(step.key)} />}
      {gap >= SEEN && tall > 3 && <rect className="bu-gap" x={x + 0.75} width={w - 1.5} y={top - tall + 1} height={tall - 2} rx={3} fill={step.color} stroke={step.color} />}
      {gap >= SEEN && tall > 19 && w > 30 && <text className="bu-amount is-gap" x={x + w / 2} y={top - tall / 2 + 5} textAnchor="middle">{inT(gap)}</text>}
    </>
  )
}

const BAR_GAP = 3, WIDEST_BAR = 44, FIVE = 5000

/** One bar for each amount, as high as it is, beside the budget line of its year. */
export function Bars(view) {
  const { rows, steps, shown } = view
  const most = Math.max(...rows.map((r, i) => Math.max(r.budget, r.used + r.next + r.sent_back, steps.years.asg[i])))
  const top = Math.max(FIVE, Math.ceil(most / FIVE) * FIVE)
  const place = (x0, x1) => {
    const slot = (x1 - x0) / rows.length
    return rows.map((_, i) => ({ x: x0 + slot * i + 3, w: slot - 6 }))
  }
  return (
    <Frame view={view} label="Allocated budget of each year, the amounts and the gaps" place={place}>{({ r, i, column: c, base, gaps }) => {
      const y = (v) => base - (v / top) * (base - 18), n = Math.max(1, shown.length)
      const w = Math.min(WIDEST_BAR, (c.w - 6) / n - BAR_GAP), x0 = c.x + (c.w - n * (w + BAR_GAP) + BAR_GAP) / 2
      return (
        <>
          <line className="bu-zero" x1={c.x - 3} x2={c.x + c.w + 3} y1={base} y2={base} />
          {shown.map((step, k) => {
            const x = x0 + k * (w + BAR_GAP)
            return (
              <g key={step.key} className="bu-step" style={{ '--d': `${i * 8 + k * 16}ms` }}>
                <Bar step={step} amount={steps.years[step.key][i]} extra={steps.extra[step.key][i]} gap={gaps[k].years[i]} {...{ x, w, y, base }} />
                {step.key === 'air' && <Over {...{ r, x, w, y }} />}
              </g>
            )
          })}
          <line className="bu-plan" x1={c.x + 2} x2={c.x + c.w - 2} y1={y(r.budget)} y2={y(r.budget)} />
        </>
      )
    }}</Frame>
  )
}

const NARROWEST = 44, TILE_GAP = 4, HEAD = 24, LETTER = 7.3

/** As wide as the budget of its year; the years too small to read are drawn wider than their share. */
function widths(rows, allocated, x0, x1) {
  const room = x1 - x0 - TILE_GAP * (rows.length - 1)
  const small = new Set(rows.filter((r) => (r.budget / allocated) * room < NARROWEST))
  const perBudget = (room - small.size * NARROWEST) / (allocated - add([...small].map((r) => r.budget)) || 1)
  let x = x0
  return rows.map((r) => {
    const column = { x, w: small.has(r) ? NARROWEST : r.budget * perBudget }
    x += column.w + TILE_GAP
    return column
  })
}

/** One band of a year: from its own amount down to the next one. The last amount is solid. */
function Band({ step, next, y0, y1, c }) {
  const tall = y1 - y0, last = !next && step.key, extra = step.key ? step.extra : 0, share = extra / (step.amount || 1)
  const fits = (text) => 12 + text.length * LETTER < c.w * (1 - share), gap = next ? step.amount - next.amount : 0
  if (step.amount < SEEN || tall <= 0.5) return null
  return (
    <g>
      {step.key && <rect className={last ? '' : 'bu-pale'} x={c.x} width={c.w} y={y0} height={tall} rx={last ? 5 : 0} fill={step.color} />}
      {extra >= SEEN && <rect opacity={last ? 1 : 0.4} x={c.x + c.w * (1 - share)} width={c.w * share} y={y0} height={tall} fill={stripes(step.key)} />}
      {step.key && !last && <rect x={c.x} width={c.w} y={y0} height={3} fill={step.color} />}
      {gap >= SEEN && tall > 17 && (
        <text className="bu-amount is-gap" x={c.x + 7} y={y0 + (tall > 26 ? 19 : tall / 2 + 5)}>
          {inT(gap)}{fits(`${inT(gap)} ${next.missing}`) && <tspan className="bu-what"> {next.missing.toLowerCase()}</tspan>}
        </text>
      )}
      {last && tall > 17 && <text className="bu-inside" x={c.x + 7} y={y0 + 17}>{inT(step.amount)}{fits(`${inT(step.amount)} ${step.short}`) && ` ${step.short.toLowerCase()}`}</text>}
    </g>
  )
}

/** The whole allocated budget as one area: width is the year's budget, height how far the money got. The pale parts are the gaps. */
export function BudgetMap(view) {
  const { rows, steps, shown, allocated } = view
  const layers = shown.filter((s) => s.key !== 'asg'), assigned = shown.some((s) => s.key === 'asg'), used = shown.some((s) => s.key === 'air')
  return (
    <Frame view={view} label="The allocated budget as one area, with the gaps" place={(x0, x1) => widths(rows, allocated, x0, x1)}>{({ r, i, column: c, mid, base }) => {
      const level = (v) => base - (r.budget > 0 ? Math.min(1, v / r.budget) : 0) * (base - HEAD), over = r.next + r.sent_back
      const bands = [{ amount: r.budget }, ...layers.map((s) => ({ ...s, amount: steps.years[s.key][i], extra: steps.extra[s.key][i] }))]
      return (
        <g className="bu-tile" style={{ '--d': `${i * 12}ms` }}>
          <rect className="bu-ground" x={c.x} width={c.w} y={HEAD} height={base - HEAD} rx={6} />
          {bands.map((step, n) => <Band key={step.key ?? 'budget'} step={step} next={bands[n + 1]} y0={level(step.amount)} y1={bands[n + 1] ? level(bands[n + 1].amount) : base} c={c} />)}
          {assigned && <line className="bu-assigned" x1={c.x} x2={c.x + c.w} y1={level(steps.years.asg[i])} y2={level(steps.years.asg[i])} />}
          <line x1={c.x} x2={c.x + c.w} y1={HEAD} y2={HEAD} stroke={INK} strokeWidth={3} />
          {used && over >= SEEN && (
            <g>
              <rect x={mid - 22} y={0} width={44} height={19} rx={7} fill={r.next >= SEEN ? NEXT : BACK} />
              <text className="bu-amount" x={mid} y={14} textAnchor="middle">+{inT(over)}</text>
            </g>
          )}
        </g>
      )
    }}</Frame>
  )
}
