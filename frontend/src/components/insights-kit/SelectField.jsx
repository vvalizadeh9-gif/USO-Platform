import { useCallback, useEffect, useId, useRef, useState } from 'react'
import Glyph from './Glyph'
import OptionList from './OptionList'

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

  // "All provinces" reads "Province" where the row is short, instead of being cut.
  const brief = !changed && name.startsWith('All ')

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
        <span title={name} className={brief ? 'is-long' : undefined}>{name}</span>
        {brief && <span className="is-brief" aria-hidden="true">{label}</span>}
        <Glyph name="chevron" size={14} />
      </button>
      {open && (
        <div className="ik-menu">
          <OptionList id={id} label={label} options={options} chosen={chosen} onTake={take} onClose={close} />
        </div>
      )}
    </div>
  )
}
