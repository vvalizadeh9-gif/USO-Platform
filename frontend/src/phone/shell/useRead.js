import { useEffect } from 'react'
import { useFetch } from '../../pages/drivetest/dashboard/hooks'
import { useKept } from './memory'
import { useRefresh } from './refresh'

/**
 * One GET of a phone page. Its figures stay on the screen while the next ones
 * load, when a refresh fails, and when the person comes back to the page.
 * @returns {{ data: any, error: Error | null, fresh: boolean, reload: () => void }}
 *   fresh: the figures answer the filters as they are now.
 */
export function useRead(path, params = {}, enabled = true) {
  const { data, error, fresh, reload } = useFetch(path, params, enabled)
  const key = JSON.stringify(params)
  const [kept, setKept] = useKept(path, null)
  useEffect(() => { if (fresh) setKept({ key, data }) }, [fresh, key, data, setKept])
  useRefresh(reload)
  if (data != null) return { data, error, fresh, reload }
  return { data: enabled ? kept?.data ?? null : null, error, fresh: kept?.key === key, reload }
}
