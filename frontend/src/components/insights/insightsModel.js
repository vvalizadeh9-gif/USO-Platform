// Display rules shared by the Insights pages (UEP-48). Nothing here counts a
// measure: the server sends every number.

/** A rate against national, in whole points; null when either is missing. */
export function gapPts(value, national) {
  return value == null || national == null ? null : Math.round(value - national)
}

export function fmtNum(value) {
  return value == null ? '—' : Math.round(value).toLocaleString('en-US')
}

/** The breadcrumb note: "approval rate on the map · as of today", with
 * "your provinces" for anyone who does not see the whole country. */
export function pageNote(user, what) {
  const own = !['PM', 'Viewer'].includes(user?.role?.name)
  return [what, own && 'your provinces', 'as of today'].filter(Boolean).join(' · ')
}
