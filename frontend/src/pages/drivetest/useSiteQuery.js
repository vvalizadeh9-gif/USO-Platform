import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { FIGURE_FILTERS, FILTER_PARAMS, filtersFor } from './siteListModel'

const SEARCH_WAIT_MS = 250

/** What is typed in the search. It goes to the address once the person stops
 * typing, in place of what was there: Back never steps through letters. */
function useSiteSearch(params, change) {
  const [typed, setTyped] = useState(null)
  useEffect(() => {
    if (typed === null) return undefined
    const timer = setTimeout(() => {
      change((next) => (typed.trim() ? next.set('q', typed) : next.delete('q')), { replace: true })
      setTyped(null)
    }, SEARCH_WAIT_MS)
    return () => clearTimeout(timer)
  }, [typed, change])
  return { find: typed ?? params.get('q') ?? '', onFind: setTyped }
}

/** The list's filters, sort and page, kept in the address and nowhere else: a
 * narrowed list is a link, and Back steps through the narrowing. */
export function useSiteQuery() {
  const [params, setParams] = useSearchParams()
  const bucket = params.get('bucket') || 'onair'
  const query = useMemo(() => {
    const given = FILTER_PARAMS.map((name) => [name, params.get(name)]).filter(([, value]) => value)
    return { ...Object.fromEntries(given), bucket }
  }, [params, bucket])

  /** Any change goes back to the first page. */
  const change = useCallback((edit, options) => {
    const next = new URLSearchParams(params)
    next.delete('offset')
    edit(next)
    setParams(next, options)
  }, [params, setParams])

  const search = useSiteSearch(params, change)

  return {
    ...search,
    bucket,
    query,
    offset: Number(params.get('offset')) || 0,
    setFilter: (name, value) => change((next) => (value ? next.set(name, value) : next.delete(name))),
    setBucket: (value) => change((next) => {
      next.set('bucket', value)
      FIGURE_FILTERS.filter((name) => !filtersFor(value).includes(name)).forEach((name) => next.delete(name))
    }),
    setOffset: (value) => change((next) => { if (value > 0) next.set('offset', value) }),
    clear: () => setParams({ bucket }),
  }
}
