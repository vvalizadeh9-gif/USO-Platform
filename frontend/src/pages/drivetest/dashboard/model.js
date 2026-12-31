// Pure helpers for the Drive test dashboard (UEP-45, redesigned in UEP-74):
// every number the cards show, worked out from GET /drive-test/dashboard, and
// the selection behind the details panel. No React here.
import { amount, fmtCount, fmtSigned, otherUnit, unitWord } from '../../../components/insights-kit/format'
import { periodKey } from '../../../components/insights-kit/periods'
import { formatDtDate } from '../../../lib/dtDate'
import { provinceName } from '../../../lib/provinceNames'
import { siteListLink } from '../links'

/** The parts of pending, bottom of a waiting column first; always as of today.
 * `mark` is the kit's colour, `bucket` the site list's name for them. */
const STATES = [
  { value: 'og', key: 'ongoing', name: 'Ongoing', mark: 'waiting', bucket: 'ongoing' },
  { value: 'pr', key: 'problematic', name: 'Problematic', mark: 'rejected', bucket: 'problematic' },
  { value: 'ns', key: 'not_started', name: 'Not started', mark: 'notFiled', bucket: 'not_started' },
]
const TESTED = { value: 'dn', name: 'Drive-tested', bucket: 'done' }
const stateOf = (value) => [...STATES, TESTED].find((state) => state.value === value)

export const ROOTS = {
  onair: { name: 'On air', bucket: 'onair' },
  dtdone: { name: TESTED.name, bucket: TESTED.bucket },
  pending: { name: 'Pending', bucket: 'remaining' },
}

/** What a site is counted from: on air, or for a contractor's account the day
 * it was assigned to them. The server says which. */
export const cameName = (data) => (data?.counted_from === 'assignment' ? 'Assignment' : ROOTS.onair.name)
export const rootName = (root, data) => (root === 'onair' ? cameName(data) : ROOTS[root].name)

/** Age bands: the name in a tooltip or list, and the one under a column. */
const AGES = {
  lte_1w: ['Up to 1 week', '≤ 1 wk'], w1_2: ['1 to 2 weeks', '1–2 wk'], w2_3: ['2 to 3 weeks', '2–3 wk'],
  no_date: ['No start date', 'No date'],
  w3_1m: ['3 weeks to 1 month', '≤ 1 mo'], m1_2: ['1 to 2 months', '1–2 mo'], gt_2m: ['More than 2 months', '> 2 mo'],
}
const NO_DATE = 'no_date'

/** More reasons than this: the five largest, and the rest as "Others". */
const MAX_REASONS = 6
export const OTHERS = 'others'

const val = (count, unit) => count?.[unit] ?? 0

/** A month under its column. The server's names are Persian and stay whole: cut
 * short, some become other words. */
const shortMonth = (label) => {
  const name = label.split(' ')[0]
  return /[a-z]/i.test(name) ? name.slice(0, 3) : name
}

/** The query of every dashboard endpoint. */
export function scopeParams({ year, provinceId, contractorId }) {
  const p = {}
  if (year) p.year = year
  if (provinceId != null) p.province_id = provinceId
  if (contractorId != null) p.contractor_id = contractorId
  return p
}

// ---- totals --------------------------------------------------------------

/**
 * On air, Drive-tested, and Pending = Ongoing + Problematic + Not started, as
 * TotalsRow's cards. Sites are the main number whatever the page counts in.
 * `percent` only draws the line: each is a share of the on-air sites. In a past
 * year the parts are today's: they are not a share of that year, nor its sum.
 */
export function totalsOf(data) {
  const { totals, status_today_only: past } = data
  const share = (count) => (totals.on_air.sites ? (count.sites / totals.on_air.sites) * 100 : 0)
  const card = (key, name, count, tone, icon, rest) => {
    const second = amount(count, otherUnit('sites'))
    return {
      key, tone, icon, name, value: count.sites, unit: unitWord(count.sites, 'sites'), second,
      percent: share(count), quiet: true, label: `${name}: ${amount(count, 'sites')}, ${second}. Show details`, ...rest,
    }
  }
  return {
    lead: [
      card('onair', cameName(data), totals.on_air, 'tested', data.counted_from === 'assignment' ? 'all' : 'onAir'),
      card('dtdone', ROOTS.dtdone.name, totals.dt_done, 'accepted', 'tested'),
    ],
    whole: card('pending', ROOTS.pending.name, totals.pending, 'remaining', 'remaining'),
    parts: STATES.map(({ value, key, name, mark }) => card(
      value, name, totals[key], mark, key === 'not_started' ? 'notStarted' : key, { line: !past },
    )).map((part) => (past ? { ...part, label: part.label.replace(':', ' now:') } : part)),
    linked: !past,
  }
}

// ---- months --------------------------------------------------------------

/**
 * One record per column, for the kit's month chart. `first` is what went on
 * air, or for one contractor the basket on day 1. `goal` is what the column is
 * judged by: the plan, for the open month the part due by today. The open year
 * is not judged: its plan is not finished.
 */
export function monthModel({ periods, today, plan_available: available }, unit) {
  const basket = periods.some((p) => p.basket)
  const judged = available && unit === 'sites'
  const months = periods.map((p) => {
    const plan = judged ? p.plan || null : null
    const due = p.is_open ? (p.month ? Math.round((plan * today.day) / today.days_in_month) : null) : plan
    const goal = plan == null || p.future ? null : due
    const done = val(p.dt_done, unit)
    const held = Object.fromEntries(['start', 'new', 'tested', 'moved', 'end'].map((k) => [k, val(p.basket?.[k], unit)]))
    return {
      key: periodKey(p), label: p.label, short: p.month ? shortMonth(p.label) : String(p.year),
      year: p.year, month: p.month, future: p.future, open: p.is_open,
      onAir: val(p.on_air, unit), done, first: basket ? held.start : val(p.on_air, unit), held,
      start: val(p.pending_start, unit), end: val(p.pending_end, unit),
      totalTested: val(p.cum_on_air, unit), totalDone: val(p.cum_dt_done, unit),
      plan, goal, gap: goal == null ? null : done - goal,
    }
  })
  return { basket, planned: months.some((m) => m.plan), months }
}

export const basketName = (allYears) => (allYears ? 'Basket at start' : 'Basket on day 1')

function planFacts({ plan, goal, gap, open }) {
  if (plan == null) return []
  const facts = [{ label: 'Plan', value: fmtCount(plan), mark: 'plan' }]
  if (gap == null) return facts
  if (open) facts.push({ label: 'Plan by today', value: fmtCount(goal) })
  const n = fmtCount(Math.abs(gap))
  return [...facts, { label: !gap ? 'On plan' : gap > 0 ? `${n} over plan` : `${n} ${open ? 'behind' : 'missed'}` }]
}

/** Everything about one month: the tooltip shows it, a screen reader says it. */
export function monthFacts(month, { basket }, gapView) {
  const plan = planFacts(month)
  if (month.future) return gapView || !plan.length ? [{ label: 'Not started' }] : plan
  if (gapView) {
    return [
      { label: 'On air since the start', value: fmtCount(month.totalTested), mark: 'tested-line' },
      { label: 'Drive-tested since the start', value: fmtCount(month.totalDone), mark: 'accepted' },
      { label: 'Gap since the start', value: fmtCount(month.end), mark: 'gap' },
      { label: `Gap of this ${month.month ? 'month' : 'year'}`, value: fmtSigned(month.onAir - month.done) },
    ]
  }
  const tested = { label: 'Drive-tested', value: fmtCount(month.done), mark: 'accepted' }
  if (basket) {
    const { held } = month
    return [
      { label: basketName(!month.month), value: fmtCount(held.start), mark: 'basket' },
      { label: 'New', value: fmtCount(held.new) }, tested,
      ...(held.moved ? [{ label: 'Moved to another contractor', value: fmtCount(held.moved) }] : []), ...plan,
    ]
  }
  return [
    { label: 'On air', value: fmtCount(month.onAir), mark: 'tested' }, tested, ...plan,
    { label: `Pending ${month.open ? 'now' : 'at the end'}`, value: fmtCount(month.end) },
  ]
}

const minus = (n) => `${n ? '−' : ''}${fmtCount(n)}`

/** The month card's steps. The sum always closes: what was given to another
 * contractor is a step of its own when there is any. All years have no start. */
export function stepsOf(month, { basket = false } = {}) {
  if (month.all) return flow({ came: [month.came, month.onAir, fmtCount(month.onAir)], tested: month.done, end: month.end, now: 'Now' }).slice(1)
  const now = month.open ? 'Now' : 'At end'
  if (!basket) return flow({ start: ['At start', month.start], came: ['On air', month.onAir], tested: month.done, end: month.end, now })
  const { held } = month
  return flow({ start: ['Basket', held.start], came: ['New', held.new], tested: held.tested, moved: held.moved, end: held.end, now })
}

function flow({ start: [startName, start] = ['', 0], came: [cameName, came, cameText], tested, moved = 0, end, now }) {
  const top = start + came
  return [
    { key: 'start', tone: 'start', name: startName, from: 0, to: start, text: fmtCount(start) },
    { key: 'came', tone: 'in', name: cameName, from: start, to: top, text: cameText ?? fmtSigned(came) },
    { key: 'tested', tone: 'out', name: 'Tested', from: top - tested, to: top, text: minus(tested) },
    ...(moved > 0 ? [{ key: 'moved', tone: 'moved', name: 'Moved', from: top - tested - moved, to: top - tested, text: minus(moved) }] : []),
    { key: 'now', tone: 'now', name: now, from: 0, to: end, text: fmtCount(end) },
  ]
}

/** All years as one "month" for the month card. */
export const allYearsMonth = (data, unit) => ({
  label: 'All years', all: true, came: cameName(data), onAir: val(data.totals.on_air, unit), done: val(data.totals.dt_done, unit), end: val(data.totals.pending, unit),
})

// ---- what is pending -----------------------------------------------------

/** "Why problematic": one line per reason, largest first in the chosen unit. */
export function reasonsOf({ pending }, unit) {
  const lines = pending.categories
    .map((c) => ({ key: c.name, name: c.name, mark: 'rejected', n: val(c, unit), tip: { rows: [{ label: c.name, value: fmtCount(val(c, unit)) }] } }))
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name))
  if (lines.length <= MAX_REASONS) return lines
  const rest = lines.slice(MAX_REASONS - 1)
  return [...lines.slice(0, MAX_REASONS - 1), {
    key: OTHERS, name: 'Others', mark: 'rejected', opens: true, n: rest.reduce((sum, line) => sum + line.n, 0),
    tip: { title: 'Others', rows: rest.map((line) => ({ label: line.name, value: fmtCount(line.n) })) },
  }]
}

export const WAITING_LEGEND = STATES.map(({ mark, name }) => ({ mark, label: name }))

/** Waiting time, for everything pending or for one reason. What has no start
 * date is a column of its own, last, so the columns add up to the total. */
export function waitingOf({ pending }, unit, reason) {
  const marks = reason ? [{ value: `pr:${reason}`, name: reason, mark: 'rejected' }] : STATES
  const bands = pending.ages.map((age) => ({
    key: age.key, name: AGES[age.key]?.[0], short: AGES[age.key]?.[1],
    parts: marks.map(({ value, name, mark }) => ({ mark, label: name, n: val(age.counts[value], unit) })),
  }))
  const count = (band) => band.parts.reduce((n, part) => n + part.n, 0)
  return {
    bands: bands.filter((band) => band.key !== NO_DATE || count(band) > 0),
    total: bands.reduce((sum, band) => sum + count(band), 0),
  }
}

// ---- the details panel ---------------------------------------------------

// A selection is { root, filters: [{ key, value, label }], today? }. `today`:
// what is pending now, also while a past year is shown.
export const inState = (value) => ({ key: 'state', value, label: stateOf(value).name })
export const problematic = (reason) => ({
  root: 'pending', today: true,
  filters: [inState('pr'), ...(reason ? [{ key: 'category', value: reason, label: reason }] : [])],
})

/** What a total opens. */
export function totalSelection(key) {
  return key in ROOTS ? { root: key, filters: [] } : { root: 'pending', filters: [inState(key)], today: true }
}

/** The drill filter for "drive-tested in this month", as the server keys it. */
export const doneInMonth = (period) => ({ key: 'dt_month', value: periodKey(period), label: `Tested in ${period.label}` })
export const onAirInMonth = (period) => ({ key: 'on_air_month', value: periodKey(period), label: `On air in ${period.label}` })

const scopeOf = (drill, scope) => ({ ...scope, year: drill.today ? undefined : scope.year })

/** The query of the panel and of its Excel file, so both hold the same sites. */
export const drillParams = (drill, scope) => ({
  ...scopeParams(scopeOf(drill, scope)), root: drill.root, f: drill.filters.map(({ key, value }) => `${key}:${value}`),
})

/** The name of a row in the panel, in this page's words. */
export function rowName(section, row) {
  if (section === 'state') return stateOf(row.key)?.name ?? row.label
  if (section === 'age') return AGES[row.key]?.[0] ?? row.label
  return row.label
}

/** The ways to cut a figure, each with the parts that hold anything. */
export const sectionsOf = (data, unit) => data.sections
  .map((section) => ({
    ...section, rows: section.rows.filter((row) => row.sites > 0 || row[unit] > 0).map((row) => ({ key: row.key, name: rowName(section.key, row), n: row[unit] })),
  }))
  .filter((section) => section.rows.length > 0)

const daysOf = (days) => (days == null ? '' : `${fmtCount(days)} ${days === 1 ? 'day' : 'days'}`)

/** The sites the panel names: how long a pending one has waited, or the day of its drive test. */
export const sitesOf = ({ sites }) => sites.map((site) => ({
  key: site.id, code: site.site_code || 'No site ID', place: provinceName(site.province),
  aside: site.tested_on ? formatDtDate(site.tested_on) : daysOf(site.days),
}))

/** Which sites are named, when the figure has more of them; '' when all are. */
export function namedNote({ sites, count }, root) {
  if (count.sites <= sites.length) return ''
  const which = root === 'dtdone' ? 'latest' : 'longest waiting'
  return `The ${fmtCount(sites.length)} ${which} of ${fmtCount(count.sites)} sites.`
}

/** The selection one part deeper. */
export const deeper = (drill, section, row) => ({ ...drill, filters: [...drill.filters, { key: section.key, value: row.key, label: row.name }] })

/** Panel filters the site list has no parameter for. A link that dropped
 * one would open a longer list than the panel counts, so there is none. */
const UNLISTABLE = new Set(['time_on_air', 'year_tested', 'on_air_month'])

/** The existing site list, filtered the way the panel is, or null when the
 * list cannot show the same selection (a filter it cannot take, or a past
 * year, whose cut the list does not make). */
export function siteListFor(drill, scope, currentYear) {
  const { year, provinceId, contractorId } = scopeOf(drill, scope)
  const pastYear = year && year !== 'all' && currentYear && Number(year) < currentYear
  if (pastYear || drill.filters.some(({ key }) => UNLISTABLE.has(key))) return null
  const opts = { bucket: ROOTS[drill.root].bucket, provinceId: provinceId ?? undefined, contractorId: contractorId ?? undefined }
  for (const { key, value } of drill.filters) {
    if (key === 'state') opts.bucket = stateOf(value).bucket
    if (key === 'category') opts.category = value
    if (key === 'stage') opts.stage = value
    if (key === 'province') opts.provinceId = value
    if (key === 'contractor') opts.contractorId = value === '' ? 'none' : value
    if (key === 'dt_month') {
      const [ofYear, month] = value.split('-').map(Number)
      Object.assign(opts, { bucket: 'delivered', year: ofYear, month })
    }
  }
  return siteListLink(opts)
}
