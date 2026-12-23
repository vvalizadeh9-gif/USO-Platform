import { useCallback, useEffect, useState } from 'react'
import { peek, read } from './readCache'

/**
 * Several GETs shown as one: `[{ url, params }]`. Seen before, they draw at
 * once from the last answers while new ones come; an answer for reads the page
 * has already left is dropped. A reload keeps what is on screen.
 *
 * @returns {{ data: object[] | null, error: 'denied' | 'failed' | null, reload: () => Promise<void> }}
 */
export function useReads(requests) {
  const key = JSON.stringify(requests)
  const [result, setResult] = useState({ key: null, data: null, error: null })

  const load = useCallback(async (isLive = () => true) => {
    try {
      const data = await Promise.all(JSON.parse(key).map((r) => read(r.url, r.params)))
      if (isLive()) setResult({ key, data, error: null })
    } catch (err) {
      // A failed refresh keeps the figures; only a first read has nothing to show.
      if (isLive()) setResult((old) => (old.key === key && old.data ? old : { key, data: null, error: err.response?.status === 403 ? 'denied' : 'failed' }))
    }
  }, [key])

  useEffect(() => {
    let live = true
    load(() => live)
    return () => { live = false }
  }, [load])

  const reload = useCallback(() => load(), [load])
  if (result.key === key) return { ...result, reload }
  const seen = requests.map((r) => peek(r.url, r.params))
  return { data: seen.every((d) => d !== undefined) ? seen : null, error: null, reload }
}
