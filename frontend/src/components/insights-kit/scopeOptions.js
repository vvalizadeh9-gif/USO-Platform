// What the filters of Drive test and Acceptance offer, on the computer and on
// the phone.
const FIRST_YEAR = 1397
export const UNIT_NAMES = { villages: 'Villages', sites: 'Sites' }
export const ALL = ''

/** Newest first, then all of them. */
export function yearOptions(current) {
  const count = current ? current - FIRST_YEAR + 1 : 0
  const years = Array.from({ length: count }, (_, i) => String(current - i))
  return [...years.map((year) => ({ value: year, label: year })), { value: 'all', label: 'All years' }]
}
export const named = (all, list = []) => [{ value: ALL, label: all }, ...list.map(({ id, name }) => ({ value: String(id), label: name }))]
export const idOf = (value) => (value === ALL ? null : Number(value))
export const valueOf = (id) => (id == null ? ALL : String(id))
