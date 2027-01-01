// Ranking: the rules the page draws by, kept out of the components so they
// can be tested on their own (UEP-79). Every quantity, percentage, grade and
// place comes from the server (services/performance/ranking_grade.py).
import { fmtCount } from '../../../components/insights-kit/format'
import { FIRST_SHAMSI_YEAR, SHAMSI_MONTHS_EN, currentShamsiPeriod, shamsiMonthLength } from '../../../lib/shamsi'

export const LEAGUES = [
  { value: 'contractor', label: 'Contractors', one: 'Contractor' },
  { value: 'coordinator', label: 'Coordinators', one: 'Coordinator' },
  { value: 'regional_manager', label: 'Regional managers', one: 'Regional manager' },
]
/** What is ranked: its unit, the word for done, and the whole list it is part of. */
export const WORKS = [
  { value: 'dt', label: 'Drive test', short: 'DT', unit: 'site', done: 'tested', of: 'assigned sites' },
  { value: 'ict', label: 'ICT approval', short: 'ICT', unit: 'village', done: 'approved', of: 'drive-tested villages' },
  { value: 'cra', label: 'CRA approval', short: 'CRA', unit: 'village', done: 'approved', of: 'drive-tested villages' },
  { value: 'both', label: 'ICT + CRA', short: 'Both', unit: 'village', done: 'approved', of: 'drive-tested villages' },
]
export const SPANS = [
  { value: 'month', label: 'One month' },
  { value: 'year', label: 'Year to date' },
  { value: 'all', label: 'All to date' },
]
export const MEASURES = [
  { key: 'qty', name: 'Quantity' },
  { key: 'pct', name: 'Percentage' },
  { key: 'grade', name: 'Grade' },
]
const REASONS = { no_plan: 'No plan', too_few: 'Too few to compare', too_early: 'Nothing planned by today' }
/** A null month is the open one, so a saved link moves on with time. */
const DEFAULTS = { work: 'dt', span: 'all', year: null, month: null }

const find = (options, value) => options.find((o) => o.value === value)
export const leagueOf = (view) => find(LEAGUES, view.league)
export const workOf = ({ work }) => find(WORKS, work)

// ----- Months ------------------------------------------------------------------

const indexOf = ({ year, month }) => year * 12 + month - 1
const monthAt = (index) => ({ year: Math.floor(index / 12), month: (index % 12) + 1 })
export const monthKey = ({ year, month }) => `${year}-${month}`
export const monthName = ({ year, month }) => `${SHAMSI_MONTHS_EN[month - 1]} ${year}`

/** The months there are; before the first answer only the browser's own. */
export function monthsOf(data) {
  if (data) return { first: data.first, open: data.open }
  const now = currentShamsiPeriod() ?? { year: 1405, month: 1 }
  return { first: now, open: now }
}
/** What choosing a month writes: the open one is left out, so a link moves on. */
export function monthChange(key, months) {
  const [year, month] = key.split('-').map(Number)
  return key === monthKey(months.open) ? { year: null, month: null } : { year, month }
}

/** Newest first, from the open month back to the first one with data; the
 * chosen month is always among them. */
export function monthOptions({ first, open }, chosen) {
  const from = Math.min(indexOf(first), indexOf(chosen))
  return Array.from({ length: indexOf(open) - from + 1 }, (_, i) => monthAt(indexOf(open) - i))
    .map((m) => ({ value: monthKey(m), label: monthName(m) }))
}

// ----- The address carries everything ---------------------------------------------

const oneOf = (options, value, fallback) => (find(options, value) ? value : fallback)
const wholeNumber = (text) => (/^\d+$/.test(text ?? '') ? Number(text) : null)

/** The month an address names, or null for the open one. `month=0` was the
 * year to date (UEP-70): a past year is then read to its end. */
function readMonth(params, now) {
  const year = wholeNumber(params.get('year')) ?? now?.year
  const named = wholeNumber(params.get('month'))
  const month = named === 0 && year < now?.year ? 12 : named || now?.month
  const known = year >= FIRST_SHAMSI_YEAR && month >= 1 && month <= 12
  if (!known || (now && indexOf({ year, month }) >= indexOf(now))) return { year: null, month: null }
  return { year, month }
}

/** What an address shows: `?league=&work=&span=&year=&month=`. In old links
 * `tech` was the work; `by` is gone. */
export function readView(params, now = currentShamsiPeriod()) {
  return {
    league: oneOf(LEAGUES, params.get('league'), LEAGUES[0].value),
    work: oneOf(WORKS, params.get('work') ?? params.get('tech'), DEFAULTS.work),
    span: oneOf(SPANS, params.get('span'), params.get('month') === '0' ? 'year' : DEFAULTS.span),
    ...readMonth(params, now),
  }
}

/** The address of a view; what is the default is left out. */
export function writeView(view) {
  const out = new URLSearchParams()
  if (view.league !== LEAGUES[0].value) out.set('league', view.league)
  for (const key of Object.keys(DEFAULTS)) if (view[key] !== DEFAULTS[key]) out.set(key, String(view[key]))
  return out
}

export const cleared = (view) => ({ ...view, ...DEFAULTS })
export const isChanged = (view, key) => view[key] !== DEFAULTS[key]
export const isFiltered = (view) => Object.keys(DEFAULTS).some((key) => isChanged(view, key))

/** What the server is asked for: the league only picks a part of the answer. */
export const gradeParams = ({ work, span, year, month }) => ({ work, span, ...(year && { year, month }) })

// ----- Words ---------------------------------------------------------------------
// `data` is the server's answer, so the words always fit the numbers beside them.

export const byPlan = (data) => data.span !== 'all'
export const counted = (n, word) => `${fmtCount(n)} ${n === 1 ? word : `${word}s`}`

/** What the percentage is measured against. */
export function baseText(data) {
  if (!byPlan(data)) return workOf(data).of
  if (data.is_open) return 'plan by today'
  return data.span === 'month' ? 'month plan' : 'year plan'
}

export function periodText(data) {
  const [month] = monthName(data).split(' ')
  if (data.span === 'month') return data.is_open ? `${monthName(data)} until today` : `only ${monthName(data)}`
  if (data.span === 'year') return `${data.year} until ${data.is_open ? 'today' : `the end of ${month}`}`
  return data.is_open ? 'all until today' : `all until the end of ${monthName(data)}`
}

/** The line under each column title. */
export const captionOf = (data, key) => ({
  qty: `${workOf(data).unit}s ${workOf(data).done}`,
  pct: `of ${byPlan(data) ? 'the ' : ''}${baseText(data)}`,
  grade: 'by percentage',
})[key]

/** The month the places are compared with, or '' when there is none. */
export const beforeText = ({ before, span }) => (before ? `${span === 'month' ? '' : 'the end of '}${monthName(before)}` : '')

const TEENS = [11, 12, 13]
export const ordinal = (n) => `${n}${TEENS.includes(n % 100) ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`

export const reasonOf = (row) => REASONS[row.reason] ?? ''
export const valueText = (row, key) => ({
  qty: fmtCount(row.qty),
  pct: row.pct === null ? '–' : `${row.pct}%`,
  grade: row.grade ?? '–',
})[key]

// ----- The page ---------------------------------------------------------------------

/** The day the places are compared with: "30 Aban", or "Aban" for one month. */
export function sinceText({ before, span }) {
  if (!before) return ''
  const name = SHAMSI_MONTHS_EN[before.month - 1]
  return span === 'month' ? name : `${shamsiMonthLength(before.year, before.month)} ${name}`
}

/** All of the work together: what was asked for, what is done, and the share.
 * Who has no plan is left out of the share, as in their own row. */
export function totalsOf(rows) {
  const sum = (list, key) => list.reduce((n, row) => n + (row[key] ?? 0), 0)
  const measured = rows.filter((row) => row.base)
  const base = sum(measured, 'base')
  return { base, qty: sum(rows, 'qty'), share: base ? Math.round((100 * sum(measured, 'qty')) / base) : null }
}

/** How many people have each grade, and how many have none. */
export function gradeCounts(rows, grades) {
  return {
    counts: grades.map(({ grade }) => ({ grade, count: rows.filter((row) => row.grade === grade).length })),
    none: rows.filter((row) => !row.grade).length,
  }
}

/** Who needs the fewest to reach the next grade, or null. */
export function closestOf(rows) {
  const near = rows.filter((row) => row.to_next).sort((a, b) => a.to_next.count - b.to_next.count)
  return near[0] ?? null
}

/** What stands between a person and a better grade. */
export function nextText(row) {
  if (!row.grade) return row.reason === 'too_few' ? 'Too few to grade' : reasonOf(row)
  return row.to_next ? `${fmtCount(row.to_next.count)} more for ${row.to_next.grade}` : 'Top grade'
}

/** The place by grade now against the month before, in words; null when there
 * is nothing to compare. */
export function moveOf(row, data) {
  const { grade, grade_before: before } = row.places
  if (!data.before || !grade) return null
  const then = `${data.span === 'month' ? 'in' : 'at'} ${beforeText(data)}`
  if (!before) return { tone: 'same', text: 'new', why: `No place ${then}` }
  const up = before - grade
  const why = `${ordinal(before)} ${then}, ${ordinal(grade)} now`
  if (!up) return { tone: 'same', text: 'same', why }
  return { tone: up > 0 ? 'up' : 'down', text: `${Math.abs(up)} ${up > 0 ? 'up' : 'down'}`, why }
}

/** Everything the three columns say about one person, for a screen reader. */
export function spokenOf(row, data) {
  const { unit, done } = workOf(data)
  const base = row.base === null ? '' : `, ${fmtCount(row.base)} ${byPlan(data) ? 'in the ' : ''}${baseText(data)}`
  const pct = row.pct === null ? '' : `, ${row.pct}%`
  const grade = row.grade ? `grade ${row.grade}, ${ordinal(row.places.grade)} by grade` : reasonOf(row).toLowerCase()
  const move = moveOf(row, data)
  return `${counted(row.qty, unit)} ${done}${base}${pct}, ${grade}.${move ? ` ${move.why}.` : ''}`
}

export const isEmpty = (rows) => rows.every((row) => !row.qty && !row.base)

/** Whether there is anything to say about what the percentage counts. */
export const hasBasis = (person) => Boolean(person.base || person.early)
export const provincesTitle = (data) => (byPlan(data) ? `${workOf(data).done === 'tested' ? 'Tested' : 'Approved'} by province` : 'By province')

/** Everyone in the order of one measure. Who has no place stands last, by quantity. */
export const byPlace = (rows, key) => [...rows].sort((a, b) => (a.places[key] ?? Infinity) - (b.places[key] ?? Infinity) || a.places.qty - b.places.qty)

// ----- The panels ------------------------------------------------------------------------

/** "90% and more", "80 to 89%", "Below 70%". */
export function rangeOf(grades, i) {
  if (i === 0) return `${grades[0].from}% and more`
  const under = grades[i - 1].from
  return i === grades.length - 1 ? `Below ${under}%` : `${grades[i].from} to ${under - 1}%`
}

/** Five plain cases of the rule. Fixed: it explains
 * the grade, it is nobody's figure. */
export const EXAMPLE = [
  { qty: 90, base: 100, pct: 90, grade: 'A' },
  { qty: 255, base: 300, pct: 85, grade: 'B' },
  { qty: 240, base: 320, pct: 75, grade: 'C' },
  { qty: 150, base: 230, pct: 65, grade: 'D' },
  { qty: 200, base: 500, pct: 40, grade: 'D' },
]
