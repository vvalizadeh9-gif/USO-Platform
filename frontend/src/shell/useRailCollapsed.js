import { useCallback, useState } from 'react'
import { useMediaQuery } from './useMediaQuery'

const KEY = 'uep-rail'
export const RAIL_NARROW = '(max-width: 1379px)'

function readPref() {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'collapsed' || v === 'expanded' ? v : null
  } catch {
    return null
  }
}

/** The rail is a 56px icon rail below 1380px, on Home (`startCollapsed`,
 * UEP-49 §3), or when the user collapses it; the user's own pick, once made,
 * wins and is remembered. */
export function useRailCollapsed(startCollapsed = false) {
  const narrow = useMediaQuery(RAIL_NARROW)
  const [pref, setPref] = useState(readPref)
  const collapsed = pref ? pref === 'collapsed' : narrow || startCollapsed
  const toggle = useCallback(() => {
    const next = collapsed ? 'expanded' : 'collapsed'
    setPref(next)
    try {
      localStorage.setItem(KEY, next)
    } catch {
      // Storage blocked: the pick lasts for this visit.
    }
  }, [collapsed])
  return [collapsed, toggle]
}
