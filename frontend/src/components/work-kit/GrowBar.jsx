import { useEffect, useState } from 'react'

/** A bar of 0 to 100 that grows from nothing, then from its last length (UEP-83). */
export default function GrowBar({ value, className = '' }) {
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const frame = requestAnimationFrame(() => setWidth(value))
    return () => cancelAnimationFrame(frame)
  }, [value])
  return <i className={`dta-grow ${className}`.trim()} style={{ width: `${width}%` }} />
}
