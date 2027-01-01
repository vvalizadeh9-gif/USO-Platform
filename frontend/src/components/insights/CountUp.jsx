import { useEffect, useRef, useState } from 'react'
import { easeOut, reducedMotion } from './motion'

const fmt = (n) => Math.round(n).toLocaleString('en-US')

// The figures that have counted up already, in this tab.
const counted = new Set()

/**
 * A number that counts up to its value over 320ms, easing out
 * (UEP-48). Under reduced motion, or for a value that is not a number, it is
 * drawn at once. A change of value counts from the old one. `once` names a
 * figure that counts up on its first show only, and stands there after that.
 */
export default function CountUp({ value, format = fmt, duration = 320, className, once }) {
  const still = value == null || Number.isNaN(Number(value)) || reducedMotion()
  const [stands] = useState(() => still || (once != null && counted.has(once)))
  const [shown, setShown] = useState(stands ? value : 0)
  const from = useRef(stands ? Number(value) || 0 : 0)

  useEffect(() => {
    if (once != null) counted.add(once)
    if (still) {
      setShown(value)
      return undefined
    }
    const start = performance.now()
    const begin = from.current
    let frame
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration)
      setShown(begin + (value - begin) * easeOut(t))
      if (t < 1) frame = requestAnimationFrame(tick)
      else from.current = value
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [value, duration, still, once])

  return <span className={className}>{shown == null ? '—' : format(shown)}</span>
}
