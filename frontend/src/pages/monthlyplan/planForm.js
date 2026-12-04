// The contractor's plan form: its limits, its states and how a number is read.

// What the server accepts (services/monthly_plan.MAX_COMMITTED_COUNT). Checked
// here so a typo is refused where it was typed, not after a round trip; the
// server refuses it either way, which is what makes it a rule.
export const MAX_COMMITTED = 10000

// The states the contractor still owns. Anything else -- Submitted, which the
// PM is holding, or Approved, which is a target -- is read-only, and the
// server refuses an edit to either.
const EDITABLE = ['Draft', 'Returned', 'Reopened']

// The states in which the PM's comment is the first thing to read, rather than
// something that happened earlier.
const ANSWERING = ['Returned', 'Reopened']

export const isEditable = (status) => status == null || EDITABLE.includes(status)
export const isAnswering = (status) => ANSWERING.includes(status)

/** The typed number, or null for "nothing typed", or undefined if it is not one. */
export function parseCount(text) {
  const raw = (text ?? '').trim()
  if (raw === '') return null
  if (!/^\d+$/.test(raw)) return undefined
  const value = Number(raw)
  return value > MAX_COMMITTED ? undefined : value
}

/** "DT and ICT", "DT, ICT and CRA". */
export const andList = (names) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`

/** "6 days left", "due today", "4 days late". */
export function daysText(days) {
  if (days === 0) return 'due today'
  const n = Math.abs(days)
  return `${n} day${n === 1 ? '' : 's'} ${days < 0 ? 'late' : 'left'}`
}
