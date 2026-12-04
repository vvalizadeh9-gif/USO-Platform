import { useEffect, useRef, useState } from 'react'
import { formatDtDate, parseDtDate, relativeDay } from '../lib/dtDate'
import DriveTestCalendar from './DriveTestCalendar'
import Icon from './Icon'

/**
 * "Drive test date": typed (28 Nov 2026, 2026-11-28 or 28/11/2026) or picked
 * from the calendar. `text` is what the field shows; the parent owns it and
 * decides when `error` is shown. UEP-35 reuses it for the letter date
 * (`label`, `placeholder`, `required`).
 */
export default function DriveTestDateField({
  id = 'dt-date', text, onChange, onLeave, error, today, onAir, inputRef,
  label = 'Drive test date', placeholder = 'e.g. 28 Nov 2026', required = false,
}) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef(null)
  const boxRef = useRef(null)
  const toggleRef = useRef(null)
  const iso = parseDtDate(text)
  const usable = iso && iso <= today && !(onAir && iso < onAir)
  const messageId = `${id}-msg`

  // A native listener on the field itself, so Escape closes the calendar
  // without also closing a drawer around it.
  useEffect(() => {
    if (!open) return undefined
    const wrap = wrapRef.current
    const onKey = (event) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      event.preventDefault()
      setOpen(false)
      toggleRef.current?.focus()
    }
    const onDown = (event) => { if (!wrap.contains(event.target)) setOpen(false) }
    wrap.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onDown)
    return () => {
      wrap.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onDown)
    }
  }, [open])

  const pick = (picked) => {
    onChange(formatDtDate(picked))
    setOpen(false)
    toggleRef.current?.focus()
  }

  // Leaving the input tidies a readable date. Leaving the whole field -- not
  // moving between the input and its calendar -- is when a problem shows.
  const onBlur = (event) => {
    if (iso && event.target.id === id && text !== formatDtDate(iso)) onChange(formatDtDate(iso))
    if (wrapRef.current.contains(event.relatedTarget)) return
    setOpen(false)
    onLeave?.()
  }

  return (
    <div className="dtd" ref={wrapRef} onBlur={onBlur}>
      <label className="dtd-label" htmlFor={id}>{label}{required && <span className="fr-req" aria-hidden="true"> *</span>}</label>
      <div className={`dtd-box ${error ? 'is-invalid' : ''}`.trim()} ref={boxRef}>
        <input
          id={id}
          ref={inputRef}
          type="text"
          autoComplete="off"
          placeholder={placeholder}
          aria-required={required || undefined}
          className="dtd-input"
          value={text}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? messageId : undefined}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setOpen(false)}
        />
        {usable && <span className="dtd-rel">{relativeDay(iso, today)}</span>}
        <button
          type="button"
          ref={toggleRef}
          className="dtd-toggle"
          aria-label="Choose date from calendar"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          <Icon name="calendar" size={20} />
        </button>
      </div>
      <div id={messageId} className="dtd-error" role="alert">{error}</div>
      {open && (
        <DriveTestCalendar
          value={usable ? iso : ''}
          today={today}
          onAir={onAir}
          onPick={pick}
          anchorRef={boxRef}
          label={`Choose ${label.toLowerCase()}`}
        />
      )}
    </div>
  )
}
