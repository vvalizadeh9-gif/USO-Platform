import { useState } from 'react'
import { useLeaveGuard } from '../../components/work-kit/useLeaveGuard'
import { useSay } from '../../components/work-kit/useSay'
import { useDebounced } from './useDebounced'
import { useUrlState } from './useUrlState'

/** What ICT results, CRA results and My basket share: the address, the search,
 * unsaved work, and the short messages. */
export function useListPage() {
  const url = useUrlState()
  const [query, setQuery] = useState(url.get('q'))
  const [dirty, setDirty] = useState(false)
  const guard = useLeaveGuard(() => dirty, { title: 'Leave this village?' })
  const { say, message } = useSay()
  const onQuery = (q) => { setQuery(q); url.set({ q }) }
  return {
    url, query, onQuery, q: useDebounced(query), dirty, onDirty: setDirty, leave: guard.leave, say,
    layers: <>{message}{guard.dialog}</>,
  }
}
