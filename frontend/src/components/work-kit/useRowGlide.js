import { useLayoutEffect, useRef } from 'react'
import { move } from './motion'

/** Row key -> its place in the scrolled list. */
const placesOf = (box) => new Map([...box.querySelectorAll('[data-row-key]')].map((el) => [el.dataset.rowKey, el.offsetTop]))

/**
 * Rows glide to their new place when a filter, a sort or a decision changes
 * the list, and new ones fade in (UEP-82). A re-render with the same rows in
 * the same order moves nothing, and neither does the first list.
 *
 * @param {React.RefObject<HTMLElement>} boxRef  The scrolling box; its rows carry `data-row-key`.
 * @param {string} order  The keys of the rows in their order.
 */
export function useRowGlide(boxRef, order) {
  const last = useRef(new Map())
  useLayoutEffect(() => {
    const box = boxRef.current
    // A list that is hidden (KeepViews) has no places to measure: measured
    // there, its rows would all glide out from the top when it is shown.
    if (!box || box.closest('[hidden]')) return
    const before = last.current
    last.current = placesOf(box)
    if (!before.size) return
    const top = box.scrollTop
    const inView = (y) => y > top - 60 && y < top + box.clientHeight
    for (const el of box.querySelectorAll('[data-row-key]')) {
      const now = el.offsetTop
      const old = before.get(el.dataset.rowKey)
      if (!inView(now)) continue
      if (old === undefined) move(el, [{ opacity: 0 }, { opacity: 1 }], 280)
      else if (Math.abs(old - now) > 1) move(el, [{ transform: `translateY(${old - now}px)` }, { transform: 'none' }], 340)
    }
  }, [boxRef, order])
}
