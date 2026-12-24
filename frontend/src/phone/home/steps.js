// Home on a phone groups the work by its step (UEP-93); GET /me/home groups it
// by app. The one place that says which queue is in which step.
import { STATUSES, WAITING, mojriRow, rowCount, rowStatus, statusLabel, unitFor } from '../../pages/home/homeLogic'
import { formatNumber } from '../../lib/numbers'

/** @typedef {'before' | 'drive_test' | 'acceptance' | 'plans'} StepKey */

/** The steps in the order of the work, each with its drawing. */
export const STEPS = Object.freeze([
  { key: 'before', name: 'Before drive test', status: 'ongoing', tone: 'drive-test' },
  { key: 'drive_test', name: 'Drive test', app: 'drive-test', tone: 'drive-test' },
  { key: 'acceptance', name: 'Acceptance', app: 'acceptance', tone: 'acceptance' },
  { key: 'plans', name: 'Plans', app: 'monthly-plan', tone: 'monthly-plan' },
])

/** A queue nobody listed here stays in its own group, so nothing is lost.
 * @returns {StepKey} */
export function stepOf(queueKey, groupKey) {
  return groupKey === 'drive_test' && (queueKey.startsWith('hc_') || queueKey === 'dt_assign') ? 'before' : groupKey
}

/** Every queue with something in it, in its step; a step with none is left out.
 * @param {{ groups: { key: string, tickets: object[] }[] } | null} data GET /me/home */
export function stepsOf(data) {
  const live = (data?.groups ?? []).flatMap((group) => group.tickets
    .filter((ticket) => ticket.count > 0)
    .map((ticket) => ({ ticket, step: stepOf(ticket.queue_key, group.key) })))
  return STEPS
    .map((step) => ({ ...step, tickets: live.filter((entry) => entry.step === step.key).map((entry) => entry.ticket) }))
    .filter((step) => step.tickets.length > 0)
}

/** What a queue's number says: { n, text, note, isLate, isOthers, spoken }. */
export function cellOf(ticket, filter = null) {
  if (ticket.holder === 'reminder') {
    const { days, stale, text } = mojriRow(ticket)
    return { n: days, text: ticket.short_label, note: stale ? 'days, late' : 'days', isLate: stale, isOthers: false, spoken: `${ticket.short_label}, ${text}` }
  }
  const n = rowCount(ticket, filter), isOthers = ticket.holder === 'others'
  const { text, late } = rowStatus(ticket, filter)
  const what = filter && filter !== WAITING ? statusLabel(filter).toLowerCase() : text.toLowerCase()
  return {
    n, text: ticket.short_label, note: !filter && late ? text : '', isLate: late && !isOthers, isOthers,
    spoken: `${ticket.short_label}, ${formatNumber(n)} ${unitFor(n, ticket.unit)}, ${what}${isOthers ? ', with others' : ''}, open the list`,
  }
}

/** The filters of an address: only what the lists know. */
export const statusIn = (params) => STATUSES.find(({ key }) => key === params.get('status'))?.key ?? null
