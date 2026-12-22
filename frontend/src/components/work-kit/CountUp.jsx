import { useEffect, useRef } from 'react'
import { reducedMotion } from '../../lib/motionPreference'
import { fmtCount } from '../insights-kit/format'

const COUNT_MS = 400
const easeOut = (t) => 1 - (1 - t) ** 3

/** A number that counts from its old value to the new one; the first value
 * just stands there. */
export default function CountUp({ value }) {
  const ref = useRef(null)
  const shown = useRef(value)
  useEffect(() => {
    const from = shown.current
    shown.current = value
    const el = ref.current
    if (from === value || reducedMotion()) return undefined
    const begin = performance.now()
    let frame = 0
    const tick = (now) => {
      const t = Math.min(1, (now - begin) / COUNT_MS)
      el.textContent = fmtCount(from + (value - from) * easeOut(t))
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => { cancelAnimationFrame(frame); el.textContent = fmtCount(value) }
  }, [value])
  return <span ref={ref} className="wk-count">{fmtCount(value)}</span>
}
