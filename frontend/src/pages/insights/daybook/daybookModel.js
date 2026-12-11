// Daybook: the rules the tab draws by, kept out of the components so they can
// be tested on their own (UEP-43b). Every number comes from the server
// (app/services/activity); nothing here counts an activity.
import { formatNumber } from '../../../lib/numbers'

export const PERIODS = [
  { key: 'day', label: 'Day' },
  { key: 'week', label: 'Week' },
  { key: 'month', label: 'Month' },
  { key: 'year', label: 'Year' },
  { key: 'custom', label: 'Custom' },
]
export const DEFAULT_PERIOD = 'day'

/** The four lenses of "Who is moving", with the word a chip and a header use. */
export const LENSES = [
  { key: 'contractor', label: 'Contractor' },
  { key: 'coordinator', label: 'Coordinator' },
  { key: 'province', label: 'Province' },
  { key: 'region', label: 'CRA region' },
]
export const FILTER_KEYS = LENSES.map((l) => l.key)

/** Colour is meaning: graphite DT, amber filed, green approved, red rejected. */
export const COLUMNS = [
  { key: 'dt', metric: 'dt', title: 'DT done (sites)', coordinatorTitle: 'DT reviewed (sites)', edge: 'dt' },
  { key: 'filed', metric: 'filed', title: 'Filed (villages)', edge: 'filed' },
  { key: 'approved', metric: 'approved', title: 'Approved (villages)', edge: 'approved' },
  { key: 'rejected', metric: 'rejected', title: 'Rejected (villages)', edge: 'rejected' },
]

export const TILE_TYPES = { dt: 'dt', filed: 'filed', ict: 'ict', cra: 'cra' }
export const TYPE_LABELS = {
  dt: 'DT done only', filed: 'Filings only', ict: 'ICT decisions only', cra: 'CRA decisions only',
}

export const POLL_MS = 60_000

export function lensOf(value, own) {
  const fallback = own ? 'province' : 'contractor'
  return LENSES.some((l) => l.key === value) && !(own && value === 'contractor') ? value : fallback
}

export function lensLabel(key) {
  return LENSES.find((l) => l.key === key)?.label ?? key
}

// ----- The URL carries everything ---------------------------------------------

/** The state in a URL: period, from, to, lens, the four filters and the type. */
export function readState(params, own = false) {
  const period = PERIODS.some((p) => p.key === params.get('period')) ? params.get('period') : DEFAULT_PERIOD
  const filters = {}
  FILTER_KEYS.forEach((k) => {
    if (params.get(k)) filters[k] = params.get(k)
  })
  const type = Object.keys(TILE_TYPES).includes(params.get('type')) ? params.get('type') : null
  return {
    period,
    from: params.get('from') || null,
    to: params.get('to') || null,
    lens: lensOf(params.get('lens'), own),
    filters,
    type,
  }
}

/** The query string for a state; defaults are left out so a link stays short. */
export function writeState(state, own = false) {
  const out = new URLSearchParams()
  if (state.period && state.period !== DEFAULT_PERIOD) out.set('period', state.period)
  if (state.from) out.set('from', state.from)
  if (state.to && state.period === 'custom') out.set('to', state.to)
  if (state.lens && state.lens !== lensOf(null, own)) out.set('lens', state.lens)
  FILTER_KEYS.forEach((k) => state.filters?.[k] && out.set(k, state.filters[k]))
  if (state.type) out.set('type', state.type)
  return out
}

/** What every Daybook request carries: the period and the filters (the lens
 * only for the summary, the type only for the activity list). */
export function filterParams(state) {
  const params = { period: state.period }
  if (state.from) params.from = state.from
  if (state.period === 'custom' && state.to) params.to = state.to
  FILTER_KEYS.forEach((k) => state.filters?.[k] && (params[k] = state.filters[k]))
  return params
}

/** A custom range is valid until its end comes before its start. */
export function rangeError(state) {
  if (state.period !== 'custom' || !state.from || !state.to) return null
  return state.to < state.from ? 'End date is before the start date. Pick a later end date.' : null
}

export function addFilter(state, lens, name) {
  return { ...state, filters: { ...state.filters, [lens]: name } }
}

export function removeFilter(state, lens) {
  const filters = { ...state.filters }
  delete filters[lens]
  return { ...state, filters }
}

/** One chip per active filter: "Province · Tehran". */
export function chipsOf(filters) {
  return LENSES.filter((l) => filters[l.key]).map((l) => ({
    key: l.key, label: `${l.label} · ${filters[l.key]}`, aria: `Remove filter ${filters[l.key]}`,
  }))
}

// ----- Numbers ------------------------------------------------------------------

/** A count, or "–" for zero, in grey: an empty cell is not a number to read. */
export function fmtN(value) {
  return value ? formatNumber(value) : '–'
}

/** The bar of one cell, scaled per column to its largest value. */
export function barScale(value, max) {
  return max > 0 ? Math.min(value / max, 1) : 0
}

export function columnMax(rows, key) {
  return Math.max(1, ...rows.map((r) => r[key]))
}

export function columnTitle(column, lens) {
  return lens === 'coordinator' && column.coordinatorTitle ? column.coordinatorTitle : column.title
}

export function tileName(tile, lens) {
  return tile.key === 'dt' && lens === 'coordinator' ? 'DT reviewed' : tile.name
}

export function plural(n, one, many) {
  return `${formatNumber(n)} ${n === 1 ? one : many}`
}

/** The line under a tile's figure. */
export function tileSub(tile) {
  if (tile.key === 'dt') return tile.value ? `on ${plural(tile.provinces, 'province', 'provinces')}` : '–'
  if (tile.key === 'filed') return `ICT ${formatNumber(tile.ict)} · CRA ${formatNumber(tile.cra)}`
  return `${formatNumber(tile.rejected)} rejected`
}

// ----- Quiet rows ------------------------------------------------------------------

export function lastAction(days) {
  if (days == null) return 'no action recorded'
  if (days === 0) return 'today'
  return `${plural(days, 'day', 'days')} ago`
}

export function quietAria(row) {
  return `Filter by ${row.name}. No activity, ${row.waiting}, last action ${lastAction(row.last_days)}`
}

/** What the "+ N" toggle says. Province lists active provinces only, so its
 * toggle also holds the quiet ones. */
export function hiddenToggle(lens, quiet, idle, open) {
  const n = lens === 'province' ? quiet.length + idle.length : idle.length
  if (!n) return null
  const rest = lens === 'province' ? 'with no activity' : 'with no activity and nothing waiting'
  return open ? `Hide ${n} ${rest}` : `+ ${n} ${rest}`
}

// ----- The activity list --------------------------------------------------------------

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** The Tehran wall clock of an instant, as its parts. */
export function tehranParts(iso) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'numeric',
    weekday: 'short', hourCycle: 'h23',
  }).formatToParts(new Date(iso))
  const get = (t) => parts.find((p) => p.type === t)?.value
  return { hh: get('hour'), mm: get('minute'), day: Number(get('day')), month: Number(get('month')), weekday: get('weekday') }
}

/** The time on a row: the clock in Day, "Sat 09:12" in Week, the date after. */
export function timeLabel(iso, period) {
  const t = tehranParts(iso)
  const clock = `${t.hh}:${t.mm}`
  if (period === 'day') return clock
  if (period === 'week') return `${t.weekday} ${clock}`
  return `${t.day} ${MONTHS[t.month - 1]}`
}

export { DAY_NAMES }

const TAGS = {
  dt: 'DT done',
  filed: (item) => `${item.authority} filed`,
  approved: (item) => `${item.authority} approved`,
  rejected: (item) => `${item.authority} rejected`,
}

export function tagOf(item) {
  const tag = TAGS[item.type]
  return typeof tag === 'function' ? tag(item) : tag
}

/** The bold line: a site, "N villages" for a letter, or the village. */
export function titleOf(item) {
  if (item.kind === 'dt') return item.site_code
  if (item.kind === 'letter') return `${formatNumber(item.village_count)} villages`
  return item.villages[0]?.code ?? ''
}

/** The grey line as parts, so a Persian province name (`fa`) can be isolated
 * from the English around it and keep the order the sentence has. */
export function subParts(item) {
  const province = item.province && { text: item.province, fa: true }
  const parts = item.kind === 'dt'
    ? [item.contractor, province, plural(item.village_count, 'village', 'villages'),
      item.by && `reviewed by ${item.by}`]
    : [item.kind === 'letter' ? `Letter ${item.letter}` : `Site ${item.site_code}`, item.contractor, province,
      item.by && `by ${item.by}`]
  return parts.filter(Boolean).map((p) => (typeof p === 'string' ? { text: p } : p))
}

/** The grey line: who, where, and who recorded it when that is not the contractor. */
export function subOf(item) {
  return subParts(item).map((p) => p.text).join(' · ')
}

export function feedAria(item, period) {
  return `${tagOf(item)}, ${titleOf(item)}, ${subOf(item)}, ${timeLabel(item.at, period)}`
}

export function pendingLabel(count) {
  return `${formatNumber(count)} new ${count === 1 ? 'activity' : 'activities'}`
}

/** The village page a chip opens (the same target the bell uses). */
export function villagePath(authority, villageId) {
  return `/filing/${String(authority || 'ICT').toLowerCase()}?village=${villageId}`
}

// ----- The drill panel -------------------------------------------------------------------

/** What a click on a number sends: the page's filters plus the metric, and
 * for a row's number, that row as one more filter. */
export function drillTarget(state, { metric, authority, lens, name }) {
  const params = { ...filterParams(state), metric }
  if (authority) params.authority = authority
  if (lens && name) params[lens] = name
  return params
}

export function drillView(title, crumb, params, metric) {
  return {
    kind: 'status', title, crumb, params,
    endpoint: '/kpi/daybook/drill', xlsx: '/kpi/daybook/drill.xlsx',
    unit: metric === 'dt' ? 'sites' : 'villages',
  }
}
