import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import Glyph from '../insights-kit/Glyph'
import Field from './Field'
import ShamsiCalendar from './ShamsiCalendar'
import { slideIn } from './motion'
import { tehranTodayIso } from '../../lib/dtDate'
import { formatShamsiInput, isoToDay, parseShamsiInput, shamsiInputError, tidyShamsiInput } from '../../lib/shamsi'
import '../../styles/work-kit.css'
import '../../styles/shamsi-date.css'

const GAP = 8
const EDGE = 12

/** Under the field, or over it when there is no room below. @returns {boolean} over it */
function placeAt(box, field) {
  const at = field.getBoundingClientRect()
  const view = { width: window.innerWidth, height: window.innerHeight }
  const { offsetWidth: width, offsetHeight: height } = box
  const above = view.height - at.bottom < height + GAP + EDGE && at.top > height + GAP + EDGE
  const top = above ? at.top - height - GAP : Math.min(at.bottom + GAP, view.height - height - EDGE)
  box.style.left = `${Math.max(EDGE, Math.min(at.left, view.width - width - EDGE))}px`
  box.style.top = `${Math.max(EDGE, top)}px`
  return above
}

/** The calendar over the page. It is the browser's own top layer, so a dialog
 * around the field neither cuts it nor loses the focus to it. */
function CalendarLayer({ fieldRef, label, day, today, onTake, onClose }) {
  const ref = useRef(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useLayoutEffect(() => {
    const box = ref.current
    box.showPopover?.()
    slideIn(box, { y: placeAt(box, fieldRef.current) ? 6 : -6 }, 200)
  }, [fieldRef])
  useEffect(() => {
    const box = ref.current
    const outside = (e) => { if (!box.contains(e.target) && !fieldRef.current?.contains(e.target)) closeRef.current(false) }
    const moved = (e) => { if (!box.contains(e.target)) closeRef.current(false) }
    // On the box itself: Escape must not reach the dialog around the field.
    const escape = (e) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      closeRef.current(true)
    }
    box.addEventListener('keydown', escape)
    document.addEventListener('pointerdown', outside)
    window.addEventListener('scroll', moved, true)
    window.addEventListener('resize', moved)
    return () => {
      box.removeEventListener('keydown', escape)
      document.removeEventListener('pointerdown', outside)
      window.removeEventListener('scroll', moved, true)
      window.removeEventListener('resize', moved)
    }
  }, [fieldRef])
  return (
    <div ref={ref} popover="manual" role="dialog" aria-label={label} className="wk-cal">
      <ShamsiCalendar day={day} chosen={day} today={today} onTake={onTake} />
    </div>
  )
}

/**
 * One Shamsi day (UEP-83): typed as 1405/10/01, in Latin or Persian digits, or
 * picked in a calendar. Days in the future are off. The error is told when the
 * field is left, not while somebody is typing.
 *
 * @param {{ label: string, value: string, onChange: (value: string) => void, note?: string, error?: string, bare?: boolean }} props
 *   value: "1405/10/01". error: what the server said about this day.
 *   bare: no label above and no words below, for a field in a title row.
 */
export default function ShamsiDateField({ label, value, onChange, note, error: serverError, bare = false }) {
  const id = useId()
  const today = isoToDay(tehranTodayIso())
  const boxRef = useRef(null)
  const buttonRef = useRef(null)
  const [open, setOpen] = useState(false)
  const [left, setLeft] = useState(true)
  const error = (left && shamsiInputError(value, today)) || serverError || ''
  const typed = parseShamsiInput(value)

  const close = (refocus) => {
    setOpen(false)
    if (refocus) buttonRef.current?.focus({ preventScroll: true })
  }
  const take = (day) => {
    onChange(formatShamsiInput(day))
    setLeft(true)
    close(true)
  }
  const onKeyDown = (e) => {
    if (e.key !== 'ArrowDown' || !e.altKey) return
    e.preventDefault()
    setOpen(true)
  }
  const control = (props) => (
    <span ref={boxRef} className="wk-date">
      <input type="text" inputMode="numeric" autoComplete="off" maxLength={10} placeholder={formatShamsiInput(today)}
        {...props} value={value} onKeyDown={onKeyDown} onBlur={() => setLeft(true)}
        onChange={(e) => { setLeft(false); onChange(tidyShamsiInput(e.target.value)) }} />
      <button ref={buttonRef} type="button" aria-label={`${label}: open the calendar`} aria-haspopup="dialog" aria-expanded={open}
        onClick={() => setOpen(!open)}><Glyph name="calendar" size={14} /></button>
      {open && (
        <CalendarLayer fieldRef={boxRef} label={label} today={today} onTake={take} onClose={close}
          day={typed !== null && typed <= today ? typed : today} />
      )}
    </span>
  )
  if (bare) {
    return control({ id, 'aria-label': label, title: error || undefined, ...(error ? { 'aria-invalid': true } : {}) })
  }
  return <Field id={id} label={label} note={note} error={error}>{control}</Field>
}
