import { useCallback, useEffect, useRef, useState } from 'react'
import { reducedMotion } from '../lib/motionPreference'

/** As long as --uep-mo-sheet-out. */
const LEAVE_MS = 180

/** Closing a side panel after it has slid out (UEP-97): `close` starts it, the
 * panel's root wears `is-leaving`, and then `onClose` is called.
 * @param {() => void} onClose @returns {{ leaving: boolean, close: () => void }} */
export function useLeave(onClose) {
  const [leaving, setLeaving] = useState(false)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    if (!leaving) return undefined
    const timer = setTimeout(() => closeRef.current(), LEAVE_MS)
    return () => clearTimeout(timer)
  }, [leaving])
  const close = useCallback(() => {
    if (reducedMotion()) closeRef.current()
    else setLeaving(true)
  }, [])
  return { leaving, close }
}
