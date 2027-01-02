// What Home's Drive test, Acceptance and Monthly plan cards say when no filter
// is on: the unfinished work (GET /me/home `progress`), grouped by who holds
// it. Kept apart from the card so the rules are tested on their own.

import { formatNumber } from '../../lib/numbers'

/** Staff drive-test steps, in the order a site passes through them. */
const STAFF_STEPS = [
  { key: 'hc_assign', label: 'To assign for health check', tone: 'own', to: '/health-check?tab=assign' },
  { key: 'hc_check', label: 'In health check', tone: 'other', to: '/health-check?tab=checks' },
  { key: 'hc_review', label: 'Health check to review', tone: 'own', to: '/health-check?tab=checks&filter=to_decide' },
  { key: 'fix', label: 'Problem being fixed', tone: 'rest', to: '/health-check?tab=checks&view=teams' },
  { key: 'dt_assign', label: 'To assign for drive test', tone: 'own', to: '/drive-test?tab=assign' },
  { key: 'dt_test', label: 'With drive test contractor', tone: 'other', to: '/drive-test?tab=in-progress' },
  { key: 'dt_review', label: 'Drive test to review', tone: 'own', to: '/drive-test?tab=tests&view=review' },
]

const CONTRACTOR_STEPS = [
  { key: 'hc_submit', label: 'Health check to submit', tone: 'own', to: '/my-health-check' },
  { key: 'dt_todo', label: 'Drive test to do', tone: 'own', to: '/my-drive-tests?tab=todo&status=with_contractor' },
  { key: 'dt_redo', label: 'Sent back to redo', tone: 'own', to: '/my-drive-tests?tab=todo&status=sent_back' },
  { key: 'dt_review', label: 'Waiting for review', tone: 'rest', to: '/my-drive-tests?tab=submitted' },
]

const STAFF_HOLDERS = [
  { key: 'own', label: 'Your action', note: 'Assign and review' },
  { key: 'other', label: 'With contractors', note: 'Health check and drive test' },
  { key: 'rest', label: 'With teams', note: 'Problems being fixed' },
]

const CONTRACTOR_HOLDERS = [
  { key: 'own', label: 'Your action', note: 'Health check and drive test' },
  { key: 'rest', label: 'Waiting for review', note: 'With PM or coordinator' },
]

/** What each authority still has to approve, the same for staff and
 * contractors. A village that waits for both is in both numbers, and once in
 * the card's total. */
const AUTHORITIES = [
  { key: 'ict', label: 'Pending ICT', tone: 'other', of: ['both', 'ict_only'], to: '/filing?authority=ICT' },
  { key: 'cra', label: 'Pending CRA', tone: 'rest', of: ['both', 'cra_only'], to: '/filing?authority=CRA' },
]

/** What the viewer does about a queue, as a verb: the same with a filter on. */
const DO = {
  hc_review: 'Review health checks', dt_assign: 'Assign drive tests', dt_review: 'Review drive tests',
  dt_redo: 'Repeat returned drive tests', dt_todo: 'Do drive tests', hc_submit: 'Send health check results',
}
export const taskLabel = (ticket) => DO[ticket.queue_key] ?? (ticket.holder === 'self' ? ticket.label : ticket.short_label)

const lateIn = (tickets) => tickets.filter((t) => t.holder === 'self').reduce((n, t) => n + (t.late || 0), 0)

/** Queues a summary card already counts; the rest keep their own row. */
const COUNTED = {
  drive_test: new Set(['hc_assign', 'hc_review', 'hc_submit', 'dt_assign', 'dt_review', 'dt_todo', 'dt_redo', 'dt_with_contractors', 'fixes_open']),
  acceptance: new Set(['ict_pending', 'cra_pending', 'ict_case_waiting', 'cra_case_waiting']),
}

const counts = (breakdown) => Object.fromEntries(breakdown.parts.map((p) => [p.key, p.count]))

const withCounts = (defs, breakdown) => {
  const by = counts(breakdown)
  return defs.map((d) => ({ ...d, count: by[d.key] || 0 }))
}

/** A group's rows that the summary does not already count. */
export function extraTickets(group) {
  const counted = COUNTED[group.key]
  return (group.tickets || []).filter((t) => t.count > 0 && !counted?.has(t.queue_key))
}

/** Sites to assign for health check are in no To do figure on Home, so the
 * line says how many of its number they are. */
function actionNote(steps, contractor) {
  if (contractor) return 'Health check and drive test'
  const own = steps.filter((s) => s.tone === 'own')
  const backlog = own.find((s) => s.key === 'hc_assign')?.count || 0
  const todo = own.reduce((n, s) => n + s.count, 0) - backlog
  return backlog ? `${formatNumber(todo)} to do, ${formatNumber(backlog)} backlog` : 'Assign and review'
}

function driveTestCard(group, breakdown, contractor) {
  const steps = withCounts(contractor ? CONTRACTOR_STEPS : STAFF_STEPS, breakdown)
  const parts = (contractor ? CONTRACTOR_HOLDERS : STAFF_HOLDERS).map((holder) => ({
    ...holder,
    tone: holder.key,
    count: steps.filter((s) => s.tone === holder.key).reduce((n, s) => n + s.count, 0),
    ...(holder.key === 'own' ? { note: actionNote(steps, contractor), late: lateIn(group.tickets.filter((t) => COUNTED.drive_test.has(t.queue_key))) } : {}),
  }))
  return {
    note: contractor ? 'Assigned to you, not yet done' : 'On air, not yet tested',
    total: breakdown.total,
    unit: breakdown.total === 1 ? 'site' : 'sites',
    parts,
    steps,
  }
}

function acceptanceCard(group, breakdown) {
  const by = counts(breakdown), mine = extraTickets(group).filter((t) => t.holder === 'self')
  const own = mine.reduce((n, t) => n + t.count, 0)
  const single = mine.length === 1 ? mine[0] : null
  return {
    note: 'Tested, not yet approved',
    aside: by.both > 0 ? `${formatNumber(by.both)} wait for both` : null,
    total: breakdown.total,
    unit: breakdown.total === 1 ? 'village' : 'villages',
    parts: [
      ...AUTHORITIES.map((a) => ({ ...a, count: a.of.reduce((n, k) => n + (by[k] || 0), 0) })),
      ...(own ? [{
        key: 'own', label: 'Your action', tone: 'own', count: own, late: lateIn(mine), ticket: single, tickets: single ? null : mine,
        note: single ? taskLabel(single) : 'Letters to check',
      }] : []),
    ],
    extra: extraTickets(group).filter((t) => t.holder !== 'self'),
  }
}

/** Monthly plan has no progress of its own: its rows are the parts. */
function planCard(group) {
  const tickets = group.tickets.filter((t) => t.count > 0)
  const total = tickets.reduce((n, t) => n + t.count, 0)
  return {
    note: 'Waiting for you',
    total,
    unit: 'to do',
    parts: tickets.map((t, i) => ({
      key: t.queue_key, label: taskLabel(t), late: t.late,
      tone: i === 0 ? 'own' : 'other', count: t.count, ticket: t,
    })),
  }
}

/** The summary card for a group, or null when the group keeps its plain rows. */
export function summaryCard(group, progress, contractor) {
  if (!progress) return null
  if (group.key === 'drive_test') return driveTestCard(group, progress.drive_test, contractor)
  if (group.key === 'acceptance') return acceptanceCard(group, progress.acceptance)
  return planCard(group)
}

/** Whether there is anything unfinished to draw. */
export const hasUnfinished = (progress) => Boolean(progress && (progress.drive_test.total || progress.acceptance.total))
