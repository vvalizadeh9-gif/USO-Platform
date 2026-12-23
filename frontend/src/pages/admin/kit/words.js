/** Dates and counts, in the words of the Admin pages. */
export const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`

const midnight = (at) => new Date(at).setHours(0, 0, 0, 0)
/** Whole days since `at`, by the calendar: yesterday evening is 1. */
export const daysAgo = (at, now = Date.now()) => Math.round((midnight(now) - midnight(at)) / 86400000)

/** "Today", "Yesterday", "12 Oct", and the year once it is another one. */
export function dayText(at, now = Date.now()) {
  const days = daysAgo(at, now)
  if (days === 0) return 'Today'
  if (days === 1) return 'Yesterday'
  const year = new Date(at).getFullYear() === new Date(now).getFullYear() ? undefined : 'numeric'
  return new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year })
}

export const timeText = (at) => new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

/** "Today at 09:12", as a part of a sentence: "today at 09:12". */
export const momentText = (at) => `${dayText(at).replace(/^(Today|Yesterday)$/, (w) => w.toLowerCase())} at ${timeText(at)}`

/** When a person last signed in. */
export function seenText(at) {
  if (!at) return 'Never here'
  const days = daysAgo(at)
  if (days <= 0) return 'Today'
  return days === 1 ? 'Yesterday' : `${days} days ago`
}
