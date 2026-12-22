import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { move } from './motion'

const CHOSEN = "[aria-pressed='true'], [aria-current='page'], [aria-checked='true']"
const SIDES = ['left', 'top', 'width', 'height']

const boxOf = (el) => ({
  left: `${el.offsetLeft}px`, top: `${el.offsetTop}px`, width: `${el.offsetWidth}px`, height: `${el.offsetHeight}px`,
})

/**
 * One highlight for a group of choices: it glides from the old choice to the
 * new one (UEP-82). `ref` goes on the group, which must be positioned, and
 * `pillRef` on an empty `<i>` in it. The pill follows a size change at once.
 *
 * @param {string | number | null | undefined} value  What is chosen now.
 */
export function useGlidingPill(value) {
  const ref = useRef(null)
  const pillRef = useRef(null)
  const last = useRef(null)

  const place = useCallback((glide) => {
    const pill = pillRef.current
    const chosen = ref.current?.querySelector(CHOSEN)
    if (!pill) return
    pill.hidden = !chosen
    if (!chosen) { last.current = null; return }
    const before = last.current
    const now = boxOf(chosen)
    Object.assign(pill.style, now)
    last.current = now
    if (glide && before && SIDES.some((side) => before[side] !== now[side])) move(pill, [before, now], 320)
  }, [])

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
