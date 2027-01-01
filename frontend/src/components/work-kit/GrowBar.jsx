import { useLayoutEffect, useRef } from 'react'
import { move } from './motion'
/** A bar of 0 to 100 that grows from nothing, then from its last length. The length is set once; only the picture of it stretches. */
export default function GrowBar({ value, className = '' }) {
  const ref = useRef(null), last = useRef(0)
  useLayoutEffect(() => {
    const from = last.current
    last.current = value
    if (value > 0 && from !== value) move(ref.current, [{ transform: `scaleX(${from / value})` }, { transform: 'none' }], 240)
  }, [value])
  return <i ref={ref} className={`dta-grow ${className}`.trim()} style={{ width: `${value}%`, transition: 'none', transformOrigin: 'left' }} />
}
