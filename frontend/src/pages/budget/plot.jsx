import { useLayoutEffect, useRef, useState } from 'react'

const PHONE = 768
/** On a phone the chart keeps this width and scrolls sideways. */
const LEAST = 620

/** Gives a chart its real size, so its text stays the size of the page's text. */
export function Plot({ label, children }) {
  const ref = useRef(null)
  const [size, setSize] = useState(null)
  useLayoutEffect(() => {
    const read = () => {
      const { clientWidth, clientHeight: h } = ref.current
      const w = window.innerWidth < PHONE ? Math.max(clientWidth, LEAST) : clientWidth
      setSize((s) => (s?.[0] === w && s[1] === h ? s : [w, h]))
    }
    read()
    if (typeof ResizeObserver !== 'function') return undefined
    const watch = new ResizeObserver(read)
    watch.observe(ref.current)
    return () => watch.disconnect()
  }, [])
  return <div className="bu-plot" ref={ref}>{size && <svg width={size[0]} height={size[1]} role="group" aria-label={label}>{children(size[0], size[1])}</svg>}</div>
}

/** A column with a rounded top. */
export function Column({ x, y, w, h, r = 5, color }) {
  if (h < 0.5) return null
  const k = Math.min(r, h, w / 2)
  return <path className="bu-column" fill={color} d={`M${x},${y + h}V${y + k}Q${x},${y} ${x + k},${y}H${x + w - k}Q${x + w},${y} ${x + w},${y + k}V${y + h}Z`} />
}
