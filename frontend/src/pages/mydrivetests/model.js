/** My drive tests (UEP-34): due dates and the order of the To do list. */

/** Days within which a drive test not yet late is flagged as due soon. */
const SOON_DAYS = 2

/** Whole days left on the drive-test SLA, negative when late; null without one. */
export function daysLeft(row) {
  if (row.sla_days == null || row.days_since_assigned == null) return null
  return row.sla_days - row.days_since_assigned
}

export function dueOf(row) {
  const left = daysLeft(row)
  if (left === null) return null
  if (left < 0) return { tone: 'late', text: `Late ${-left} d` }
  const text = left === 0 ? 'Due today' : `Due in ${left} d`
  return { tone: left <= SOON_DAYS ? 'soon' : 'later', text }
}

/** Late sites first, the latest first of all: the fewest days left leads. */
export function byDue(rows) {
  const left = (r) => daysLeft(r) ?? Number.MAX_SAFE_INTEGER
  return [...rows].sort((a, b) => left(a) - left(b))
}
