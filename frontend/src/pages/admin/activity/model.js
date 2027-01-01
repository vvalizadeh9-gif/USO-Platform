// Admin › User activity (UEP-48, redrawn in UEP-124): the display rules. The
// server counts. It shows use, not performance: nobody is ranked here.
import { clockOfMoment, readDay } from '../../../lib/dayWords'
import { dayToIso } from '../../../lib/shamsi'
import { roleLabel } from '../../../lib/roles'

export const RANGES = [{ value: '7', label: '7 days' }, { value: '30', label: '30 days' }, { value: 'custom', label: 'Custom' }]
const DEFAULT_RANGE = '30'
export const ORDERS = [{ value: 'quiet', label: 'Quietest first' }, { value: 'busy', label: 'Busiest first' }]

/** Fixed steps, so a color means the same for everybody and in every period. */
export const STEPS = [[1, '1 to 5'], [6, '6 to 15'], [16, '16 to 30'], [31, 'Over 30']]
/** The look of a square: 0 not in UEP, `in` only signed in, 1 to 4 by actions. */
export const levelOf = (actions, signins) => (actions ? STEPS.filter(([from]) => actions >= from).length : signins ? 'in' : 0)

const GROUPS = [
  { value: 'coordinator', label: 'Coordinators', roles: ['Coordinator'] },
  { value: 'manager', label: 'Regional managers', short: 'Managers', roles: ['RegionalManager'] },
  { value: 'contractor', label: 'Contractors', roles: ['Contractor'] },
  { value: 'office', label: 'PM and viewers', short: 'Office', roles: ['PM', 'Viewer', 'Admin'] },
  { value: 'team', label: 'Fix teams', short: 'Teams', roles: null },
]
const groupOf = (role) => (GROUPS.find(({ roles }) => roles?.includes(role)) ?? GROUPS.at(-1)).value
/** The groups that have people, as the tabs and the headings name them. */
export const groupsOf = (rows) => GROUPS.filter(({ value }) => rows.some((row) => groupOf(row.role) === value))

// ----- The address -----------------------------------------------------------------

const oneOf = (options, value, fallback) => (options.some((o) => o.value === value) ? value : fallback)

export function readView(params) {
  const [from, to] = [readDay(params.get('from')), readDay(params.get('to'))]
  const range = oneOf(RANGES, params.get('range'), DEFAULT_RANGE)
  const whole = range !== 'custom' || (from !== null && to !== null && from <= to)
  const who = Number(params.get('who')) || null
  return {
    range: whole ? range : DEFAULT_RANGE, from: range === 'custom' && whole ? from : null, to: range === 'custom' && whole ? to : null,
    group: oneOf(GROUPS, params.get('group'), 'all'), order: oneOf(ORDERS, params.get('order'), 'quiet'),
    who, day: who ? readDay(params.get('day')) : null,
  }
}

export function writeView(view) {
  const out = new URLSearchParams()
  if (view.range !== DEFAULT_RANGE) out.set('range', view.range)
  if (view.range === 'custom') {
    out.set('from', dayToIso(view.from))
    out.set('to', dayToIso(view.to))
  }
  if (view.group !== 'all') out.set('group', view.group)
  if (view.order !== 'quiet') out.set('order', view.order)
  if (view.who) out.set('who', String(view.who))
  if (view.who && view.day !== null) out.set('day', dayToIso(view.day))
  return out
}

export const summaryParams = ({ range, from, to }) => ({ range, ...(range === 'custom' && { from: dayToIso(from), to: dayToIso(to) }) })

// ----- The people -------------------------------------------------------------------

/** Each person with the days they used UEP. */
export const peopleOf = (rows) => rows.map((row) => ({
  ...row, group: groupOf(row.role), total: row.cells.reduce((a, b) => a + b, 0),
  used: row.cells.filter((n, i) => n || row.signins[i]).length,
}))

const silence = (row) => row.ago ?? Infinity
const ORDER = {
  quiet: (a, b) => (silence(b) === silence(a) ? a.used - b.used || a.total - b.total : silence(b) - silence(a)),
  busy: (a, b) => b.used - a.used || b.total - a.total,
}
export const ordered = (people, order) => [...people].sort(ORDER[order])
export const isQuiet = (row, days) => silence(row) >= days

/** "today 14:52", "yesterday", "12 days ago", "never". */
export function sinceText(row) {
  if (row.ago === null) return 'never'
  if (row.ago === 0) return `today ${clockOfMoment(row.last_seen)}`
  return row.ago === 1 ? 'yesterday' : `${row.ago} days ago`
}
export const roleText = ({ role }) => (role === 'PM' ? 'PM' : roleLabel(role))
