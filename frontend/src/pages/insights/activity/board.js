// Activity on the computer (UEP-124): the rules its page draws by. What each
// one did, never what waits. Every number comes from the server
// (app/services/activity/table.py). The phone's rules are in model.js.
import { fmtCount } from '../../../components/insights-kit/format'
import { clockOfMoment, dayMonth, dayOfMoment, longDay, readDay, shamsiDayMonth } from '../../../lib/dayWords'
import { dayToIso } from '../../../lib/shamsi'

export const PERIODS = [
  { value: 'day', label: 'Day' }, { value: 'last7', label: '7 days' },
  { value: 'month', label: 'Month' }, { value: 'custom', label: 'Custom' },
]
const DEFAULT_PERIOD = 'last7'
/** Periods of older links, and what they open now. */
const OLD_PERIODS = { week: 'last7', year: 'month' }

export const LENSES = [
  { value: 'contractor', label: 'Contractors' }, { value: 'coordinator', label: 'Coordinators' },
  { value: 'rm', label: 'Regional managers' }, { value: 'province', label: 'Provinces' },
]

/** One number of a row: `of` reads it, `step` is what the list is asked for. */
const column = (key, name, look, of, step = key) => ({ key, name, look, of, step })
const authority = (name) => {
  const key = name.toLowerCase()
  return {
    value: key, label: name,
    columns: [
      column('filed', `Filed at ${name}`, 'wait', (row) => row[`filed_${key}`]),
      column(key, `Approved by ${name}`, 'done', (row) => row[key]),
      column('rejected', `Rejected by ${name}`, 'bad', (row) => row[`${key}_rejected`]),
    ],
  }
}
/** The tabs of work. All holds every step; a tab holds only its own. */
export const TABS = [
  {
    value: 'all', label: 'All',
    columns: [
      column('dt', 'Drive-tested', 'done', (row) => row.dt_villages), column('filed', 'Filed', 'wait', (row) => row.filed),
      column('ict', 'ICT approved', 'done', (row) => row.ict), column('cra', 'CRA approved', 'done', (row) => row.cra),
      column('rejected', 'Rejected', 'bad', (row) => row.ict_rejected + row.cra_rejected),
    ],
  },
  {
    value: 'dt', label: 'Drive test',
    columns: [
      column('dt', 'Villages tested', 'done', (row) => row.dt_villages),
      column('sites', 'Sites tested', 'done', (row) => row.dt, 'dt'),
    ],
  },
  authority('ICT'), authority('CRA'),
]
export const tabOf = (view) => TABS.find((tab) => tab.value === view.tab)

// ----- The address carries everything -----------------------------------------

const oneOf = (options, value, fallback = null) => (options.some((o) => (o.value ?? o.key) === value) ? value : fallback)

/** What an address shows: `?period=&from=&to=&lens=&tab=&step=&<lens>=<member>`. */
export function readView(params, own) {
  const asked = params.get('period')
  const lens = own ? 'province' : oneOf(LENSES, params.get('lens'), LENSES[0].value)
  const tab = oneOf(TABS, params.get('tab') ?? params.get('type'), 'all')
  const [from, to] = [readDay(params.get('from')), readDay(params.get('to'))]
  const period = oneOf(PERIODS, OLD_PERIODS[asked] ?? asked, DEFAULT_PERIOD)
  const whole = period !== 'custom' || (from !== null && to !== null && from <= to)
  return {
    period: whole ? period : DEFAULT_PERIOD, from: whole ? from : null, to: period === 'custom' && whole ? to : null,
    lens, tab, step: oneOf(tabOf({ tab }).columns, params.get('step')), who: params.get(lens) || null,
  }
}

/** The address of a view; what is the default is left out. */
export function writeView(view, own) {
  const out = new URLSearchParams()
  if (view.period !== DEFAULT_PERIOD) out.set('period', view.period)
  if (view.from !== null) out.set('from', dayToIso(view.from))
  if (view.period === 'custom') out.set('to', dayToIso(view.to))
  if (!own && view.lens !== LENSES[0].value) out.set('lens', view.lens)
  if (view.tab !== 'all') out.set('tab', view.tab)
  if (view.step) out.set('step', view.step)
  if (view.who) out.set(view.lens, view.who)
  return out
}

/** What every question of the page is asked with. */
export const periodParams = ({ period, from, to, tab }) => ({
  period, ...(from !== null && { from: dayToIso(from) }), ...(to !== null && { to: dayToIso(to) }), ...(tab !== 'all' && { work: tab }),
})
/** ... and the list: one member, and one of its numbers. */
export const listParams = (view) => {
  const column = tabOf(view).columns.find(({ key }) => key === view.step)
  return { ...periodParams(view), ...(column && { step: column.step }), ...(view.who && { [view.lens]: view.who }) }
}

// ----- The days -----------------------------------------------------------------

/** The server's period as day numbers. */
export const spanOf = ({ from, last, first, today }) => ({ from: readDay(from), to: readDay(last), first: readDay(first), today: readDay(today) })

/** The days a press of a period shows: it keeps the last day on the screen. */
export function periodChange(period, view, span) {
  if (period === 'custom') return { period, from: Math.max(span.first, span.to - 13), to: span.to }
  return { period, from: span.to === span.today ? null : span.to, to: null }
}

/** One step back (-1) or on (1); null where UEP has nothing. */
export function stepChange(way, view, { prev, next }, span) {
  if (view.period !== 'custom') {
    const day = readDay(way < 0 ? prev : next)
    return day === null ? null : { from: day === span.today ? null : day }
  }
  const long = span.to - span.from + 1
  const [from, to] = [Math.max(span.first, span.from + way * long), Math.min(span.today, span.to + way * long)]
  return (way < 0 ? span.from <= span.first : span.to >= span.today) ? null : { from, to }
}

/** Chosen in the calendar: one day is a day, more are a custom period. */
export const takeChange = (from, to, today) => (from === to
  ? { period: 'day', from: from === today ? null : from, to: null } : { period: 'custom', from, to })

// ----- Words and order ------------------------------------------------------------

export const villages = (n) => `${fmtCount(n)} village${n === 1 ? '' : 's'}`
export const sites = (n) => `${fmtCount(n)} site${n === 1 ? '' : 's'}`

/** Villages done in the period. A rejection is not work, and a site holds
 * villages that are counted already. */
const workOf = (row, columns) => columns.reduce((sum, { key, look, of }) => sum + (look === 'bad' || key === 'sites' ? 0 : of(row)), 0)

/** The most work first, then the newest; work without an owner stands last. */
export function ordered(rows, columns) {
  const late = (row) => Date.parse(row.last ?? 0) || 0
  return [...rows].sort((a, b) => Boolean(a.nobody) - Boolean(b.nobody) || workOf(b, columns) - workOf(a, columns) || late(b) - late(a))
}

export function lastWork(row, today) {
  if (!row.last) return 'no work yet'
  const day = dayOfMoment(row.last)
  return `last work ${day === today ? `today ${clockOfMoment(row.last)}` : dayMonth(day)}`
}

/** The line under "What they did". */
export function listWords(tab, counts) {
  const done = counts.dt_villages + counts.filed + counts.ict + counts.cra
  const rejected = counts.ict_rejected + counts.cra_rejected
  if (!done && !counts.dt && rejected) return `${villages(rejected)} rejected`
  return `${villages(done)}${tab === 'dt' ? ` in ${sites(counts.dt)}` : ''}${rejected ? `, ${fmtCount(rejected)} rejected` : ''}`
}

const DID = { dt: () => 'drive-tested', filed: (item) => `filed at ${item.authority}`, approved: (item) => `approved by ${item.authority}`, rejected: (item) => `rejected by ${item.authority}` }
const LOOKS = { filed: 'wait', rejected: 'bad' }
/** One activity: its words and its color. */
export const itemWords = (item) => ({
  what: item.type === 'dt' ? `Site ${item.site_code}` : villages(item.villages.length), did: DID[item.type](item), look: LOOKS[item.type] ?? 'done',
})

/** The items under their Tehran days, newest first. */
export function daysOf(items) {
  const days = new Map()
  for (const item of items) {
    const day = dayOfMoment(item.at)
    days.set(day, [...(days.get(day) ?? []), item])
  }
  return [...days].map(([day, list]) => ({ day, name: longDay(day), shamsi: shamsiDayMonth(day), list }))
}
