import { useCallback } from 'react'

const STEP = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }

/** Arrow keys walk a group of choices and take the one they reach (radio) or
 * open it (option), as the ARIA patterns ask. */
export function useRadioKeys(role = 'radio') {
  return useCallback((e) => {
    const step = STEP[e.key]
    const items = [...e.currentTarget.querySelectorAll(`[role="${role}"]`)]
    const at = items.indexOf(document.activeElement)
    if (!step || at < 0) return
    e.preventDefault()
    const next = items[(at + step + items.length) % items.length]
    next.focus()
    next.click()
  }, [role])
}
