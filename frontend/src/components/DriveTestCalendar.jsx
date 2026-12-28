import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { MONTHS, fromIso, toIso } from '../lib/dates'
import { formatDtDate } from '../lib/dtDate'
import Icon from './Icon'

// The week starts on Saturday, as it does for everyone who uses this.
const WEEKDAYS = ['Sa', 'Su', 'Mo', 'Tu', 'We', 'Th', 'Fr']
const leadingBlanks = (year, month) => (new Date(year, month, 1).getDay() + 1) % 7
const monthOf = (iso) => iso.slice(0, 7)
const GAP = 4

function addDays(iso, n) {
  const d = fromIso(iso)
  return toIso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n))
}

/** The same day `n` months on, or that month's last day. */
function addMonths(iso, n) {
  const d = fromIso(iso)
  const last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate()
  return toIso(new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), last)))
}

/**
 * Keeps the popover under its field and inside the window. Fixed, so a
 * scrolling panel never clips it; measured from its own origin, so a
 * transformed ancestor (a drawer) does not move it.
 */
function usePlacement(popRef, anchorRef) {
  useLayoutEffect(() => {
    const pop = popRef.current
    const anchor = anchorRef.current && anchorRef.current.getBoundingClientRect()
    if (!pop || !anchor) return
    pop.style.top = '0px'
    pop.style.left = '0px'
    const origin = pop.getBoundingClientRect()
    const below = anchor.bottom + GAP
    const top = below + origin.height <= window.innerHeight
      ? below
      : Math.max(GAP, anchor.top - GAP - origin.height)
    const start = origin.width > anchor.width ? anchor.left : anchor.right - origin.width
    const left = Math.max(GAP, Math.min(start, window.innerWidth - GAP - origin.width))
    pop.style.top = `${top - origin.top}px`
    pop.style.left = `${left - origin.left}px`
  })
}

/**
 * The drive-test calendar (UEP-34): English, Gregorian, Saturday first.
 * Days after today and before on air cannot be picked. Arrow keys move by a
 * day or a week, Page Up and Page Down by a month.
 */
export default function DriveTestCalendar({ value, today, onAir, onPick, anchorRef, label = 'Choose drive test date' }) {
  const popRef = useRef(null)
  const clamp = (iso) => {
    if (onAir && iso < onAir) return onAir
    return iso > today ? today : iso
  }
  const [cursor, setCursor] = useState(() => clamp(value || today))
  const moved = useRef(true)
  usePlacement(popRef, anchorRef)

  // Focus follows the cursor on opening and on arrow keys, not on the month
  // buttons, which keep the focus they were pressed with.
  useEffect(() => {
    if (!moved.current) return
    moved.current = false
    popRef.current?.querySelector(`[data-day="${cursor}"]`)?.focus()
  }, [cursor])

  const isOff = (iso) => iso > today || Boolean(onAir && iso < onAir)
  const shown = fromIso(cursor)
  const [year, month] = [shown.getFullYear(), shown.getMonth()]
  const count = new Date(year, month + 1, 0).getDate()
  const days = Array.from({ length: count }, (_, i) => toIso(new Date(year, month, i + 1)))
  const yesterday = addDays(today, -1)

  const onGridKey = (event) => {
    const weekDay = (shown.getDay() + 1) % 7
    const next = {
      ArrowLeft: () => addDays(cursor, -1),
      ArrowRight: () => addDays(cursor, 1),
      ArrowUp: () => addDays(cursor, -7),
      ArrowDown: () => addDays(cursor, 7),
      Home: () => addDays(cursor, -weekDay),
      End: () => addDays(cursor, 6 - weekDay),
      PageUp: () => addMonths(cursor, -1),
      PageDown: () => addMonths(cursor, 1),
    }[event.key]
    if (!next) return
    event.preventDefault()
    moved.current = true
    setCursor(clamp(next()))
  }

  // aria-disabled, not disabled: a focused button that turns disabled drops
  // focus out of the field, which would close the calendar.
  const atFirst = Boolean(onAir) && monthOf(cursor) <= monthOf(onAir)
  const atLast = monthOf(cursor) >= monthOf(today)
  const step = (n) => setCursor(clamp(addMonths(cursor, n)))

  return (
    <div className="dtc" role="dialog" aria-label={label} ref={popRef}>
      <div className="dtc-head">
        <button
          type="button" className="dtc-icon" aria-label="Previous month"
          aria-disabled={atFirst} onClick={() => !atFirst && step(-1)}
        >
          <Icon name="chevron--left" size={16} />
        </button>
        <strong aria-live="polite">{MONTHS[month]} {year}</strong>
        <button
          type="button" className="dtc-icon" aria-label="Next month"
          aria-disabled={atLast} onClick={() => !atLast && step(1)}
        >
          <Icon name="chevron--right" size={16} />
        </button>
      </div>
      <div className="dtc-grid dtc-week" aria-hidden="true">
        {WEEKDAYS.map((w) => <span key={w}>{w}</span>)}
      </div>
      <div className="dtc-grid" role="group" aria-label={`${MONTHS[month]} ${year}`} onKeyDown={onGridKey}>
        {Array.from({ length: leadingBlanks(year, month) }, (_, i) => <span key={`blank-${i}`} />)}
        {days.map((iso, i) => (
          <button
            key={iso}
            type="button"
            data-day={iso}
            className={`dtc-day ${iso === today ? 'is-today' : ''}`.trim()}
            aria-label={`${formatDtDate(iso)}${iso === today ? ', today' : ''}`}
            aria-pressed={iso === value}
            tabIndex={iso === cursor ? 0 : -1}
            disabled={isOff(iso)}
            onClick={() => onPick(iso)}
          >
            {i + 1}
          </button>
        ))}
      </div>
      <div className="dtc-foot">
        <button type="button" className="dtc-quick" disabled={isOff(today)} onClick={() => onPick(today)}>
          Today
        </button>
        <button type="button" className="dtc-quick" disabled={isOff(yesterday)} onClick={() => onPick(yesterday)}>
          Yesterday
        </button>
      </div>
    </div>
  )
}
