/**
 * The drive-test date (UEP-34): typed or picked, Gregorian, ISO inside.
 * "Today" is Tehran's, as the server reads it, wherever the browser is.
 */
import { daysBetween, fromIso } from './dates'

const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const TEHRAN_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit',
})

export function tehranTodayIso(now = new Date()) {
  return TEHRAN_DAY.format(now)
}

/** The Tehran day of a server timestamp; one with no zone is UTC. */
export function tehranDayOf(moment) {
  if (!moment) return null
  const zoned = /(Z|[+-]\d{2}:?\d{2})$/.test(moment) ? moment : `${moment}Z`
  const d = new Date(zoned)
  return Number.isNaN(d.getTime()) ? null : tehranTodayIso(d)
}

/** "5 Oct 2026", or '' for no date. */
export function formatDtDate(iso) {
  const d = fromIso(iso)
  return d ? `${d.getDate()} ${SHORT[d.getMonth()]} ${d.getFullYear()}` : ''
}

const isoOf = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`

/** The three typed forms: 28 Nov 2026, 2026-11-28, 28/11/2026. */
function parts(text) {
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text)
  if (m) return [+m[1], +m[2], +m[3]]
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text)
  if (m) return [+m[3], +m[2], +m[1]]
  m = /^(\d{1,2})\s+([A-Za-z]{3,})\.?\s+(\d{4})$/.exec(text)
  if (!m) return null
  const word = m[2].toLowerCase()
  const month = SHORT.findIndex((s) => word.startsWith(s.toLowerCase()))
  return month < 0 ? null : [+m[3], month + 1, +m[1]]
}

/** ISO date for what was typed, or null when it is not a real date. */
export function parseDtDate(text) {
  const found = parts(String(text ?? '').trim())
  if (!found) return null
  const iso = isoOf(...found)
  return fromIso(iso) ? iso : null
}

/** What is wrong with the typed date, or '' when it can be sent. */
export function dtDateError(text, { today, onAir }) {
  if (!String(text ?? '').trim()) return 'Enter the drive test date'
  const iso = parseDtDate(text)
  if (!iso) return 'Enter a date like 28 Nov 2026'
  if (iso > today) return "The date can't be in the future"
  if (onAir && iso < onAir) return `The date can't be before on air (${formatDtDate(onAir)})`
  return ''
}

/** "Today", "Yesterday" or "N days ago", for a date that is not in the future. */
export function relativeDay(iso, today) {
  const days = daysBetween(today, iso)
  if (days === null || days < 0) return ''
  if (days === 0) return 'Today'
  return days === 1 ? 'Yesterday' : `${days} days ago`
}
