/** Rows in the order of one column; without a column, in the order they came.
 * @template Row @param {Row[]} rows @param {{ key: string, dir: 1 | -1 }} sort
 * @param {Record<string, (row: Row) => string | number>} values */
export function sortedBy(rows, sort, values) {
  const valueOf = values[sort.key]
  if (!valueOf) return rows
  const order = (a, b) => (typeof a === 'string' ? a.localeCompare(b) : a - b)
  return [...rows].sort((a, b) => sort.dir * order(valueOf(a), valueOf(b)))
}

/** The sort after a header is pressed: numbers and dates start from the
 * largest (`desc`), names from the first; pressed again, it turns round. */
export const pressSort = (sort, key, desc = []) => (sort.key === key
  ? { key, dir: -sort.dir }
  : { key, dir: desc.includes(key) ? -1 : 1 })
