// Admin › User activity (UEP-48): the display rules. The server counts.

export const RANGES = [
  { id: 'today', label: 'Today' },
  { id: '7', label: '7 days' },
  { id: '30', label: '30 days' },
  { id: 'custom', label: 'Custom' },
]
export const MAX_DAYS = 92

const DAY = 86400000
const parse = (iso) => (iso ? new Date(`${iso}T00:00:00Z`) : null)

/** A custom range's problem in words, or null when it may be asked for:
 * both days, from on or before to, to no later than today, ≤ 92 days. */
export function customRangeError(from, to, today) {
  if (!from || !to) return 'Pick both days.'
  const a = parse(from)
  const b = parse(to)
  if (b < a) return 'The first day must be on or before the last.'
  if (today && b > parse(today)) return 'The last day cannot be after today.'
  if ((b - a) / DAY + 1 > MAX_DAYS) return `At most ${MAX_DAYS} days.`
  return null
}

/** The query the summary is asked with (and kept in the URL). */
export function rangeQuery({ range, from, to, role, user }) {
  const q = { range: RANGES.some((r) => r.id === range) ? range : '7' }
  if (q.range === 'custom') Object.assign(q, { from, to })
  if (role) q.role = role
  if (user) q.user_id = user
  return q
}

/** A heatmap cell's tint: its share of the busiest cell, in steps of 20%,
 * so a quiet day still shows (anything above zero is at least step 1). */
export function cellLevel(value, max) {
  if (!value || !max) return 0
  return Math.max(1, Math.ceil((value * 5) / max))
}

/** "3 days ago", "today", "never". */
export function sinceText(days) {
  if (days == null) return 'never signed in'
  if (days === 0) return 'signed in today'
  return `last signed in ${days} ${days === 1 ? 'day' : 'days'} ago`
}

/** Which cell the feed shows: the one clicked, if it is still in the grid. */
export function selectedCell(data, cell) {
  if (!data || !cell) return null
  const row = data.rows.find((r) => r.user_id === cell.user)
  const at = data.days.findIndex((d) => d.date === cell.day)
  if (!row || at < 0) return null
  return { row, day: data.days[at], count: row.cells[at] }
}
