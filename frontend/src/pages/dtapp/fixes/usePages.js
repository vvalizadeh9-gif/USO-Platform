import { useEffect, useMemo, useState } from 'react'

/** Rows on one page: a list that never scrolls. */
export const PAGE_SIZE = 10

/** One page of a list. It turns to the page of `openKey` when that changes, and
 * back when the list gets shorter.
 * @template Row @param {Row[]} rows @param {{ openKey?: unknown, keyOf?: (row: Row) => unknown }} [open] */
export function usePages(rows, { openKey = null, keyOf } = {}) {
  const [asked, setPage] = useState(0)
  const last = Math.max(0, Math.ceil(rows.length / PAGE_SIZE) - 1)
  const page = Math.min(asked, last)
  useEffect(() => {
    if (openKey == null || !keyOf) return
    const at = rows.findIndex((row) => keyOf(row) === openKey)
    if (at >= 0) setPage(Math.floor(at / PAGE_SIZE))
    // Only when another row is asked for, not when the list is read again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openKey])
  const shown = useMemo(() => rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE), [rows, page])
  return { shown, page, setPage, count: rows.length }
}
