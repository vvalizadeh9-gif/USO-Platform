import { useSyncExternalStore } from 'react'

/** Whether a media query matches now, kept current. False where there is no
 * matchMedia (a unit test), which means "desktop, wide". */
export function useMediaQuery(query) {
  return useSyncExternalStore(
    (fn) => {
      const media = window.matchMedia?.(query)
      media?.addEventListener?.('change', fn)
      return () => media?.removeEventListener?.('change', fn)
    },
    () => Boolean(window.matchMedia?.(query).matches),
    () => false,
  )
}
