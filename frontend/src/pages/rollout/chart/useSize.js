import { useEffect, useRef, useState } from 'react'

/** The inner size of an element, in whole pixels: `[ref, { w, h }]`. */
export default function useSize() {
  const ref = useRef(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const watch = new ResizeObserver(([{ contentRect }]) => setSize({ w: Math.round(contentRect.width), h: Math.round(contentRect.height) }))
    watch.observe(ref.current)
    return () => watch.disconnect()
  }, [])
  return [ref, size]
}
