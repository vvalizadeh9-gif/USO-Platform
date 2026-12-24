// Budget (UEP-92): the arithmetic and the words of the page. Every amount comes
// worked out from `GET /budget`, in billion rial; the page shows trillion rial (T).
import { shortName } from '../insights/map/coverageMap'
import IRAN from '../insights/map/iranMap.json'

/** The two rules of the count that the page can change. */
export const DATES = [{ value: 'onair', label: 'Price by on-air date' }, { value: 'assigned', label: 'Price by assignment date' }]
export const MOVED = [{ value: 'new', label: 'Moved at new price' }, { value: 'same', label: 'Moved at same price' }]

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

const WHOLE = { air: 'used', dt: 'drive test', ok: 'accepted' }
/** What the share of a row is a share of: used and assigned of all Iran, a later
 * step of what the province used, a gap of the step it is a part of. */
export const wholeOf = (by) => {
  if (by.of) return { key: by.of, name: WHOLE[by.of] }
  return by.key === 'air' || by.key === 'asg' ? { key: by.key, name: 'all Iran', all: true } : { key: 'air', name: 'used' }
}

// ----------------------------------------------------------------- The totals
/** Site cost and extra cost of an amount, in one line. */
const split = (whole, extra) => `Site ${inT(whole - extra)}, extra ${inT(extra)}`
const share = (part, all) => (all > 0 ? (part / all) * 100 : 0)

/** The cards of the top row: two on their own, then accepted with its two parts. */
export function totalsOf({ allocated, steps: { total, extraTotal: extra } }) {
  const card = (key, tone, icon, name, value, second, percent) => ({ key, tone, icon, name, value, second, share: percent })
  return {
    lead: [
      card('allocated', 'remaining', 'remaining', 'Allocated budget', allocated, `Assigned to sites ${inT(total.asg)}`, 100),
      card('air', 'tested', 'onAir', 'Used', total.air, split(total.air, extra.air), share(total.air, allocated)),
    ],
    whole: card('ok', 'accepted', 'both', 'Accepted', total.ok, split(total.ok, extra.ok), share(total.ok, allocated)),
    parts: [
      card('dep', 'accepted', 'accepted', 'Depreciated', total.dep, split(total.dep, extra.dep), share(total.dep, total.ok)),
      card('left', 'waiting', 'waiting', 'To depreciate', total.ok - total.dep, split(total.ok - total.dep, extra.ok - extra.dep), share(total.ok - total.dep, total.ok)),
    ],
  }
}

// --------------------------------------------------------------- The accounts
// The lines of an account: { name, note?, value, className? }.
const jobs = (n) => `${count(n)} jobs`

/** One year: what came in, what the budget covers, and what moves on. */
export function yearLines(r, { extra, assigned }) {
  const { year } = r
  return [
    { name: 'Allocated', note: `${inT(assigned)} assigned`, value: r.budget, className: 'is-top' },
    { name: 'Site cost', note: jobs(r.jobs), value: r.site_cost },
    { name: 'Extra cost', note: 'same jobs', value: r.extra_cost },
    r.came_count > 0 && { name: `From ${year - 1}`, note: `${jobs(r.came_count)}${r.raised > SEEN ? `, +${inT(r.raised)} new price` : ''}`, value: r.came_in },
    r.took_count > 0 && { name: `Back from ${year + 1}`, note: jobs(r.took_count), value: r.took_back },
    { name: 'Used', note: extra >= SEEN && `${inT(extra)} is extra cost`, value: r.used, className: 'is-sum' },
    r.sent_count > 0 && { name: `Back to ${year - 1}`, note: jobs(r.sent_count), value: r.sent_back, className: 'is-end is-back' },
    r.next_count > 0 && { name: `To ${year + 1}`, note: jobs(r.next_count), value: r.next, className: 'is-end is-late' },
    r.left >= SEEN && { name: 'Not used', value: r.left, className: 'is-end' },
  ].filter(Boolean)
}

const still = (part, words) => (part >= SEEN ? `${inT(part)} ${words}` : undefined)
/** One province, or all Iran when `one` is not given. */
export function provinceLines({ one, all, allocated, span }) {
  const p = one ?? all
  return [
    ...(one ? [{ name: 'Assigned', note: span, value: p.asg, className: 'is-top' }]
      : [{ name: 'Allocated', note: span, value: allocated, className: 'is-top' }, { name: 'Assigned', value: p.asg }]),
    { name: 'Used', note: jobs(p.jobs), value: p.air },
    { name: 'Extra cost', note: 'part of used', value: p.extra.air },
    { name: 'Drive test', note: still(p.gdt, 'to test'), value: p.dt },
    { name: 'Accepted', note: still(p.gok, 'not yet'), value: p.ok },
    { name: 'Depreciated', value: p.dep, className: 'is-sum' },
    { name: 'To depreciate', value: p.gdep, className: 'is-end is-late' },
  ]
}
