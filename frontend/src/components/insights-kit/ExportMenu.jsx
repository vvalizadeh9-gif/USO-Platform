import { useEffect, useId, useRef, useState } from 'react'
import Icon from '../Icon'

/**
 * Export with more than one kind of file: a button with its word, and a menu
 * with the name of each file and what is in it. Keyboard as in the ARIA menu
 * button pattern: arrows, Home, End, Enter, Escape.
 *
 * @param {{ files: { key: string, name: string, hint: string }[], busy: boolean, onPick: (key: string) => void }} props
 */
export default function ExportMenu({ files, busy, onPick }) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const boxRef = useRef(null)
  const buttonRef = useRef(null)
  const listRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    listRef.current?.firstElementChild?.focus()
    const outside = (e) => { if (!boxRef.current?.contains(e.target)) setOpen(false) }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  const close = () => {
    setOpen(false)
    buttonRef.current?.focus()
  }
  const onKeyDown = (e) => {
    const items = [...listRef.current.children]
    const at = items.indexOf(document.activeElement)
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[e.key]
    if (to != null) items[(to + items.length) % items.length].focus()
    else if (e.key === 'Escape') close()
    else if (e.key === 'Tab') { setOpen(false); return }
    else return
    e.preventDefault()
    e.stopPropagation()
  }

  return (
    <div ref={boxRef} className="ik-export">
      <button ref={buttonRef} type="button" className="ik-export-button" aria-haspopup="menu" aria-expanded={open}
        aria-controls={open ? id : undefined} aria-busy={busy} onClick={() => !busy && setOpen(!open)}>
        <Icon name="download" size={16} />{busy ? 'Preparing' : 'Export'}
      </button>
      {open && (
        <div ref={listRef} id={id} className="ik-menu ik-export-menu" role="menu" tabIndex={-1} aria-label="Export" onKeyDown={onKeyDown}>
          {files.map((file) => (
            <button key={file.key} type="button" role="menuitem" tabIndex={-1} onClick={() => { close(); onPick(file.key) }}>
              <b>{file.name}</b>
              <span>{file.hint}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
