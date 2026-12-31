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
export function useTicks(rows, keyOf, most = Infinity, first = undefined) {
  // Until something is ticked by hand, `first` says which rows start ticked.
  const [own, setOwn] = useState(null)
  const keys = useMemo(() => own ?? new Set(first ? rows.filter(first).map(keyOf) : []), [own, first, rows, keyOf])
  const setKeys = useCallback((next) => setOwn((old) => {
    const now = old ?? new Set(first ? rows.filter(first).map(keyOf) : [])
    return typeof next === 'function' ? next(now) : next
  }), [first, rows, keyOf])
  const ticked = useMemo(() => rows.filter((row) => keys.has(keyOf(row))), [rows, keys, keyOf])
  const ticks = useMemo(() => new Set(ticked.map(keyOf)), [ticked, keyOf])
  const clear = useCallback(() => setKeys(new Set()), [setKeys])
  const toggle = useCallback((row) => setKeys((old) => {
    const next = new Set(old)
    const key = keyOf(row)
    if (next.has(key)) next.delete(key)
    else if (next.size < most) next.add(key)
    return next
  }), [keyOf, most, setKeys])
  /** Every row shown, or none of them when all are ticked. */
  const toggleAll = useCallback((shown) => setKeys((old) => {
    const next = new Set(old)
    const all = shown.length > 0 && shown.every((row) => next.has(keyOf(row)))
    for (const row of shown) {
      if (all) next.delete(keyOf(row))
      else if (next.size < most) next.add(keyOf(row))
    }
    return next
  }), [keyOf, most, setKeys])
  return { ticks, ticked, clear, toggle, toggleAll }
}
