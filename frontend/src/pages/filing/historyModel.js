// ICT / CRA filing's History tab (UEP-41): plain functions the tab and its
// tests share. Every row, status and chain is the server's
// (GET /acceptance/filings); this words, sorts and pages them.

export const VIEW_HISTORY = 'history'

/** The segmented status filter, in the board's order. */
export const STATUS_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'waiting', label: 'Waiting for check' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'returned', label: 'Returned' },
]

/** A round's progress, never its result: yellow waiting, grey confirmed, red returned. */
export const STATUS_PILL = {
  waiting: { label: 'Waiting for check', tone: 'waiting' },
  confirmed: { label: 'Confirmed', tone: 'neutral' },
  returned: { label: 'Returned', tone: 'returned' },
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const pad = (n) => String(n).padStart(2, '0')

/** "2026-12" for a Date. */
export const monthKeyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`

/** "Dec 2026" for "2026-12". */
export function monthName(key) {
  const [y, m] = String(key || '').split('-').map(Number)
  return y && m ? `${MONTHS[m - 1]} ${y}` : ''
}

/** The month picker's options: this month and the `count - 1` before it, newest first. */
export function monthOptions(today, count = 12) {
  const out = []
  for (let i = 0; i < count; i += 1) {
    const d = new Date(today.getFullYear(), today.getMonth() - i, 1)
    out.push({ key: monthKeyOf(d), label: monthName(monthKeyOf(d)) })
  }
  return out
}

/** "4 Dec" for an ISO moment or day. */
export function dayMonth(iso) {
  if (!iso) return ''
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso)
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`
}

/** "4 Dec 2026" for an ISO day. */
export function longDay(iso) {
  if (!iso) return ''
  const d = new Date(`${iso.slice(0, 10)}T00:00:00`)
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

/** Sortable columns: each reads one value from a row. */
const SORT_VALUE = {
  village: (r) => r.village_name || r.village_code || '',
  site: (r) => r.site_code || '',
  letter: (r) => r.letter_no || '',
  filed: (r) => r.filed_at || '',
  status: (r) => r.status || '',
}

/** Rows sorted on one column; the server's newest-first order breaks ties. */
export function sortRows(rows, key, dir) {
  const value = SORT_VALUE[key]
  if (!value) return rows
  const sign = dir === 'asc' ? 1 : -1
  return rows
    .map((row, i) => ({ row, i }))
    .sort((a, b) => {
      const x = value(a.row)
      const y = value(b.row)
      if (x === y) return a.i - b.i
      return x < y ? -sign : sign
    })
    .map(({ row }) => row)
}

/** A header's aria-sort. */
export const ariaSort = (sort, key) => (sort.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none')

/** The next sort after a header click: first click descending, second ascending. */
export const nextSort = (sort, key) => (sort.key === key && sort.dir === 'desc' ? { key, dir: 'asc' } : { key, dir: 'desc' })

/** A page appended to what is loaded, without repeating a row. */
export function appendPage(rows, page) {
  const seen = new Set(rows.map((r) => r.submission_id))
  return [...rows, ...page.filter((r) => !seen.has(r.submission_id))]
}
