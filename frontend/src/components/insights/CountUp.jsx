import { useEffect, useRef, useState } from 'react'
import { easeOut, reducedMotion } from './motion'

const fmt = (n) => Math.round(n).toLocaleString('en-US')

/**
 * A number that counts up to its value over about a second, easing out
 * (UEP-48). Under reduced motion, or for a value that is not a number, it is
 * drawn at once. A change of value counts from the old one.
 */
export default function CountUp({ value, format = fmt, duration = 1000, className }) {
  const still = value == null || Number.isNaN(Number(value)) || reducedMotion()
  const [shown, setShown] = useState(still ? value : 0)
  const from = useRef(0)

  useEffect(() => {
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
  }, [value, duration, still])

  return <span className={className}>{shown == null ? '—' : format(shown)}</span>
}
