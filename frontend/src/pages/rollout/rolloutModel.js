// Rollout today (UEP-55): the rules the page draws by. The numbers come from
// GET /kpi/rollout; nothing here counts a village.
import { formatNumber } from '../../lib/numbers'

/** The Insights page a funnel step opens (UEP-55 §3). */
export const STEP_LINK = {
  assigned: '/reports/drive-test',
  on_air: '/reports/drive-test',
  dt_done: '/reports/drive-test',
  ict_approved: '/reports/acceptance',
  cra_approved: '/reports/acceptance',
  both_approved: '/reports/acceptance',
}

/** Insights › Map with this province (its Persian key) selected. */
export const provinceLink = (key) => `/reports/map?province=${encodeURIComponent(key)}`

/** "of all villages": what a step's pass rate is a share of. */
export const OF = { assigned: 'all villages', on_air: 'on air', dt_done: 'drive-tested' }

const PARALLEL = new Set(['ict_approved', 'cra_approved'])
const GAP = 88
const MIN_BAR = 6
const RIBBONS = [
  ['assigned', 'on_air'], ['on_air', 'dt_done'],
  ['dt_done', 'ict_approved'], ['dt_done', 'cra_approved'],
  ['ict_approved', 'both_approved'], ['cra_approved', 'both_approved'],
]

/** The words over an ICT or CRA bar. */
const PAIR_LABEL = 76

/**
 * Where each bar and ribbon goes in a w×h box: five columns, ICT and CRA
 * stacked in the fourth as two parallel branches that rejoin in the fifth.
 * A bar's height is proportional to its villages.
 */
export function layout(steps, w, h) {
  const by = Object.fromEntries(steps.map((s) => [s.key, s]))
  const colW = w / 5
  const bw = Math.min(88, colW * 0.4)
  const top = 100
  const span = h - top - 40
  const mid = top + span / 2
  // ICT and CRA stand on each other with their own words: on a low screen all
  // bars get shorter together, so the pair stays inside the card.
  const pair = by.ict_approved.villages + by.cra_approved.villages
  const unit = Math.min(span / (by.assigned.villages || 1), Math.max(0, h - PAIR_LABEL - GAP - 4) / (pair || 1))
  const height = (key) => Math.max(MIN_BAR, unit * by[key].villages)
  const stack = height('ict_approved') + height('cra_approved') + GAP
  const pairTop = Math.max(PAIR_LABEL, Math.min(mid - stack / 2, h - stack - 4))
  const y = {
    ict_approved: pairTop + height('ict_approved') / 2,
    cra_approved: pairTop + stack - height('cra_approved') / 2,
  }
  const column = { assigned: 0, on_air: 1, dt_done: 2, ict_approved: 3, cra_approved: 3, both_approved: 4 }
  const bars = steps.map((s) => {
    const cy = y[s.key] ?? mid
    const x = colW * (column[s.key] + 0.5)
    const hh = height(s.key)
    return {
      step: s, x, cy, h: hh, top: cy - hh / 2, width: bw, parallel: PARALLEL.has(s.key),
      labelTop: PARALLEL.has(s.key) ? cy - hh / 2 - PAIR_LABEL : 0,
    }
  })
  const at = Object.fromEntries(bars.map((b) => [b.step.key, b]))
  const ribbons = RIBBONS.map(([from, to]) => {
    const a = at[from]
    const b = at[to]
    const x1 = a.x + bw / 2
    const x2 = b.x - bw / 2
    const m = (x1 + x2) / 2
    const [a1, a2] = [a.h / 2, b.h / 2]
    return {
      key: `${from}-${to}`,
      d: `M${x1},${a.cy - a1}C${m},${a.cy - a1} ${m},${b.cy - a2} ${x2},${b.cy - a2}L${x2},${b.cy + a2}C${m},${b.cy + a2} ${m},${a.cy + a1} ${x1},${a.cy + a1}Z`,
    }
  })
  return { bars, ribbons }
}

/** "69% of all villages" under a step, or null for the first one. */
export function passText(step) {
  if (step.pct == null) return null
  return `${Math.round(step.pct)}% of ${OF[step.base] ?? 'drive-tested'}`
}

/** What hovering or focusing a bar says. */
export function tipLines(step, total) {
  const lines = [`${formatNumber(step.villages)} villages`]
  // On air's pass rate already is its share of all villages: say it once.
  if (step.base !== null) lines.push(`${Math.round((step.villages / (total || 1)) * 100)}% of all villages`)
  if (step.base !== null && step.base !== 'assigned') lines.push(passText(step))
  if (step.this_month != null) lines.push(`${formatNumber(step.this_month)} this month`)
  return lines
}

/** The accessible name of a bar. */
export const stepLabel = (step, total) =>
  `${step.label}: ${tipLines(step, total).join(', ')}. Open in Insights`

/** A tile's change pill: arrow, percent and its spoken form; null when hidden. */
export function pill(delta) {
  if (delta == null) return null
  return { up: delta >= 0, text: `${Math.abs(delta)}%`, label: `${delta >= 0 ? 'Up' : 'Down'} ${Math.abs(delta)}% on last month` }
}

/** Bar heights (0–100) for a tile's six months; an unrecorded month is 0. */
export function sparkHeights(series) {
  const max = Math.max(1, ...series.map((v) => v ?? 0))
  return series.map((v) => ((v ?? 0) / max) * 100)
}

/** A province bar's width in percent of the list's top value (never invisible). */
export const barWidth = (value, max) => Math.max(3, (value / (max || 1)) * 100)

/** "08:40" in Tehran. */
export const clock = (iso) =>
  new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tehran' })
