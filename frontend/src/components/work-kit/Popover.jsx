import { useEffect, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import '../../styles/work-kit.css'

const GAP = 8
const EDGE = 12
const LEAST = 184

/** Beside its field, over or under it, and always inside the window. */
function placeAt(box, anchor) {
  const at = anchor.getBoundingClientRect()
  const view = { width: window.innerWidth, height: window.innerHeight }
  box.style.minWidth = `${Math.max(at.width, LEAST)}px`
  const { offsetWidth: width, offsetHeight: height } = box
  const fitsBelow = view.height - at.bottom > height + GAP * 2 || at.top < height + GAP * 2
  box.style.left = `${Math.max(EDGE, Math.min(at.left, view.width - width - EDGE))}px`
  box.style.top = `${fitsBelow ? Math.min(at.bottom + GAP, view.height - height - GAP) : at.top - height - GAP}px`
}

/** Whether the field went out of the part that scrolls. */
function isOutOf(scroller, anchor) {
  if (!scroller.contains?.(anchor) || !(scroller instanceof Element)) return false
  const view = scroller.getBoundingClientRect()
  const at = anchor.getBoundingClientRect()
  return at.bottom < view.top || at.top > view.bottom
}

/** A layer over the page beside `anchorRef`, so a card that scrolls never cuts
 * it. It follows its field when the card scrolls; a press elsewhere, and a
 * field that scrolls out of sight, close it. */
export default function Popover({ anchorRef, onClose, className = '', children }) {
  const ref = useRef(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useLayoutEffect(() => { if (anchorRef.current) placeAt(ref.current, anchorRef.current) })
  useEffect(() => {
    const outside = (e) => {
      if (!ref.current?.contains(e.target) && !anchorRef.current?.contains(e.target)) closeRef.current()
    }
    const scrolled = (e) => {
      if (!ref.current || !anchorRef.current || ref.current.contains(e.target)) return
      if (isOutOf(e.target, anchorRef.current)) closeRef.current()
      else placeAt(ref.current, anchorRef.current)
    }
    const resized = () => closeRef.current()
    document.addEventListener('pointerdown', outside)
    window.addEventListener('scroll', scrolled, true)
    window.addEventListener('resize', resized)
    return () => {
      document.removeEventListener('pointerdown', outside)
      window.removeEventListener('scroll', scrolled, true)
      window.removeEventListener('resize', resized)
    }
  }, [anchorRef])
  return createPortal(<div ref={ref} className={`wk-pop ${className}`.trim()}>{children}</div>, document.body)
}
