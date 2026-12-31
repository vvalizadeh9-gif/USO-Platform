// Status (UEP-48, redesigned in UEP-76): the display rules, kept out of the
// components so each can be tested alone. The server counts; nothing here
// computes a measure.
import { fmtCount } from '../../../components/insights-kit/format'

// ----- The page's words ---------------------------------------------------

export const viewsFor = (own, seesGaps = true) => [
  { value: 'why', label: 'Why not done' },
  { value: 'holders', label: 'Who holds it' },
  { value: 'national', label: own ? 'By province' : 'Against national' },
  ...(seesGaps ? [{ value: 'missing', label: 'Missing approvals' }] : []),
]
/** An old or unknown `?tab=` opens the first view. */
export const viewOf = (value) => (viewsFor(false).some((v) => v.value === value) ? value : 'why')

/** The three states work can be in, bottom of a waiting column first, with
 * the kit's mark for each. */
export const STATES = [
  { key: 'og', mark: 'waiting' },
  { key: 'pr', mark: 'rejected' },
  { key: 'ns', mark: 'notFiled' },
]
const markOf = (state) => STATES.find((s) => s.key === state)?.mark ?? 'waiting'

const CASE_WORDS = { og: 'Waiting', pr: 'Rejected', ns: 'Not sent' }
/** The three places where work stops. Drive test counts sites, ICT and CRA villages. */
export const STOPS = [
  { key: 'dt', title: 'Drive test not done', short: 'Drive test', unit: 'sites', words: { og: 'Ongoing', pr: 'Problematic', ns: 'Not started' } },
  { key: 'ict', title: 'ICT not approved', short: 'ICT', unit: 'villages', words: CASE_WORDS },
  { key: 'cra', title: 'CRA not approved', short: 'CRA', unit: 'villages', words: CASE_WORDS },
]
const OWN_DT_WORDS = { og: 'Waiting for you', ns: 'Handed in' }
export const wordsOf = (stop, own) => (own && stop.key === 'dt' ? OWN_DT_WORDS : stop.words)
export const holderWords = (own) => (own
  ? { og: 'Waiting', pr: 'Rejected', ns: 'Handed in or not sent' }
  : { og: 'Ongoing or waiting', pr: 'Problem or rejected', ns: 'Not started or not sent' })

/** The legend of the states that are there: [{ mark, label }]. */
export const legendOf = (words, present) => STATES
  .filter(({ key }) => words[key] && present(key))
  .map(({ key, mark }) => ({ mark, label: words[key] }))

export const unitWord = (n, unit) => (n === 1 ? unit.slice(0, -1) : unit)
export const amount = (n, unit) => `${fmtCount(n)} ${unitWord(n, unit)}`

// ----- Totals -------------------------------------------------------------

const TOTALS = {
  assigned: { name: 'Total villages', own: 'Assigned to you', icon: 'all', tone: 'remaining' },
  on_air: { name: 'On air', icon: 'onAir', tone: 'tested', of: 'all sites' },
  dt_done: { name: 'Drive-tested', icon: 'tested', tone: 'accepted', of: 'the on air sites', ownOf: 'your sites' },
  ict_approved: { name: 'ICT approved', icon: 'accepted', tone: 'accepted', of: 'the drive-tested villages', approval: true },
  cra_approved: { name: 'CRA approved', icon: 'accepted', tone: 'accepted', of: 'the drive-tested villages', approval: true },
  both_approved: { name: 'Accepted', icon: 'both', tone: 'accepted', of: 'the drive-tested villages', approval: true },
}

/** The chain as TotalCard's props: villages first, sites below, and the
 * tile's share of the step before it. */
export function totalsOf(chain, own) {
  return chain.filter((step) => step.key in TOTALS).map((step) => {
    const words = TOTALS[step.key]
    const name = own && words.own ? words.own : words.name
    const percent = words.of && step.tile_pct != null ? Math.round(step.tile_pct) : null
    const share = percent == null ? '' : `, ${percent}% of ${own && words.ownOf ? words.ownOf : words.of}`
    return {
      key: step.key, name, icon: words.icon, tone: words.tone, approval: Boolean(words.approval),
      value: step.villages, unit: unitWord(step.villages, 'villages'), second: amount(step.sites, 'sites'), percent,
      label: `${name}: ${amount(step.villages, 'villages')}, ${amount(step.sites, 'sites')}${share}. Show details`,
      tip: percent == null ? null : { title: name, under: true, rows: [{ label: `${fmtCount(step.tile.count)} of ${amount(step.tile.of, step.tile.unit)}`, value: `${percent}%` }] },
    }
  })
}

// ----- Why not done -------------------------------------------------------

/** More reasons than this: the seven largest, and the rest as Others. */
const MOST_REASONS = 8
export const OTHERS = 'others'
const MAX_NAMED_IN_TIP = 8

const byCount = (a, b) => b.n - a.n || a.name.localeCompare(b.name)

/** `{state: {band: n}}` added up over rows. */
function sumAges(rows) {
  const out = {}
  for (const { state, ages } of rows) {
    const bands = (out[state] ??= {})
    for (const [band, n] of Object.entries(ages)) bands[band] = (bands[band] ?? 0) + n
  }
  return out
}

/** The state most of these rows are in. */
function mainState(rows, unit) {
  const by = {}
  for (const row of rows) by[row.state] = (by[row.state] ?? 0) + row[unit]
  return Object.keys(by).sort((a, b) => by[b] - by[a])[0]
}

/** One line per reason, whoever holds it: `reasons` are the names the server
 * filters by. */
function lineOf(rows, unit) {
  const { label } = rows[0]
  const state = mainState(rows, unit)
  return {
    key: label, name: label, reasons: [label], state, mark: markOf(state),
    n: rows.reduce((sum, row) => sum + row[unit], 0), ages: sumAges(rows),
  }
}

function othersOf(rows) {
  const names = rows.map((line) => line.name)
  const more = names.length - MAX_NAMED_IN_TIP
  const listed = names.slice(0, MAX_NAMED_IN_TIP).map((label) => ({ label }))
  const state = mainState(rows, 'n')
  return {
    key: OTHERS, name: 'Others', state, mark: markOf(state),
    reasons: rows.flatMap((line) => line.reasons),
    n: rows.reduce((sum, line) => sum + line.n, 0),
    ages: sumAges(rows.flatMap((line) => Object.entries(line.ages).map(([s, ages]) => ({ state: s, ages })))),
    tip: { title: 'Others', rows: more > 0 ? [...listed, { label: `and ${more} more` }] : listed },
  }
}

/** The reasons of one stop, largest first. */
export function reasonsOf(column, unit) {
  const by = new Map()
  for (const row of column.rows) by.set(row.label, [...(by.get(row.label) ?? []), row])
  const lines = [...by.values()].map((rows) => lineOf(rows, unit)).sort(byCount)
  if (lines.length <= MOST_REASONS) return lines
  return [...lines.slice(0, MOST_REASONS - 1), othersOf(lines.slice(MOST_REASONS - 1))]
}

/** The lines in two groups, so that a place in the work is never read as a
 * reason: where it waits first, then what went wrong. */
export function groupedReasons(lines, words) {
  const groups = [
    ['Where it waits', lines.filter((line) => line.state !== 'pr')],
    [words.pr === CASE_WORDS.pr ? 'Why rejected' : 'Why problematic', lines.filter((line) => line.state === 'pr')],
  ]
  return groups.flatMap(([head, group]) => group.map((line, i) => (i ? line : { ...line, head })))
}

const NO_DATE = 'no_date'
const BANDS = [
  { key: 'lt_1m', name: 'Under 1 month', short: '< 1 mo' },
  { key: 'm1_3', name: '1 to 3 months', short: '1–3 mo' },
  { key: 'm3_6', name: '3 to 6 months', short: '3–6 mo' },
  { key: 'gt_6m', name: 'Over 6 months', short: '> 6 mo' },
  { key: NO_DATE, name: 'No start date', short: 'No date' },
]
/** How long these lines have waited, for AgeColumns. What has no start date is
 * a column of its own, the last one, when there is any. */
export function waitingOf(lines, words) {
  const ages = sumAges(lines.flatMap((line) => Object.entries(line.ages).map(([state, bands]) => ({ state, ages: bands }))))
  const at = (state, band) => ages[state]?.[band] ?? 0
  const bands = BANDS.map((band) => ({
    ...band,
    parts: STATES.map(({ key, mark }) => ({ mark, label: words[key], n: at(key, band.key) })).filter((part) => part.n > 0),
  }))
  return bands.filter((band) => band.key !== NO_DATE || band.parts.length > 0)
}

// ----- Groupings, and who holds it ----------------------------------------

export const GROUP_LABELS = {
  province: 'Province', region: 'CRA region', contractor: 'Contractor', coordinator: 'Coordinator', rm: 'Regional manager',
}
const lower = (label) => (label.startsWith('CRA') ? label : label.toLowerCase())
export const chooseLabel = (lens) => `Choose a ${lower(GROUP_LABELS[lens])}`

/** Nobody is compared with himself, so the scope's own kind is left out. */
export const groupOptions = (groupings, scope) => groupings
  .filter(({ key }) => key !== scope?.lens)
  .map(({ key }) => ({ value: key, label: `By ${lower(GROUP_LABELS[key])}` }))

/** The asked grouping, else by province, or by contractor inside a province. */
export function groupOf(asked, options, scope) {
  const has = (value) => options.some((option) => option.value === value)
  if (has(asked)) return asked
  const usual = scope?.lens === 'province' ? 'contractor' : 'province'
  return has(usual) ? usual : options[0]?.value ?? 'province'
}

// ----- Against national ---------------------------------------------------

export const MEASURES = [
  { value: 'onair', label: 'On air' },
  { value: 'dt', label: 'Drive-tested' },
  { value: 'ict', label: 'ICT approved' },
  { value: 'cra', label: 'CRA approved' },
  { value: 'full', label: 'Accepted' },
]
/** A contractor's chain has no on air step. */
export const measuresFor = (own) => MEASURES.filter(({ value }) => !(own && value === 'onair'))
export const measureOf = (asked, own) => (measuresFor(own).some((m) => m.value === asked) ? asked : 'full')

/**
 * Everybody on one measure, highest first. A group with fewer than
 * `low_sample_threshold` is not compared and comes last. `missing` is how many
 * more it needs to reach the country's rate, 0 when it is there.
 */
export function rankingOf(data, measure) {
  const national = data.national?.[measure] ?? null
  const goal = national?.pct ?? null
  const rows = data.rows.map(({ key, label, named, measures }) => {
    const { count, of, pct, unit } = measures[measure]
    const few = goal != null && of < data.low_sample_threshold
    const behind = goal != null && !few && Math.round(pct) < Math.round(goal)
    const missing = behind ? Math.ceil((of * national.count) / national.of - count) : 0
    return { key, name: label, named, count, of, unit, value: pct ?? 0, percent: pct == null ? '–' : `${Math.round(pct)}%`, few, missing }
  })
  rows.sort((a, b) => a.few - b.few || b.value - a.value || a.name.localeCompare(b.name))
  return { goal, top: Math.max(goal ?? 0, ...rows.map((r) => r.value), 1), rows }
}

const ROWS_PER_COLUMN = 11
/** Columns of at most eleven, filled evenly. */
export function columnsOf(rows) {
  const count = Math.max(1, Math.ceil(rows.length / ROWS_PER_COLUMN))
  const size = Math.ceil(rows.length / count)
  return Array.from({ length: count }, (_, i) => rows.slice(i * size, (i + 1) * size))
}

// ----- The details panel --------------------------------------------------

/** The `f` values the server reads. A step taken in the panel replaces the
 * same key of the start: one reason out of Others. */
export function panelFilters({ base, path }) {
  const taken = new Set(path.map((step) => step.key))
  return [
    ...base.filter(({ key }) => !taken.has(key)),
    ...path,
  ].map(({ key, value }) => `${key}:${value}`)
}

// ----- Scope --------------------------------------------------------------

export function parseScope(text) {
  if (!text || text === 'country') return null
  const at = text.indexOf(':')
  return at > 0 ? { lens: text.slice(0, at), key: text.slice(at + 1) } : null
}
export const scopeText = (scope) => (scope ? `${scope.lens}:${scope.key}` : null)

export const KINDS = Object.entries(GROUP_LABELS).map(([value, label]) => ({ value, label }))

/** Today's members, then people who own nothing any more. A member that came
 * with the link and is in neither list is still named. */
export function membersOf(lenses, lens, scope) {
  const keys = [...(lenses.options?.[lens] ?? []), ...(lenses.past?.[lens] ?? [])]
  if (scope && !keys.includes(scope.key)) keys.push(scope.key)
  const labels = lenses.labels?.[lens] ?? {}
  return keys.map((key) => ({ value: key, label: labels[key] ?? key }))
}

// ----- The village list ---------------------------------------------------

/** Reads one village for the list: what is open at the chosen stop, or where
 * it stands at every step. */
export function describer(base) {
  const column = base.find(({ key }) => key === 'col').value
  const stop = ['dt', 'ict', 'cra'].includes(column) ? column : null
  return (village) => ({
    code: village.village_id,
    site: village.site_id,
    days: stop ? village[`${stop}_days`] : null,
    note: stop ? village[`${stop}_reason`] ?? village[`${stop}_status`] : standing(village),
  })
}

const OPEN_TESTS = ['Ongoing', 'Problematic', 'Not started']
function standing({ dt_status: dt, ict_status: ict, cra_status: cra }) {
  if (dt === 'Done') return `ICT ${ict.toLowerCase()} · CRA ${cra.toLowerCase()}`
  return OPEN_TESTS.includes(dt) ? `Drive test ${dt.toLowerCase()}` : dt
}
