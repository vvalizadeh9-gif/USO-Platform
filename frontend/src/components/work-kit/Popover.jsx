import { useEffect, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import '../../styles/work-kit.css'

const GAP = 8
const EDGE = 12
const LEAST = 184

/** Beside its field, over or under it, and always inside the window. */
function placeAt(box, anchor) {
  const at = anchor.getBoundingClientRect()
  box.style.minWidth = `${Math.max(at.width, LEAST)}px`
  const { offsetWidth: width, offsetHeight: height } = box
  const fitsBelow = window.innerHeight - at.bottom > height + GAP * 2 || at.top < height + GAP * 2
  box.style.left = `${Math.max(EDGE, Math.min(at.left, window.innerWidth - width - EDGE))}px`
  box.style.top = `${fitsBelow ? Math.min(at.bottom + GAP, window.innerHeight - height - GAP) : at.top - height - GAP}px`
}

/** A layer over the page beside `anchorRef`, so a card that scrolls never cuts
 * it. A press elsewhere and a scroll of the page close it. */
export default function Popover({ anchorRef, onClose, className = '', children }) {
  const ref = useRef(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useLayoutEffect(() => { if (anchorRef.current) placeAt(ref.current, anchorRef.current) })
  useEffect(() => {
    const outside = (e) => {
      if (!ref.current?.contains(e.target) && !anchorRef.current?.contains(e.target)) closeRef.current()
    }
    const scrolled = (e) => { if (!ref.current?.contains(e.target)) closeRef.current() }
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
