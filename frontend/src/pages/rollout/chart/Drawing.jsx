import { useEffect, useRef } from 'react'

const isStill = () => document.documentElement.dataset.uepMotion === 'reduce'

/**
 * A canvas drawn by `draw(ctx, seconds)`. It moves for `lasts` seconds and then
 * rests; a new size or a new `draw` goes on from where it was. With reduced
 * motion it is drawn once, at its end.
 */
export default function Drawing({ w, h, draw, lasts }) {
  const ref = useRef(null)
  const clock = useRef(0)
  useEffect(() => {
    const ctx = w > 0 && h > 0 ? ref.current.getContext('2d') : null
    if (!ctx) return undefined
    const ratio = Math.min(2, window.devicePixelRatio || 1)
    ref.current.width = w * ratio
    ref.current.height = h * ratio
    const paint = () => {
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      ctx.clearRect(0, 0, w, h)
      draw(ctx, clock.current)
    }
    if (isStill()) clock.current = lasts
    paint()
    let frame = 0
    let before = 0
    const tick = (now) => {
      // A tab that was in the background goes on, it does not jump.
      if (before) clock.current += Math.min(0.05, (now - before) / 1000)
      before = now
      paint()
      if (clock.current < lasts) frame = requestAnimationFrame(tick)
    }
    if (clock.current < lasts) frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [w, h, draw, lasts])
  return <canvas ref={ref} style={{ width: w, height: h }} aria-hidden="true" />
}
