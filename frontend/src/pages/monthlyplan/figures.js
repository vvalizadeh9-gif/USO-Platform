// The bits of arithmetic the contractor's screen does for itself.
//
// All are ways of drawing numbers the server already sent, which is why they
// are here and not in the payload: a percentage computed on both sides of the
// wire is two answers to one question, free to disagree the moment one of them
// is rounded differently.

import { formatNumber } from '../../lib/numbers'

/** The top of the chart's scale: the next multiple of 10, so half of it is whole. */
export function chartMax(highest) {
  return Math.max(10, Math.ceil(highest / 10) * 10)
}

/** Delivered as a share of PIP, or null when there is no PIP to be a share of.
 *
 * Null rather than zero, and the screen shows a dash for it: a contractor with
 * no approved plan has not achieved 0% of anything.
 */
export function sharePercent(delivered, pip) {
  if (!pip) return null
  return Math.round((delivered / pip) * 100)
}

/** A dash, not a zero: nothing approved is not the same as approved nothing. */
export function figure(value) {
  return formatNumber(value)
}

/** How far off the calendar's pace a running month is, or null when there is
 * no PIP to pace or the month is over. Display only: pace decides nothing. */
export function paceText({ pip, delivered, pace_pct: pace }) {
  if (pip == null || pace >= 100) return null
  const gap = delivered - Math.round((pip * pace) / 100)
  if (gap === 0) return 'on pace'
  return `${Math.abs(gap)} ${gap > 0 ? 'ahead of' : 'behind'} pace`
}
