import { useEffect, useState } from 'react'

const ENOUGH_PX = 72
const isAtTop = (target, root) => {
  for (let el = target; el && el !== root; el = el.parentElement) if (el.scrollTop > 0) return false
  return true
}

/** Pulling down at the top of a page calls `onPull`. Gives how far the finger
 * is, 0 to 1. */
export function usePull(rootRef, onPull, enabled) {
  const [far, setFar] = useState(0)
  useEffect(() => {
    const root = rootRef.current
    if (!root || !enabled) return undefined
    let from = null, now = 0
    const show = (value) => { now = value; setFar(value) }
    const start = (event) => {
      const [touch] = event.touches
      from = event.touches.length === 1 && isAtTop(event.target, root) ? { x: touch.clientX, y: touch.clientY } : null
    }
    const move = (event) => {
      if (!from) return
      const down = event.touches[0].clientY - from.y, aside = Math.abs(event.touches[0].clientX - from.x)
      if (down < -8 || aside > Math.max(12, down)) { from = null; show(0) } else show(Math.max(0, Math.min(1, down / ENOUGH_PX)))
    }
    const end = () => {
      if (from && now >= 1) onPull()
      from = null
      show(0)
    }
    const on = { passive: true }
    root.addEventListener('touchstart', start, on)
    root.addEventListener('touchmove', move, on)
    root.addEventListener('touchend', end, on)
    root.addEventListener('touchcancel', end, on)
    return () => {
      root.removeEventListener('touchstart', start)
      root.removeEventListener('touchmove', move)
      root.removeEventListener('touchend', end)
      root.removeEventListener('touchcancel', end)
    }
  }, [rootRef, onPull, enabled])
  return far
}
