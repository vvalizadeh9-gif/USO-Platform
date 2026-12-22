import { useCallback, useMemo, useState } from 'react'

/**
 * The ticked rows of a list. They stay ticked under a filter, and a row that
 * left the list is no longer one of them.
 *
 * @template Row
 * @param {Row[]} rows  Every row that may be ticked.
 * @param {(row: Row) => string | number} keyOf
 * @param {number} [most]
 */
export function useTicks(rows, keyOf, most = Infinity) {
  const [keys, setKeys] = useState(() => new Set())
  const ticked = useMemo(() => rows.filter((row) => keys.has(keyOf(row))), [rows, keys, keyOf])
  const ticks = useMemo(() => new Set(ticked.map(keyOf)), [ticked, keyOf])
  const clear = useCallback(() => setKeys(new Set()), [])
  const toggle = useCallback((row) => setKeys((old) => {
    const next = new Set(old)
    const key = keyOf(row)
    if (next.has(key)) next.delete(key)
    else if (next.size < most) next.add(key)
    return next
  }), [keyOf, most])
  /** Every row shown, or none of them when all are ticked. */
  const toggleAll = useCallback((shown) => setKeys((old) => {
    const next = new Set(old)
    const all = shown.length > 0 && shown.every((row) => next.has(keyOf(row)))
    for (const row of shown) {
      if (all) next.delete(keyOf(row))
      else if (next.size < most) next.add(keyOf(row))
    }
    return next
  }), [keyOf, most])
  return { ticks, ticked, clear, toggle, toggleAll }
}
