import { useEffect, useRef, useState } from 'react'

/** Closer to the edge the swipe belongs to the phone: it goes back. */
const EDGE_PX = 24
const TURN_PX = 56
/** Past the first or the last page the finger moves it less. */
const STIFF = 0.25

const startOf = ({ touches }) => {
  const [{ clientX: x, clientY: y }] = touches
  return touches.length === 1 && x >= EDGE_PX && x <= window.innerWidth - EDGE_PX ? { x, y, isAside: false } : null
}

/**
 * Pages side by side, moved by a finger.
 * @param {{ at: number, count: number, onTurn: (at: number) => void }} props
 * @returns {{ frame: React.RefObject<HTMLElement>, drag: number | null }} drag: how far the finger holds the page, in pixels
 */
export function useSwipe({ at, count, onTurn }) {
  const frame = useRef(null), [drag, setDrag] = useState(null)
  const now = useRef(null)
  now.current = { at, count, onTurn }
  useEffect(() => {
    const box = frame.current
    let from = null, far = 0
    const start = (event) => { from = startOf(event); far = 0 }
    const move = (event) => {
      if (!from) return
      const [{ clientX, clientY }] = event.touches, x = clientX - from.x, y = Math.abs(clientY - from.y)
      if (!from.isAside && y > 10 && y > Math.abs(x)) { from = null; return }
      from.isAside ||= Math.abs(x) > 10
      if (!from.isAside) return
      const isEnd = x > 0 ? now.current.at === 0 : now.current.at === now.current.count - 1
      far = isEnd ? x * STIFF : x
      setDrag(far)
    }
    const end = () => {
      if (from?.isAside) {
        const next = now.current.at - Math.sign(far)
        if (Math.abs(far) > TURN_PX && next >= 0 && next < now.current.count) now.current.onTurn(next)
      }
      from = null
      setDrag(null)
    }
    const listeners = { touchstart: start, touchmove: move, touchend: end, touchcancel: end }
    for (const [name, listener] of Object.entries(listeners)) box.addEventListener(name, listener, { passive: true })
    return () => { for (const [name, listener] of Object.entries(listeners)) box.removeEventListener(name, listener) }
  }, [])
  return { frame, drag }
}
