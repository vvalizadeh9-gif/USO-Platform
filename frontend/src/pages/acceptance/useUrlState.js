import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'

/**
 * What the page shows, kept in its address, so a link opens the same village.
 * `set` changes some of it in place; `open` starts another view, which the
 * browser's Back leaves again.
 */
export function useUrlState() {
  const [params, setParams] = useSearchParams()
  const set = useCallback((patch) => {
    setParams((before) => {
      const next = new URLSearchParams(before)
      for (const [key, value] of Object.entries(patch)) {
        if (value == null || value === '') next.delete(key)
        else next.set(key, String(value))
      }
      return next
    }, { replace: true })
  }, [setParams])
  const open = useCallback((view) => setParams(view), [setParams])
  return { get: (key) => params.get(key) ?? '', set, open }
}
