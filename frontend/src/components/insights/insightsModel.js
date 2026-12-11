// Display rules shared by the Insights pages (UEP-48). Nothing here counts a
// measure: the server sends every number.

/** The age bands with each one's share of their total, in whole percent. */
export function bandShares(bands = []) {
  const total = bands.reduce((sum, b) => sum + (b.count || 0), 0)
  return bands.map((b) => ({ ...b, count: b.count || 0, pct: total ? Math.round(((b.count || 0) * 100) / total) : 0 }))
}

/** A rate against national, in whole points; null when either is missing. */
export function gapPts(value, national) {
  return value == null || national == null ? null : Math.round(value - national)
}

/** "12 d", or "—" for a village with no start date. */
export function fmtDays(days) {
  return days == null ? '—' : `${days.toLocaleString('en-US')} d`
}

/** An oldest wait over 180 days is shown in red. */
export const LATE_DAYS = 180
export const isLate = (days) => days != null && days > LATE_DAYS

export function fmtNum(value) {
  return value == null ? '—' : Math.round(value).toLocaleString('en-US')
}

/** The breadcrumb note: "approval rate on the map · as of today", with
 * "your provinces" for anyone who does not see the whole country. */
export function pageNote(user, what) {
  const own = !['PM', 'Viewer'].includes(user?.role?.name)
  return [what, own && 'your provinces', 'as of today'].filter(Boolean).join(' · ')
}
