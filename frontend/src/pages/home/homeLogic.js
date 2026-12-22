// UEP Home's wording rules, kept apart from the components so they are tested
// on their own.

import { formatNumber } from '../../lib/numbers'

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

/** "Saturday, 10 October 2026", in the viewer's own time zone. */
export function englishDate(date = new Date()) {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date)
}

/** Good morning (05–11), afternoon (12–17), evening otherwise; local time. */
export function greeting(date = new Date()) {
  const h = date.getHours()
  if (h >= 5 && h < 12) return 'Good morning'
  if (h >= 12 && h < 18) return 'Good afternoon'
  return 'Good evening'
}

/** "14:05", local time. */
export function clock(date) {
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false }).format(date)
}

// ---------------------------------------------------------------------------
// To do, With others, and the lists behind every number (UEP-27, UEP-73)
// ---------------------------------------------------------------------------

/** Home's four statuses, most urgent first. `cls` names the mark's class. */
export const STATUSES = Object.freeze([
  { key: 'late', label: 'Late', cls: 'hs-late' },
  { key: 'due_soon', label: 'Due soon', cls: 'hs-due' },
  { key: 'on_time', label: 'On time', cls: 'hs-on-time' },
  { key: 'no_date', label: 'No date', cls: 'hs-no-date' },
])

/** The group an item with no province or contractor falls into (the server's words). */
export const NO_GROUP = Object.freeze({ province: 'No province', contractor: 'No contractor' })

/** The app each of Home's cards belongs to. */
export const CARD_APP = Object.freeze({ drive_test: 'drive-test', acceptance: 'acceptance', plans: 'monthly-plan' })

/** The work-card filter for the With others figure. */
export const WAITING = 'waiting'

export const statusLabel = (key) => (key === WAITING ? 'Waiting on others' : STATUSES.find((s) => s.key === key)?.label ?? key)

/** To do's parts, from GET /me/home totals: every status, and No date only
 * when there is some, so the parts always add up to To do. */
export function statusParts(totals) {
  return STATUSES.map((s) => ({ ...s, count: totals?.[`todo_${s.key}`] || 0 }))
    .filter((p) => p.key !== 'no_date' || p.count > 0)
}

/** What a row's number says with `filter` on: that part of the row. The
 * status filters are To do's parts, so a row someone else holds has 0;
 * With others shows those rows whole. */
export function rowCount(ticket, filter) {
  if (!filter) return ticket.count
  if (filter === WAITING) return ticket.holder === 'others' ? ticket.count : 0
  return ticket.holder === 'self' ? ticket[filter] || 0 : 0
}

/** A row's second line: { text, late }. Under a status filter the count is
 * already that part, so the line names the part. */
export function rowStatus(ticket, filter) {
  if (filter && filter !== WAITING && filter !== 'late') return { text: statusLabel(filter), late: false }
  if (ticket.late > 0) return { text: `${formatNumber(ticket.late)} late`, late: true }
  return { text: ticket.no_date === ticket.count ? 'No date' : 'On time', late: false }
}

const ownTickets = (tickets) => tickets.filter((t) => t.holder === 'self')

/** The items in `tickets` where the viewer acts next. */
export const ownTotal = (tickets) => ownTickets(tickets).reduce((n, t) => n + t.count, 0)

/** The viewer's own late items by app id, from the same tickets the cards show. */
export function lateByApp(groups = []) {
  return Object.fromEntries(groups.map((g) => [CARD_APP[g.key], ownTickets(g.tickets).reduce((n, t) => n + (t.late || 0), 0)]))
}

const SINGULAR = { sites: 'site', villages: 'village', fixes: 'fix', plans: 'plan', changes: 'change', days: 'day', items: 'item', lines: 'line' }

/** "1 site", "9 sites": the unit agreeing with its number. */
export function unitFor(n, unit) {
  if (!unit) return ''
  return n === 1 ? SINGULAR[unit] || unit : unit
}

/** "24 Nov": the footer's CPM date, in the viewer's time zone. */
export function shortDate(value) {
  if (!value) return null
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(new Date(value))
}

/** The Mojri tracker row (a reminder): its days, and whether it is late. */
export function mojriRow(ticket) {
  const days = ticket.mojri?.age_days ?? 0
  const stale = Boolean(ticket.mojri?.stale)
  return { days, stale, text: stale ? `upload is ${plural(days, 'day', 'days')} old` : 'Days since last upload' }
}

/** Every ticket on Home's cards, in card order. */
export const allTickets = (data) => (data?.groups || []).flatMap((g) => g.tickets)

/** Whether a row has something to show with `filter` on. A reminder counts
 * nothing: it stays when unfiltered, and under Late once it is stale. */
function isShown(ticket, filter) {
  if (ticket.holder === 'reminder') return ticket.count > 0 && (!filter || (filter === 'late' && mojriRow(ticket).stale))
  return rowCount(ticket, filter) > 0
}

/** The rows a card shows, split as the card draws them: the viewer's own
 * (with any reminder after them), then the ones others hold. */
export function cardSections(tickets, filter = null) {
  const live = tickets.filter((t) => isShown(t, filter))
  return {
    mine: [...ownTickets(live), ...live.filter((t) => t.holder === 'reminder')],
    theirs: live.filter((t) => t.holder === 'others'),
  }
}

/** A list item's age bar: { width (% of the track), tick (% where the SLA
 * falls), text }. The track spans twice the SLA, so the tick sits at its
 * middle; an item with no SLA fills against itself. */
export function ageBar(item) {
  if (item.status === 'no_date') return { width: 100, tick: null }
  if (item.age_days == null) return { width: 0, tick: null }
  if (!item.sla_days) return { width: Math.min(100, item.age_days * 4), tick: null }
  const span = item.sla_days * 2
  return { width: Math.min(100, (item.age_days / span) * 100), tick: 50 }
}

/** The queue page with the panel's filter and search, for "Open in {app}". */
export function openUrl(url, { status, q } = {}) {
  const [path, query = ''] = url.split('?')
  const params = new URLSearchParams(query)
  if (status && status !== 'all') params.set('status', status)
  if (q && q.trim()) params.set('q', q.trim())
  const text = params.toString()
  return text ? `${path}?${text}` : path
}
