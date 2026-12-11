import { useEffect, useRef } from 'react'

/**
 * A panel that slides in from the right (about 380ms; none under reduced
 * motion). Esc or a click outside closes it; focus moves in on open and back
 * where it was on close. One component for every Insights side panel.
 */
export default function SidePanel({ open, onClose, label, children, className = '' }) {
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const before = document.activeElement
    ref.current?.focus()
    const onKey = (event) => {
      if (event.key === 'Escape') onClose()
    }
    const onDown = (event) => {
      if (ref.current && !ref.current.contains(event.target) && !event.target.closest?.('[data-keeps-panel]')) onClose()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onDown)
      before?.focus?.()
    }
  }, [open, onClose])
  if (!open) return null
  return (
    <aside ref={ref} className={`ins-panel ${className}`} role="dialog" aria-modal="false" aria-label={label} tabIndex={-1}>
      {children}
    </aside>
  )
}
