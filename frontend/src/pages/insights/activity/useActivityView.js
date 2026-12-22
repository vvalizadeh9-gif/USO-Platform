import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { pick, readView, writeView } from './model'

/** What Activity shows, kept in the URL so a view can be shared. A new period
 * or grouping is a step back can undo; the list's filter is not. */
export function useActivityView(own) {
  const [params, setParams] = useSearchParams()
  const view = useMemo(() => readView(params, own), [params, own])
  const change = useCallback((next, options) => setParams(writeView({ ...view, ...next }, own), options), [own, setParams, view])
  const filter = useCallback((next) => change(next, { replace: true }), [change])

  return {
    view,
    setPeriod: (period) => change({ period }),
    setDay: (from) => change({ from }),
    setLens: (lens) => change({ lens, type: null, member: null }),
    pick: (type, member) => filter(pick(view, type, member)),
    clear: useCallback(() => filter({ type: null, member: null }), [filter]),
  }
}
