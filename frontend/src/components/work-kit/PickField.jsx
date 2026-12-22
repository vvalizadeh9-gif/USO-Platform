import { useCallback, useId, useRef, useState } from 'react'
import Glyph from '../insights-kit/Glyph'
import OptionList from '../insights-kit/OptionList'
import { FieldError } from './Field'
import Popover from './Popover'

/**
 * A list to pick one thing from, in a form (UEP-82). Keyboard as in the
 * filters: arrows, Home, End, letters, Enter, Escape.
 *
 * @param {{ label: string, value: string, onChange: (value: string) => void,
 *   options: { value: string, label: string, hint?: string }[], placeholder?: string,
 *   error?: string, small?: boolean, bare?: boolean, buttonRef?: React.RefObject<HTMLButtonElement> }} props
 *   hint: a quiet word at the end of the option's line.
 *   bare: no label above and no words under it, for a field in a row; `error` then only colours it.
 */
export default function PickField({ label, value, onChange, options, placeholder = '', error, small = false, bare = false, buttonRef }) {
  const id = useId()
  const own = useRef(null)
  const ref = buttonRef ?? own
  const [open, setOpen] = useState(false)
  const chosen = options.findIndex((o) => o.value === value)
  const name = options[chosen]?.label ?? placeholder
  const close = useCallback((refocus) => {
    setOpen(false)
    if (refocus) ref.current?.focus({ preventScroll: true })
  }, [ref])
  const take = (i) => { close(true); if (options[i].value !== value) onChange(options[i].value) }
  const onKeyDown = (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    e.stopPropagation()
    setOpen(true)
  }
  const field = (
    <>
      <button ref={ref} type="button" className={`wk-pick${small ? ' is-small' : ''}${error ? ' is-wrong' : ''}`}
        aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? `${id}-list` : undefined}
        aria-label={`${label}: ${name}`} aria-describedby={error && !bare ? `${id}-error` : undefined}
        onClick={() => setOpen(!open)} onKeyDown={onKeyDown}>
        <span className={chosen < 0 ? 'is-none' : undefined}>{name}</span>
        <Glyph name="chevron" size={16} />
      </button>
      {open && (
        <Popover anchorRef={ref} onClose={close} className="ik-menu">
          <OptionList id={id} label={label} options={options} chosen={chosen} onTake={take} onClose={close} />
        </Popover>
      )}
    </>
  )
  if (bare) return field
  return (
    <div className="wk-field">
      <span className="wk-label" aria-hidden="true">{label}</span>
      {field}
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  )
}
