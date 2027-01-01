import { useLayoutEffect, useRef } from 'react'
import { reducedMotion } from '../../../lib/motionPreference'

const SLIDE = { duration: 240, easing: 'cubic-bezier(.23,1,.32,1)' }

/** Rows marked `data-slide` move from their old place to the new one when
 * `order` changes. Measured inside the box, so scrolling is not a move. */
export function useSlide(boxRef, order) {
  const last = useRef(new Map())
  useLayoutEffect(() => {
    const rows = [...(boxRef.current?.querySelectorAll('[data-slide]') ?? [])]
    const still = reducedMotion()
    const next = new Map()
    for (const el of rows) {
      const { offsetTop } = el
      const from = last.current.get(el.dataset.slide)
      next.set(el.dataset.slide, offsetTop)
      if (still || from === undefined || from === offsetTop) continue
      el.animate?.([{ transform: `translateY(${from - offsetTop}px)` }, { transform: 'none' }], SLIDE)
    }
    last.current = next
  }, [boxRef, order])
}
