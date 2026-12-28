// The approval journey of a village: every step with the person who did it.
// The server sends the steps of both authorities, oldest first; this names and
// joins them. Plain functions.
const TONES = {
  dt_sent: ['ink', 'car'], dt_approved: ['good', 'tick'], submitted: ['ink', 'send'], filed: ['wait', 'letter'], returned: ['bad', 'undo'],
  rejected: ['bad', 'close'], approved: ['good', 'tick'], partial: ['wait', 'tick'], owner: ['ink', 'assign'], recovered: ['wait', 'tools'], recovery_approved: ['good', 'tick'],
  recovery_returned: ['bad', 'undo'], corrected: ['ink', 'edit'], comment: ['ink', 'comment'], cpm: ['ink', 'database'],
}
export const markOf = (kind) => { const [tone, icon] = TONES[kind] ?? TONES.comment; return { tone, icon } }

const DAY = 86400000
/** The steps of one authority, or of both; each with the whole days since the one before. */
export function stepsFor(steps, authority) {
  const kept = steps.filter((step) => !authority || !step.authority || step.authority === authority)
  return kept.map((step, i) => ({ ...step, after: i ? Math.floor((new Date(step.at) - new Date(kept[i - 1].at)) / DAY) : 0 }))
}

const WHEN = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Tehran' })
/** "12 Dec 2026, 14:05" in Tehran; without the time when only the day is known. */
export const whenOf = (at, dayOnly = false) => {
  const text = WHEN.format(new Date(at))
  return dayOnly ? text.split(', ')[0] : text
}
