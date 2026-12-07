// "Export": a small menu. CSV of what is on screen, CSV of every breakdown,
// or the Excel workbook the tab always had.
import { useEffect, useRef, useState } from 'react'
import Icon from '../../../components/Icon'

export default function ExportMenu({ items, busy = false }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const away = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false)
    const esc = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', away)
      document.removeEventListener('keydown', esc)
    }
  }, [open])

  return (
    <span className="ar-menu-wrap" ref={ref}>
      <button type="button" className="rp-button" aria-haspopup="menu" aria-expanded={open}
        disabled={busy} onClick={() => setOpen((v) => !v)}>
        <Icon name="download" size={16} />
        {busy ? 'Building…' : 'Export'}
        <Icon name="chevron--down" size={16} />
      </button>
      {open && (
        <span className="ar-menu" role="menu">
          {items.map((item) => (
            <button key={item.key} type="button" role="menuitem" className="ar-menu-item"
              onClick={() => {
                setOpen(false)
                item.run()
              }}>
              {item.label}
            </button>
          ))}
        </span>
      )}
    </span>
  )
}
