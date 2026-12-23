// The Acceptance app's small words (UEP-82): counts, days and what a save says.
import { formatDayMonth } from '../../lib/dates'
import { formatDtDate, tehranDayOf } from '../../lib/dtDate'
import { fmtCount } from '../../components/insights-kit/format'

/** "1 village", "2,140 villages". */
export const countOf = (n, one, many = `${one}s`) => `${fmtCount(n)} ${n === 1 ? one : many}`
export const villages = (n) => countOf(n, 'village')

/** "4 Dec" for a moment or a day, '' for none. */
export const shortDay = (iso) => (iso ? formatDayMonth(dayOf(iso)) : '')
/** "4 Dec 2026". */
export const longDay = (iso) => (iso ? formatDtDate(isoDay(iso)) : '')

const isoDay = (iso) => (iso.length > 10 ? tehranDayOf(iso) : iso)
const dayOf = (iso) => new Date(`${isoDay(iso)}T00:00:00`)

/** The server's own lines put a dot between their parts; the pages use a comma. */
export const plain = (text) => String(text ?? '').replaceAll(' · ', ', ')

/** The village's name, or its code when it has none. */
export const nameOf = (row) => row.village_name || row.village_code
