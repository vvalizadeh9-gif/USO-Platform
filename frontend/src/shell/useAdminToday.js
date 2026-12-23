import { useCallback, useEffect, useMemo, useState } from 'react'
import api from '../api/client'
import { meets } from '../lib/access'
import { DATA_CHANGED_EVENT } from '../lib/dataChanged'
import { TODAY_NEED } from './adminToday'

/** What waits on Admin > Today, read once for the side bar and the page, and
 * again after every write. Nothing is asked for someone who cannot decide. */
export function useAdminToday(user) {
  const enabled = Boolean(user) && meets(user, TODAY_NEED)
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const reload = useCallback(async () => {
    if (!enabled) { setData(null); return }
    try {
      const { data: body } = await api.get('/admin/today')
      setData(body)
      setError(null)
    } catch (err) {
      setError(err.response?.status === 403 ? 'denied' : 'failed')
    }
  }, [enabled])
  useEffect(() => {
    reload()
    if (!enabled) return undefined
    window.addEventListener(DATA_CHANGED_EVENT, reload)
    return () => window.removeEventListener(DATA_CHANGED_EVENT, reload)
  }, [enabled, reload])
  return useMemo(() => ({ data, error, reload }), [data, error, reload])
}
