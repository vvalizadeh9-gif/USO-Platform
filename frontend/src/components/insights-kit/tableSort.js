/** Rows in the order of one column: equal ones by `tie` (their name when
 * there is none); a row that stands for nobody is always last. */
export function sortRows(rows, { key, dir }, tie = () => 0) {
  const byName = (a, b) => a.label.localeCompare(b.label)
  const order = key === 'name'
    ? (a, b) => dir * byName(a, b)
    : (a, b) => dir * (a[key] - b[key]) || tie(a, b) || byName(a, b)
  return [...rows].sort((a, b) => Boolean(a.nobody) - Boolean(b.nobody) || order(a, b))
}

/** Press a title: largest first (names from A), and again to turn it round. */
export const nextSort = (sort, key) => (sort.key === key
  ? { key, dir: -sort.dir }
  : { key, dir: key === 'name' ? 1 : -1 })

/** The largest number of each column: the length of its longest bar. */
export const longest = (rows, columns) => Object.fromEntries(columns.map(({ key }) => [key, Math.max(1, ...rows.map((row) => row[key]))]))
