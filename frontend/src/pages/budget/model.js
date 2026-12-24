// Budget (UEP-92): the arithmetic and the words of the page. Every amount comes
// worked out from `GET /budget`, in billion rial; the page shows trillion rial (T).
import { shortName } from '../insights/map/coverageMap'
import IRAN from '../insights/map/iranMap.json'

/** What the allocated budget is compared with, each a part of the one before.
 * Assigned counts in the year of assignment, the others in the year whose
 * budget covers the site. */
export const STEPS = Object.freeze([
  { key: 'asg', name: 'Assigned budget', short: 'Assigned', missing: 'Not assigned', color: 'var(--uep-bu-assigned)' },
  { key: 'air', name: 'Used', short: 'Used', missing: 'Not used', color: 'var(--uep-ik-air)' },
  { key: 'dt', name: 'Drive test', short: 'Drive test', missing: 'Not drive tested', color: 'var(--uep-bu-tested)' },
  { key: 'ok', name: 'Accepted', short: 'Accepted', missing: 'Not accepted', color: 'var(--uep-ik-done)' },
  { key: 'dep', name: 'Depreciated', short: 'Depreciated', missing: 'Not depreciated', color: 'var(--uep-bu-depreciated)' },
])
export const stepOf = (key) => STEPS.find((s) => s.key === key)
/** What a province still has to do: `of` one step, `less` the next. */
export const GAPS = Object.freeze([
  { key: 'gdt', name: 'Not drive tested', color: 'var(--uep-bu-gap)', of: 'air', less: 'dt' },
  { key: 'gok', name: 'Not accepted', color: 'var(--uep-bu-gap)', of: 'dt', less: 'ok' },
  { key: 'gdep', name: 'Not depreciated', color: 'var(--uep-bu-gap)', of: 'ok', less: 'dep' },
])
export const INK = 'var(--uep-hm-ink)'
export const NEXT = 'var(--uep-ik-wait)'
export const BACK = 'var(--uep-ik-air-pale)'

/** Less than this is 0.0 T, so it is not drawn or named. */
export const SEEN = 50
const digits = (n) => ({ minimumFractionDigits: n, maximumFractionDigits: n })
export const inT = (bn) => (bn / 1000).toLocaleString('en-US', digits(1))
export const inT2 = (bn) => (bn / 1000).toLocaleString('en-US', digits(2))
export const count = (n) => n.toLocaleString('en-US')
export const add = (list) => list.reduce((t, v) => t + v, 0)
export const sumOf = (list, key) => list.reduce((t, r) => t + r[key], 0)
export const percent = (part, all) => (all > 0 ? `${Math.round((part / all) * 100)}%` : '–')

/** The answer of the server, turned so that a chart can take one amount: `steps.years.air[i]`. */
export function viewOf(data) {
  const { years, rows, steps } = data
  const by = (pick) => Object.fromEntries(STEPS.map(({ key }) => [key, pick(key)]))
  return {
    years, rows,
    allocated: sumOf(rows, 'budget'),
    steps: {
      total: steps.total, extraTotal: steps.total.extra,
      years: by((k) => steps.years.map((y) => y[k])), extra: by((k) => steps.years.map((y) => y.extra[k])),
    },
    provinces: data.provinces,
  }
}

/** The year the page opens with: this year, or the last one before it. */
export const firstYear = (data) => data.years.filter((y) => y <= data.current_year).at(-1) ?? data.years.at(-1)

/** The gaps between the ticked amounts, from the allocated budget down. Together
 * they are allocated minus the last amount. Assigned counts in another year than
 * the rest, so it is only compared with the allocated budget. */
export function gapsOf({ rows, steps, shown }) {
  const plan = rows.map((r) => r.budget)
  let before = plan
  return shown.map((s) => {
    const mine = steps.years[s.key], from = s.key === 'asg' ? plan : before
    if (s.key !== 'asg') before = mine
    return { key: s.key, name: s.missing, years: mine.map((v, i) => from[i] - v) }
  })
}
/** The place of a gap's biggest year; -1 when there is no gap to see. */
export function biggest(gap) {
  const top = Math.max(...gap.years)
  return top >= SEEN ? gap.years.indexOf(top) : -1
}
/** The biggest gap in one line. */
export function says({ years, allocated, ...view }) {
  const found = gapsOf(view).filter((g) => g.key !== 'asg' || view.shown.length === 1)
    .map((gap) => ({ gap, at: biggest(gap) })).filter((f) => f.at >= 0)
    .sort((a, b) => b.gap.years[b.at] - a.gap.years[a.at])[0]
  return found
    ? `Biggest gap: ${years[found.at]}, ${inT(found.gap.years[found.at])} T ${found.gap.name.toLowerCase()}`
    : `${inT(allocated)} T allocated in ${years.length} years`
}
/** The marks under the chart: `[look, label, colour]`. */
export const keysOf = ({ shown, rows, steps }) => [
  ['line', 'Allocated'],
  ...(shown.length ? [['gap', 'Gap'], ['stripe', 'Extra cost']] : []),
  ...(shown.some((s) => s.key === 'air') ? [['fill', 'To next year', NEXT], ['fill', 'Back a year', BACK]] : []),
  ...(shown.some((s) => s.key === 'asg') && rows.some((r, i) => steps.years.asg[i] - r.budget >= SEEN) ? [['plus', 'Over']] : []),
]

// ---------------------------------------------------------------- Provinces
const NOTHING = { ...Object.fromEntries(STEPS.map((s) => [s.key, 0])), extra: Object.fromEntries(STEPS.map((s) => [s.key, 0])), jobs: 0 }
const withGaps = (p) => ({ ...p, ...Object.fromEntries(GAPS.map((g) => [g.key, p[g.of] - p[g.less]])) })

/** Every province in one budget year, or in all of them (`at` null): those of the
 * map, and any other the sites are in. */
export function provincesOf(provinces, at) {
  const ids = new Set([...Object.keys(IRAN.provinces), ...Object.keys(provinces)])
  return [...ids].map((id) => {
    const own = provinces[id], figures = own && (at == null ? own.total : own.years[at])
    return withGaps({ ...(figures ?? NOTHING), id, name: shortName(IRAN.provinces[id]?.en ?? id) })
  })
}
/** Several provinces as one. */
export const together = (list) => withGaps({
  jobs: sumOf(list, 'jobs'),
  ...Object.fromEntries(STEPS.map(({ key }) => [key, sumOf(list, key)])),
  extra: Object.fromEntries(STEPS.map(({ key }) => [key, add(list.map((p) => p.extra[key]))])),
})
