import { useCallback, useEffect, useId, useRef, useState } from 'react'
import Glyph from './Glyph'

/** Letters typed within this time make one word. */
const WORD_MS = 700

const clamp = (i, count) => Math.max(0, Math.min(count - 1, i))

/** Type-ahead: letters typed quickly together find a name. */
function useTypeAhead(options) {
  const word = useRef('')
  const timer = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])
  return (letter) => {
    clearTimeout(timer.current)
    word.current += letter.toLowerCase()
    timer.current = setTimeout(() => { word.current = '' }, WORD_MS)
    return options.findIndex((o) => o.label.toLowerCase().startsWith(word.current))
  }
}

/**
 * A filter with many choices (UEP-75): a soft field on the yellow band, and a
 * white list with one name per line. Keyboard as in the ARIA listbox pattern:
 * arrows, Home, End, letters, Enter, Escape.
 *
 * @param {{ label: string, options: {value: string, label: string}[], value: string,
 *   onChange: (value: string) => void, changed?: boolean, grow?: boolean,
 *   placeholder?: string, startOpen?: boolean }} props
 *   changed: the filter is not at its default, so the field is white.
 *   grow: this field gives way when the row is full.
 *   placeholder: what the field reads while nothing is chosen (no option has `value`).
 *   startOpen: open as soon as it appears, for a field that follows from another one.
 */
export default function SelectField({ label, options, value, onChange, changed = false, grow = false, placeholder, startOpen = false }) {
  const id = useId()
  const [open, setOpen] = useState(startOpen)
  const boxRef = useRef(null)
  const buttonRef = useRef(null)
  const found = options.findIndex((o) => o.value === value)
  const chosen = placeholder ? found : Math.max(0, found)
  const name = options[chosen]?.label ?? placeholder ?? label

  const close = useCallback((refocus) => {
    setOpen(false)
    if (refocus) buttonRef.current?.focus()
  }, [])
  useEffect(() => {
    if (!open) return undefined
    const outside = (e) => { if (!boxRef.current?.contains(e.target)) close(false) }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open, close])

  const take = (i) => {
    close(true)
    if (options[i].value !== value) onChange(options[i].value)
  }
  const onFieldKey = (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    e.stopPropagation()
    setOpen(true)
  }

  return (
    <div ref={boxRef} className={`ik-select${changed ? ' is-set' : ''}${grow ? ' is-grow' : ''}`}>
      <button
        ref={buttonRef}
        type="button"
        className="ik-field"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        aria-label={`${label}: ${name}`}
        onClick={() => setOpen(!open)}
        onKeyDown={onFieldKey}
      >
        <span title={name}>{name}</span>
        <Glyph name="chevron" size={18} />
      </button>
      {open && <OptionList id={id} label={label} options={options} chosen={chosen} onTake={take} onClose={close} />}
    </div>
  )
}

function OptionList({ id, label, options, chosen, onTake, onClose }) {
  const [at, setAt] = useState(Math.max(0, chosen))
  const listRef = useRef(null)
  // The list follows the keyboard only, so it never moves under the mouse.
  const byKey = useRef(true)
  const find = useTypeAhead(options)
  useEffect(() => { listRef.current?.focus({ preventScroll: true }) }, [])
  useEffect(() => {
    if (byKey.current) listRef.current?.children[at]?.scrollIntoView?.({ block: 'nearest' })
  }, [at])

  const point = (i, key) => {
    byKey.current = key
    setAt(clamp(i, options.length))
  }
  const onKeyDown = (e) => {
    const moves = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: options.length - 1 }
    if (e.key in moves) point(moves[e.key], true)
    else if (e.key === 'Enter' || e.key === ' ') onTake(at)
    else if (e.key === 'Escape') onClose(true)
    else if (e.key === 'Tab') { onClose(true); return } // focus goes on from the field
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
      const i = find(e.key)
      if (i >= 0) point(i, true)
    } else return
    e.preventDefault()
    e.stopPropagation()
  }

  return (
    <div className="ik-menu">
      <ul ref={listRef} role="listbox" id={`${id}-list`} tabIndex={0} aria-label={label}
        aria-activedescendant={`${id}-${at}`} onKeyDown={onKeyDown}>
        {options.map((o, i) => (
          <li key={o.value} id={`${id}-${i}`} role="option" aria-selected={i === chosen} className={i === at ? 'is-at' : undefined}
            onClick={() => onTake(i)} onMouseMove={() => i !== at && point(i, false)}>
            <b>{o.label}</b>
            {i === chosen && <Glyph name="tick" size={18} />}
          </li>
        ))}
      </ul>
    </div>
  )
}
