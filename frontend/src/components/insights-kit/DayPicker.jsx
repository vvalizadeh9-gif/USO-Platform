import { useCallback, useRef } from 'react'
import DayCalendar from './DayCalendar'
import Glyph from './Glyph'

/**
 * The days of a page, with the calendar behind them and, where the page steps
 * through periods, an arrow at each end. Its width is fixed, so the arrows
 * never move under the mouse.
 *
 * @param {{ label?: string, days?: object, open: boolean, onOpen: (open: boolean) => void,
 *   onTake: (from: number, to: number) => void, before?: () => void, after?: () => void, arrows?: boolean }} props
 *   days: what DayCalendar needs; before, after: undefined when there is no such period.
 */
export default function DayPicker({ label, days, open, onOpen, onTake, before, after, arrows = false }) {
  const dateRef = useRef(null)
  const close = useCallback(() => {
    onOpen(false)
    dateRef.current?.focus()
  }, [onOpen])
  const arrow = (glyph, name, go) => <button type="button" aria-label={name} title={name} disabled={!go} onClick={go}><Glyph name={glyph} size={18} /></button>
  return (
    <div className="act-when ax-when">
      {arrows && arrow('left', 'Before', before)}
      <button ref={dateRef} type="button" className="ax-date" aria-expanded={open} aria-haspopup="dialog" disabled={!days} onClick={() => onOpen(!open)}>
        <span aria-live="polite">{label}</span><Glyph name="chevron" size={14} />
      </button>
      {arrows && arrow('right', 'After', after)}
      {open && days && <DayCalendar key={`${days.from}-${days.to}`} {...days} onTake={onTake} onClose={close} />}
    </div>
  )
}
