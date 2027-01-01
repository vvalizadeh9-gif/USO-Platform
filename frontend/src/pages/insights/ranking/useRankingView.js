import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { cleared, readView, writeView } from './model'

/** What Ranking shows, kept in the URL so a view can be shared. */
export function useRankingView() {
  const [params, setParams] = useSearchParams()
  const view = useMemo(() => readView(params), [params])
  return {
    view,
    change: (next) => setParams(writeView({ ...view, ...next })),
    clear: () => setParams(writeView({ ...cleared(view), work: view.work })),
  }
}
