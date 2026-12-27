import { useEffect, useRef, useState } from 'react'
import { formatDtDate, parseDtDate } from '../../lib/dtDate'
import DriveTestCalendar from '../DriveTestCalendar'
import Glyph from '../insights-kit/Glyph'
import Field from './Field'
import '../../styles/drive-test-form.css'

/** A Gregorian day, typed (28 Nov 2026, 2026-11-28 or 28/11/2026) or picked;
 * no day after `today`. `text` is what the field shows, and the parent owns it. */
export default function DateField({ label, text, onChange, error, today, inputRef, placeholder = 'e.g. 28 Nov 2026' }) {
  const [open, setOpen] = useState(false)
  const boxRef = useRef(null)
  const buttonRef = useRef(null)
  const iso = parseDtDate(text)
  const usable = iso && iso <= today

  useEffect(() => {
    if (!open) return undefined
    const box = boxRef.current
    const outside = (e) => { if (!box.contains(e.target)) setOpen(false) }
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setOpen(false)
      buttonRef.current?.focus()
    }
    document.addEventListener('pointerdown', outside)
    box.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', outside)
      box.removeEventListener('keydown', onKey)
    }
  }, [open])

  const pick = (day) => {
    onChange(formatDtDate(day))
    setOpen(false)
    buttonRef.current?.focus()
  }
  const tidy = () => { if (iso && text !== formatDtDate(iso)) onChange(formatDtDate(iso)) }

  return (
    <Field label={label} error={error}>
      {(control) => (
        <span className="wk-date" ref={boxRef}>
          <input type="text" autoComplete="off" ref={inputRef} {...control} placeholder={placeholder} value={text}
            onChange={(e) => onChange(e.target.value)} onBlur={tidy} />
          <button type="button" ref={buttonRef} aria-label="Pick a day" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>
            <Glyph name="calendar" size={14} />
          </button>
          {open && <DriveTestCalendar value={usable ? iso : ''} today={today} onPick={pick} anchorRef={boxRef} label={`Pick the ${label.toLowerCase()}`} />}
        </span>
      )}
    </Field>
  )
}
