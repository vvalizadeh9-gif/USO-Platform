import { useEffect, useRef } from 'react'
import { isPlainKey } from '../../lib/keyboard'

/** What the arrow keys move by themselves: a choice, or text that scrolls. */
const OWN_ARROWS = '[role="radiogroup"], [role="region"][tabindex]'

/** The arrow keys walk through the list; a press in a field is not one. */
export function useArrowKeys(onStep) {
  const ref = useRef(onStep)
  ref.current = onStep
  useEffect(() => {
    const onKey = (e) => {
      if (!isPlainKey(e) || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || e.target.closest?.(OWN_ARROWS)) return
      e.preventDefault()
      ref.current(e.key === 'ArrowDown' ? 1 : -1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
