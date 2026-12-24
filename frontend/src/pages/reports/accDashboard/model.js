// Pure helpers for the Acceptance dashboard (UEP-46, redesigned in UEP-75):
// what each view is called, and every number the cards show, worked out from
// GET /acceptance/dashboard and GET /acceptance/progress. No React here.
import { amount, fmtCount, fmtSigned, otherUnit, unitWord } from '../../../components/insights-kit/format'

/** Who accepts, and the words that go with it. `key` is the API's stream; the
 * states are what is left, bottom of a waiting column first; they are always as
 * of today (`today`). */
const AUTHORITY_STATES = [
  { key: 'review', mark: 'waiting', name: 'In review', count: 'ir', open: { root: 'waiting', base: ['sub:ir'], today: true } },
  { key: 'rejected', mark: 'rejected', name: 'Rejected', count: 'rj', open: { root: 'rejected', base: [], today: true } },
  { key: 'notFiled', mark: 'notFiled', name: 'Not filed', count: 'nf', open: { root: 'waiting', base: ['sub:nf'], today: true } },
]
export const STREAMS = [
  {
    key: 'village', label: 'ICT and CRA', done: 'Accepted',
    states: [
      { key: 'waiting', mark: 'waiting', name: 'Waiting', count: 'wt', open: { root: 'waiting', base: [], today: true } },
      { key: 'rejected', mark: 'rejected', name: 'Rejected', count: 'rj', open: { root: 'rejected', base: [], today: true } },
    ],
  },
  { key: 'ict', label: 'ICT', done: 'ICT approved', states: AUTHORITY_STATES },
  { key: 'cra', label: 'CRA', done: 'CRA approved', states: AUTHORITY_STATES },
]
export const streamOf = (key) => STREAMS.find((s) => s.key === key) ?? STREAMS[0]

/** With both authorities, what is left is always in one of these six places. */
const PLACE_NAMES = {
  w_both: 'Waiting for both', w_cra: 'Waiting for CRA', w_ict: 'Waiting for ICT',
  r_ict: 'Rejected by ICT', r_cra: 'Rejected by CRA', r_both: 'Rejected by both',
}
const SUB_NAMES = { ...PLACE_NAMES, ir: 'In review', nf: 'Not filed', r_one: 'Rejected' }
const STATE_NAMES = { wt: 'Waiting', rj: 'Rejected' }

/** Age bands: the name in a tooltip or list, and the one under a column. */
const AGE_NAMES = {
  le_2w: 'Up to 2 weeks', w2_4: '2 to 4 weeks', m1_2: '1 to 2 months',
  m2_3: '2 to 3 months', m3_6: '3 to 6 months', gt_6m: 'More than 6 months', no_date: 'No start date',
}
const NO_DATE = 'no_date'

/** More reasons than this: the six largest, and the rest as "Others". */
const MAX_REASONS = 7
const OTHERS = 'others'

/** The query of every dashboard endpoint. */
export function scopeParams({ year, provinceId, contractorId }) {
  const p = {}
  if (year) p.year = year
  if (provinceId != null) p.province_id = provinceId
  if (contractorId != null) p.contractor_id = contractorId
  return p
}

// ---- totals --------------------------------------------------------------

/** Whole percentages of one total that always add up (largest remainder). */
export function shares(parts, total) {
  if (!total) return parts.map(() => 0)
  const raw = parts.map((n) => (n / total) * 100)
  const whole = raw.map(Math.floor)
  const sum = (list) => list.reduce((a, b) => a + b, 0)
  const missing = Math.round(sum(raw)) - sum(whole)
  raw
    .map((n, i) => [n - whole[i], i])
    .sort((a, b) => b[0] - a[0])
    .slice(0, missing)
    .forEach(([, i]) => { whole[i] += 1 })
  return whole
}

/** A part of what is left: its count today. */
function stateCount(state, totals, remaining) {
  if (state.count === 'wt') return totals.waiting
  if (state.count === 'rj') return totals.rejected
  return remaining.rows.find((row) => row.key === state.count) ?? { villages: 0, sites: 0 }
}

/**
 * The totals: Drive-tested, Accepted, Remaining and its parts. Every
 * percentage is a share of the drive-tested *villages*, also when sites are
 * shown, and Remaining is always the sum of its parts.
 *
 * A past year is compared with its own drive tests. Its parts are as of today,
 * so they are named "now" and compared with everything drive-tested by today.
 */
export function totalsOf(data, stream) {
  const { key, done, states } = streamOf(stream)
  const totals = data.totals.streams[key]
  const past = data.status_today_only
  const counts = states.map((state) => stateCount(state, totals, data.remaining[key]))
  const villages = counts.map((count) => count.villages)
  const tested = totals.dt_done.villages
  const [accepted, ...parts] = past
    ? [shares([totals.approved.villages, totals.remaining.villages], tested)[0], ...shares(villages, data.totals.dt_done_today.villages)]
    : shares([totals.approved.villages, ...villages], tested)
  const full = tested ? 100 : 0
  return {
    past,
    tested: { key: 'tested', name: 'Drive-tested', count: totals.dt_done, percent: full, open: { root: 'dtdone', base: [] } },
    accepted: { key: 'accepted', name: done, count: totals.approved, percent: accepted, open: { root: 'approved', base: [] } },
    remaining: { key: 'remaining', name: 'Remaining', count: totals.remaining, percent: full - accepted, open: { root: 'remaining', base: [] } },
    parts: states.map((state, i) => ({
      key: state.key, name: past ? `${state.name} now` : state.name, count: counts[i], percent: parts[i], open: state.open,
    })),
  }
}

const ICONS = { tested: 'tested', accepted: 'accepted', remaining: 'remaining', waiting: 'waiting', review: 'waiting', rejected: 'rejected', notFiled: 'notFiled' }

function cardOf(total, unit) {
  const second = amount(total.count, otherUnit(unit))
  return {
    key: total.key, tone: ICONS[total.key], icon: ICONS[total.key], name: total.name,
    value: total.count[unit], unit: unitWord(total.count[unit], unit), second, percent: total.percent,
    label: `${total.name}: ${amount(total.count, unit)}, ${second}, ${total.percent}% of the drive-tested villages. Show details`,
  }
}

/** The totals as the cards of TotalsRow. */
export function totalCards(data, stream, unit) {
  const { past, tested, accepted, remaining, parts } = totalsOf(data, stream)
  const card = (total) => cardOf(total, unit)
  return { lead: [card(tested), card(accepted)], whole: card(remaining), parts: parts.map(card), linked: !past }
}

/** What a total opens. */
export function totalSelection(data, stream, key) {
  const { tested, accepted, remaining, parts } = totalsOf(data, stream)
  const total = [tested, accepted, remaining, ...parts].find((t) => t.key === key)
  return { ...total.open, name: total.name }
}

// ---- months --------------------------------------------------------------

/** Remaining at the end of a column, and at its start, in one stream. */
export function remainingOf(period, stream, unit) {
  const end = (period.cum_dt_done[unit] ?? 0) - (period.cum_approved[stream][unit] ?? 0)
  const change = (period.dt_done[unit] ?? 0) - (period.approved[stream][unit] ?? 0)
  return { start: end - change, end }
}

const planMonth = (progress, period) =>
  progress?.months?.find((m) => m.shamsi_year === period.year && m.shamsi_month === period.month)

/**
 * Which plan the chart is judged by, or null: the Contractor PIP for one
 * contractor, else the Internal PIP. Plans are set in villages for the whole
 * country, so there is none for sites, one province or all years, nor for
 * staff whose regions are a part of what the plan covers (its actual is then
 * not theirs).
 */
export function planKind({ data, progress, stream, unit, allYears, oneContractor }) {
  if (allYears || unit !== 'villages' || !data.plans_available || !progress?.plans_available) return null
  if (!oneContractor && progress.internal_visible === false) return null
  const kind = oneContractor ? 'contractor' : 'internal'
  const sameScope = progress.months.every((m) => {
    const { approved, [`${kind}_actual`]: actual } = m[stream]
    return approved == null || actual == null || actual === approved
  })
  return sameScope ? kind : null
}

/**
 * One record per column. `goal` is what the month is judged by: the plan (for
 * the open month the part due by today), or without a plan what was
 * drive-tested. For one contractor the first column is the basket, what
 * remained on day 1.
 */
export function monthModel({ periods, progress, plan, stream, unit, basket }) {
  const months = periods.map((period) => {
    const target = plan && planMonth(progress, period)?.[stream]
    const { start, end } = remainingOf(period, stream, unit)
    const tested = period.dt_done[unit]
    const planned = target?.[`${plan}_plan`] ?? null
    return {
      key: `${period.year}-${period.month}`, label: period.label, short: period.month ? period.label.slice(0, 3) : String(period.year),
      year: period.year, month: period.month, future: period.future, open: period.is_open,
      start, end, tested, done: period.approved[stream][unit], first: basket ? start : tested,
      totalTested: period.cum_dt_done[unit], totalDone: period.cum_approved[stream][unit],
      plan: planned, due: period.is_open ? target?.[`${plan}_expected_today`] ?? planned : planned,
    }
  })
  const planned = months.some((m) => m.plan)
  return { planned, basket, months: months.map((m) => withGap(m, planned)) }
}

function withGap(month, planned) {
  const goal = month.future ? null : planned ? month.due : month.tested
  return { ...month, goal, gap: goal == null ? null : month.done - goal }
}

const spanWord = (month) => (month.month ? 'month' : 'year')
export const basketName = (allYears) => (allYears ? 'Basket at start' : 'Basket on day 1')

function gapWords({ gap, open }, { planned, basket }) {
  const n = fmtCount(Math.abs(gap))
  if (planned) {
    if (!gap) return 'On plan'
    return gap > 0 ? `${n} over plan` : `${n} ${open ? 'behind' : 'missed'}`
  }
  if (!gap) return 'No change'
  return basket ? `${n} ${gap < 0 ? 'more' : 'less'} in the basket` : `${n} ${gap < 0 ? 'more' : 'fewer'} remaining`
}

/** Everything about one month: the tooltip shows it, a screen reader says it. */
export function monthFacts(month, model, { done, gapView }) {
  const plan = month.plan == null ? [] : [{ label: 'Plan', value: fmtCount(month.plan), mark: 'plan' }]
  if (month.future) return gapView || !plan.length ? [{ label: 'Not started' }] : plan
  if (gapView) {
    return [
      { label: 'Drive-tested since the start', value: fmtCount(month.totalTested), mark: 'tested-line' },
      { label: `${done} since the start`, value: fmtCount(month.totalDone), mark: 'accepted' },
      { label: 'Gap since the start', value: fmtCount(month.end), mark: 'gap' },
      { label: `Gap of this ${spanWord(month)}`, value: fmtSigned(month.tested - month.done) },
    ]
  }
  return [
    model.basket
      ? { label: basketName(!month.month), value: fmtCount(month.first), mark: 'basket' }
      : { label: 'Drive-tested', value: fmtCount(month.first), mark: 'tested' },
    { label: done, value: fmtCount(month.done), mark: 'accepted' },
    ...plan,
    ...(month.open && model.planned && month.goal != null ? [{ label: 'Plan by today', value: fmtCount(month.goal) }] : []),
    ...(month.gap == null ? [] : [{ label: gapWords(month, model) }]),
  ]
}

/** The month card's steps: at the start + tested − accepted = now. All years
 * together have no start. */
export function stepsOf(month, { stream, basket }) {
  const top = month.start + month.tested
  const minus = `${month.done ? '−' : ''}${fmtCount(month.done)}`
  const all = month.all === true
  const steps = [
    { key: 'start', tone: 'start', name: basket ? 'Basket' : 'At start', from: 0, to: month.start, text: fmtCount(month.start) },
    { key: 'tested', tone: 'in', name: basket ? 'New' : 'Tested', from: month.start, to: top, text: all ? fmtCount(month.tested) : fmtSigned(month.tested) },
    { key: 'accepted', tone: 'out', name: stream === 'village' ? 'Accepted' : 'Approved', from: month.end, to: top, text: minus },
    { key: 'now', tone: 'now', name: month.open || all ? 'Now' : 'At end', from: 0, to: month.end, text: fmtCount(month.end) },
  ]
  return all ? steps.slice(1) : steps
}

/** All years as one "month" for the month card. */
export function allYearsMonth(data, stream, unit) {
  const totals = data.totals.streams[stream]
  return {
    label: 'All years', all: true, start: 0, tested: totals.dt_done[unit], done: totals.approved[unit], end: totals.remaining[unit],
  }
}

/** Whether the year has approvals to draw at all: CPM can hold them undated. */
export const hasDatedApprovals = (periods, stream) => periods.some((p) => p.approved[stream].villages > 0)

// ---- what is left --------------------------------------------------------

const largestFirst = (a, b) => b.n - a.n || b.villages - a.villages || a.name.localeCompare(b.name)

/** "Where it is stuck": the six places, for both authorities. */
function places(remaining, unit) {
  return remaining.rows.filter((row) => row.key in PLACE_NAMES).map((row) => ({
    key: row.key, name: PLACE_NAMES[row.key], mark: row.group === 'wt' ? 'waiting' : 'rejected',
    n: row[unit], villages: row.villages, ageKeys: [row.key],
    open: { root: 'remaining', base: [`sub:${row.key}`], today: true },
  }))
}

/** "Why rejected": one authority's rejected categories. */
function reasons(rows, unit) {
  const lines = rows.filter((row) => row.group === 'rj' && row.level === 'sub').map((row) => ({
    key: row.key, name: row.label, mark: 'rejected', n: row[unit], villages: row.villages,
    ageKeys: [row.key], open: { root: 'rejected', base: [row.key], today: true },
  })).sort(largestFirst)
  if (lines.length <= MAX_REASONS) return lines
  const rest = lines.slice(MAX_REASONS - 1)
  return [...lines.slice(0, MAX_REASONS - 1), {
    key: OTHERS, name: 'Others', mark: 'rejected', n: rest.reduce((sum, line) => sum + line.n, 0),
    ageKeys: rest.flatMap((line) => line.ageKeys), open: { root: 'rejected', base: [], today: true }, openName: 'Rejected',
  }]
}

/** The last card: its title, its lines and what its arrow opens. */
export function causesOf(data, stream, unit) {
  if (stream === 'village') {
    return {
      title: 'Where it is stuck', lines: places(data.remaining.village, unit).sort(largestFirst),
      open: { root: 'remaining', base: [], today: true }, openName: 'Remaining',
    }
  }
  return {
    title: 'Why rejected', lines: reasons(data.remaining.village.by_authority?.[stream] ?? [], unit),
    open: { root: 'rejected', base: [], today: true }, openName: 'Rejected',
  }
}

/** Waiting time, for everything left or for one line of the last card. */
export function waitingOf(data, stream, unit, line) {
  const marks = line
    ? [{ mark: line.mark, name: line.name, keys: line.ageKeys }]
    : streamOf(stream).states.map((state) => ({ mark: state.mark, name: state.name, keys: [state.count] }))
  const bands = data.remaining[stream].ages.map((age) => ({
    key: age.key, name: AGE_NAMES[age.key], short: age.key === NO_DATE ? 'No date' : age.label,
    parts: marks.map(({ mark, name, keys }) => ({
      mark, label: name, n: keys.reduce((sum, key) => sum + (age.counts[key]?.[unit] ?? 0), 0),
    })),
  }))
  const count = (list) => list.reduce((sum, band) => sum + band.parts.reduce((n, part) => n + part.n, 0), 0)
  // "No date" is a column of its own, the last one, when anything is in it.
  const undated = bands.filter((band) => band.key === NO_DATE && count([band]) > 0)
  return {
    bands: [...bands.filter((band) => band.key !== NO_DATE), ...undated],
    total: count(bands),
  }
}

// ---- the details panel ---------------------------------------------------

/**
 * The query of the panel, of its village list and of its Excel file: one
 * selection, so the three always hold the same villages. `drill` is
 * { root, base: ['key:value'], path: [{ key, value, name }], stream, period?,
 * today? }. `today`: what is left now, also while a past year is shown.
 */
export function drillParams(drill, scope) {
  const { year, ...rest } = scope
  return {
    ...scopeParams({ ...rest, year: drill.today || drill.period ? undefined : year }),
    root: drill.root,
    stream: drill.stream,
    ...(drill.period ? { period: drill.period } : {}),
    f: [...drill.base, ...drill.path.map((step) => `${step.key}:${step.value}`)],
  }
}

/** Only ways to cut the figure that have more than one part. */
export const sectionsOf = (data, unit, stream) => data.sections
  .map((section) => ({
    ...section, rows: section.rows.filter((row) => row[unit] > 0).map((row) => ({ key: row.key, name: rowName(section.key, row, stream), n: row[unit] })),
  }))
  .filter((section) => section.rows.length > 1)

/** The selection one part deeper. */
export const deeper = (drill, section, row) => ({ ...drill, path: [...drill.path, { key: section.key, value: row.key, name: row.name }] })

/** The name of a row in the panel, in this page's words. */
export function rowName(section, row, stream) {
  if (section === 'state') return row.key === 'ok' ? streamOf(stream).done : STATE_NAMES[row.key]
  if (section === 'sub') return SUB_NAMES[row.key] ?? row.label
  if (section === 'age') return AGE_NAMES[row.key] ?? row.label
  return row.label
}

function verdict(village, stream) {
  if (stream !== 'village') return village[`${stream}_reason`] ?? village[`${stream}_status`]
  return `ICT ${village.ict_status.toLowerCase()} · CRA ${village.cra_status.toLowerCase()}`
}
/** One village of a selection, as the kit's village list reads it. */
export const villageLine = (village, stream) => ({
  code: village.village_code, site: village.site_code, days: village.days_waiting, note: verdict(village, stream),
})
