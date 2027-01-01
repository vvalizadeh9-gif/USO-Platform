import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { reducedMotion } from '../../lib/motionPreference'

const CHOSEN = "[aria-pressed='true'], [aria-current='page'], [aria-checked='true']"
const px = (b) => ({ left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px` })
const boxOf = (el) => ({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight })

/**
 * One highlight for a group of choices that glides to the chosen one. Only
 * `transform` moves, so the browser glides it while the next page loads. A new
 * choice starts from where the pill is seen now, never from where it wanted to go.
 */
export function useGlidingPill(value, memory) {
  const ref = useRef(null), pillRef = useRef(null), own = useRef(null), run = useRef(null)
  const last = memory ?? own
  const place = useCallback((glide) => {
    const pill = pillRef.current, chosen = ref.current?.querySelector(CHOSEN)
    if (!pill) return
    if (!chosen) { pill.hidden = true; last.current = null; return }
    const now = boxOf(chosen), was = last.current
    if (!glide && was && ['x', 'y', 'w', 'h'].every((k) => was[k] === now[k])) return
    let from = was
    if (run.current?.playState === 'running' && was) { const m = new DOMMatrix(getComputedStyle(pill).transform); from = { x: was.x + m.e, y: was.y + m.f, w: was.w * m.a, h: was.h * m.d } }
    run.current?.cancel(); run.current = null
    pill.hidden = false
    Object.assign(pill.style, px(now), { transformOrigin: '0 0' })
    last.current = now
    if (!glide || !from || reducedMotion() || !pill.animate || ['x', 'y', 'w', 'h'].every((k) => Math.abs(from[k] - now[k]) < 1)) return
    run.current = pill.animate([{ transform: `translate(${from.x - now.x}px, ${from.y - now.y}px) scale(${from.w / now.w}, ${from.h / now.h})` }, { transform: 'none' }],
      { duration: 200, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' })
  }, [last])
  useLayoutEffect(() => place(true), [value, place])
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined' || !ref.current) return undefined
    const watch = new ResizeObserver(() => place(false))
    watch.observe(ref.current)
    for (const child of ref.current.children) watch.observe(child)
    return () => watch.disconnect()
  }, [place])
  return { ref, pillRef }
}
