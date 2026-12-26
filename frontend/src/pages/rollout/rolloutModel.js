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

/** Insights › Map, CRA layer, with this CRA region selected. */
export const regionLink = (key) => `/reports/map?tab=cra&region=${encodeURIComponent(key)}`

/** "of all villages": what a step's pass rate is a share of. */
export const OF = { assigned: 'all villages', on_air: 'on air', dt_done: 'drive-tested' }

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

/** A share in words: never 100% while one is missing, never 0% once one is done. */
export function percent(part) {
  if (part > 0 && part < 0.005) return '<1%'
  return `${part < 1 ? Math.min(99, Math.round(part * 100)) : Math.round(part * 100)}%`
}

/** The steps with their share of the step before (`rate`) and of all villages (`part`). */
export function readSteps(steps) {
  const villages = Object.fromEntries(steps.map((step) => [step.key, step.villages]))
  return steps.map((step) => ({
    ...step,
    part: step.villages / (villages.assigned || 1),
    rate: step.base ? step.villages / (villages[step.base] || 1) : null,
  }))
}

const SHORT_OF = { assigned: 'all', on_air: 'on air', dt_done: 'tested' }

/** "71% of on air", short enough to stand inside a step of the chart. */
export const rateText = (step) => (step.rate === null ? 'all villages' : `${percent(step.rate)} of ${SHORT_OF[step.base]}`)

/** Under this many drive-tested villages a place is not ranked. */
const LOW_SAMPLE = 10

/** The highest and the lowest place of one approval (`ict` or `cra`), by its
 * share of the place's drive-tested villages; one of them where only one is left. */
export function endsOf(places, approval) {
  const ranked = places
    .filter((place) => place.dt_done >= LOW_SAMPLE)
    .map((place) => ({ key: place.key, name: place.name, done: place[approval], of: place.dt_done, rate: place[approval] / place.dt_done }))
    .sort((a, b) => b.rate - a.rate || a.name.localeCompare(b.name))
  return ranked.length > 1 ? { high: ranked[0], low: ranked.at(-1) } : { high: ranked[0] ?? null, low: null }
}

/** A tile against the part of its plan due by today, in the plan's own unit:
 * drive tests are planned in sites, approvals in villages. */
export function planWords({ now, sites, plan }) {
  const isSites = plan.unit === 'sites'
  const done = isSites ? sites : now
  const apart = done == null ? null : done - plan.due
  return {
    isBehind: apart < 0,
    text: apart === null ? '' : apart === 0 ? 'on plan' : `${formatNumber(Math.abs(apart))} ${apart > 0 ? 'ahead' : 'behind'}`,
    month: `plan ${formatNumber(plan.month)}${isSites ? ' sites' : ''}`,
    due: `Due by today: ${formatNumber(plan.due)} ${plan.unit}`,
  }
}

/** "08:40" in Tehran. */
export const clock = (iso) =>
  new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tehran' })
