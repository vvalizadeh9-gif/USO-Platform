// Activity: the rules the page draws by, kept out of the components so they
// can be tested on their own (UEP-43b, UEP-78). Every number comes from the
// server (app/services/activity); nothing here counts an activity.
import { fmtCount } from '../../../components/insights-kit/format'

export const POLL_MS = 60_000

export const PERIODS = [
  { value: 'day', label: 'Day', empty: 'on this day' },
  { value: 'week', label: 'Week', empty: 'in this week' },
  { value: 'month', label: 'Month', empty: 'in this month' },
]
const DEFAULT_PERIOD = 'day'
/** What Daybook also had; an old link opens the month that holds its date. */
const RETIRED_PERIODS = ['year', 'custom']

export const LENS_LABELS = { contractor: 'Contractor', coordinator: 'Coordinator', province: 'Province' }
const LENSES = Object.keys(LENS_LABELS)
export const lensesFor = (own) => (own ? ['province'] : LENSES)

/** The four totals: the cards, and the columns of the table. */
export const TOTALS = [
  { key: 'dt', name: 'Drive-tested', unit: 'sites', mark: 'accepted', tone: 'accepted', icon: 'tested' },
  { key: 'filed', name: 'Filed', unit: 'villages', mark: 'waiting', tone: 'waiting', icon: 'filed' },
  { key: 'ict', name: 'ICT approved', unit: 'villages', mark: 'accepted', tone: 'accepted', icon: 'accepted' },
  { key: 'cra', name: 'CRA approved', unit: 'villages', mark: 'accepted', tone: 'accepted', icon: 'accepted' },
]
const totalOf = (key) => TOTALS.find((t) => t.key === key)

// ----- Words ----------------------------------------------------------------

/** "1 village", "12 villages": `unit` is the plural. */
export function amount(n, unit) {
  const one = unit === 'activities' ? 'activity' : unit.slice(0, -1)
  return `${fmtCount(n)} ${n === 1 ? one : unit}`
}

/** The second line of a card: its parts, and what of it is bad news. */
export function secondOf(key, totals) {
  if (key === 'dt') return { text: amount(totals.dt_villages, 'villages') }
  if (key === 'filed') return { text: `ICT ${fmtCount(totals.filed_ict)}, CRA ${fmtCount(totals.filed_cra)}` }
  const rejected = totals[`${key}_rejected`]
  return { text: `${fmtCount(rejected)} rejected`, bad: rejected > 0 }
}

export const isEmpty = (totals) => !Object.values(totals).some(Boolean)

/** Among equal rows, who did more in all comes first. */
export const byWork = (a, b) => sumOf(b) - sumOf(a)
const sumOf = (row) => TOTALS.reduce((sum, { key }) => sum + row[key], 0)

// ----- The address carries everything -----------------------------------------

const isDate = (text) => /^\d{4}-\d{2}-\d{2}$/.test(text ?? '') && !Number.isNaN(Date.parse(text))
const oneOf = (options, value) => (options.includes(value) ? value : null)

function periodOf(value) {
  if (RETIRED_PERIODS.includes(value)) return 'month'
  return oneOf(PERIODS.map((p) => p.value), value) ?? DEFAULT_PERIOD
}

/** What an address shows: `?period=&from=&lens=&type=&<lens>=<member>`. An
 * old Daybook link opens the nearest view there is. */
export function readView(params, own) {
  const lenses = lensesFor(own)
  const lens = oneOf(lenses, params.get('lens')) ?? lenses[0]
  const by = [lens, ...lenses].find((key) => params.get(key))
  return {
    period: periodOf(params.get('period')),
    from: isDate(params.get('from')) ? params.get('from') : null,
    lens,
    type: oneOf(TOTALS.map((t) => t.key), params.get('type')),
    member: by ? { lens: by, key: params.get(by) } : null,
  }
}

/** The address of a view; what is the default is left out. */
export function writeView(view, own) {
  const out = new URLSearchParams()
  if (view.period !== DEFAULT_PERIOD) out.set('period', view.period)
  if (view.from) out.set('from', view.from)
  if (view.lens !== lensesFor(own)[0]) out.set('lens', view.lens)
  if (view.type) out.set('type', view.type)
  if (view.member) out.set(view.member.lens, view.member.key)
  return out
}

export const periodParams = ({ period, from }) => ({ period, ...(from && { from }) })

/** What the list is asked for: the period, and the number it stands for. */
export const listParams = (view) => ({
  ...periodParams(view),
  ...(view.type && { type: view.type }),
  ...(view.member && { [view.member.lens]: view.member.key }),
})

// ----- The filter ----------------------------------------------------------------

export const isFiltered = ({ type, member }) => Boolean(type || member)

const sameMember = (a, b) => a?.lens === b?.lens && a?.key === b?.key
export const isPicked = (view, type, member = null) => view.type === type && sameMember(view.member, member)

/** A number filters the list to what it counts; the same one again clears it. */
export const pick = (view, type, member = null) => (
  isPicked(view, type, member) ? { type: null, member: null } : { type, member })

/** "Kavir Towers: ICT approved" on the chip. */
export function filterName({ type, member }, rows) {
  const name = member && (rows.find((row) => row.key === member.key)?.label ?? member.key)
  return [name, type && totalOf(type).name].filter(Boolean).join(': ')
}

/** The line under "Activity list": the number that was clicked, or how many. */
export function listSummary(type, { total, counts }) {
  if (!type) return amount(total, 'activities')
  const n = amount(counts[type], totalOf(type).unit)
  return type === 'ict' || type === 'cra' ? `${n} approved, ${fmtCount(counts[`${type}_rejected`])} rejected` : n
}

// ----- One activity ----------------------------------------------------------------

const LOOKS = {
  dt: { icon: 'tested', tone: 'accepted' },
  filed: { icon: 'filed', tone: 'waiting' },
  approved: { icon: 'accepted', tone: 'accepted' },
  rejected: { icon: 'rejected', tone: 'rejected' },
}
export const lookOf = (item) => LOOKS[item.type]
export const titleOf = (item) => (item.type === 'dt' ? `Site ${item.site_code}` : amount(item.villages.length, 'villages'))
export const tagOf = (item) => (item.type === 'dt' ? 'Drive-tested' : `${item.authority} ${item.type}`)

const tehran = (options) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tehran', ...options })
const CLOCK = tehran({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const DAY = tehran({ weekday: 'long', day: 'numeric', month: 'short' })
export const clockOf = (item) => CLOCK.format(new Date(item.at))

/** The items under their days, in Tehran: `[[day, items]]`. */
export function byDay(items) {
  const days = new Map()
  for (const item of items) {
    const day = DAY.format(new Date(item.at))
    days.set(day, [...(days.get(day) ?? []), item])
  }
  return [...days]
}

export const isFriday = (iso) => new Date(`${iso}T00:00:00Z`).getUTCDay() === 5
