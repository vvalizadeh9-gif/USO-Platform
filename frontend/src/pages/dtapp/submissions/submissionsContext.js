import { createContext, useContext, useEffect } from 'react'

/** What every view of Submissions shares: the figures, the decisions, the
 * word switch, and the panels it may open. */
export const SubmissionsContext = createContext(null)
export const useSubmissions = () => useContext(SubmissionsContext)

/** After a decision the open view reads its own lists again. */
export function useViewReload(reload) {
  const { viewReload } = useSubmissions()
  useEffect(() => {
    viewReload.current = reload
    return () => { viewReload.current = null }
  }, [viewReload, reload])
}
