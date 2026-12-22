import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import Glyph from '../insights-kit/Glyph'
import { slideIn } from './motion'
import { SHAMSI_MONTHS_EN, addShamsiMonths, dayToShamsi, formatShamsiInput, shamsiMonthLength, shamsiToDay, weekdayOf } from '../../lib/shamsi'

const WEEK = ['Sa', 'Su', 'Mo', 'Tu', 'We', 'Th', 'Fr']
const DAY_KEYS = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
const MONTH_KEYS = { PageUp: -1, PageDown: 1 }

const monthStart = (day) => {
  const { year, month } = dayToShamsi(day)
  return shamsiToDay(year, month, 1)
}

function MonthStep({ way, off, onStep }) {
  const label = way < 0 ? 'Month before' : 'Month after'
  return (
    <button type="button" aria-label={label} title={label} disabled={off} onClick={() => onStep(way)}>
      <Glyph name={way < 0 ? 'left' : 'right'} size={18} />
    </button>
  )
}

/**
 * One Shamsi month, its weeks from Saturday (UEP-83). Keyboard: arrows, Page
 * Up and Page Down for months, with Shift for years, Enter to take the day.
 * Always six weeks high, so nothing jumps between months.
 *
 * @param {{ day: number, chosen: number | null, today: number, onTake: (day: number) => void }} props
 *   All days are day numbers (lib/shamsi.js). `day` is where it opens.
 */
export default function ShamsiCalendar({ day: start, chosen, today, onTake }) {
  const [day, setDay] = useState(start)
  const daysRef = useRef(null)
  const focusDay = useRef(true)
  const first = monthStart(day)
  const { year, month } = dayToShamsi(first)
  const lastFirst = useRef(first)

  useLayoutEffect(() => {
    if (lastFirst.current === first) return
    slideIn(daysRef.current, { x: first > lastFirst.current ? 12 : -12 }, 240)
    lastFirst.current = first
  }, [first])
  useEffect(() => {
    if (focusDay.current) daysRef.current?.querySelector('[tabindex="0"]')?.focus({ preventScroll: true })
    focusDay.current = false
  }, [day])

  const show = (next, focus) => {
    focusDay.current = focus
    setDay(Math.min(next, today))
  }
  const onKeyDown = (e) => {
    const months = MONTH_KEYS[e.key] * (e.shiftKey ? 12 : 1)
    const next = e.key in DAY_KEYS ? day + DAY_KEYS[e.key] : months ? addShamsiMonths(day, months) : null
    if (next === null) return
    e.preventDefault()
    show(next, true)
  }

  return (
    <>
      <div className="wk-cal-top">
        <MonthStep way={-1} onStep={(way) => show(addShamsiMonths(day, way), false)} />
        <b aria-live="polite">{SHAMSI_MONTHS_EN[month - 1]} {year}</b>
        <MonthStep way={1} off={addShamsiMonths(first, 1) > today} onStep={(way) => show(addShamsiMonths(day, way), false)} />
      </div>
      <div className="wk-cal-week" aria-hidden="true">{WEEK.map((name) => <span key={name}>{name}</span>)}</div>
      <div ref={daysRef} className="wk-cal-days" onKeyDown={onKeyDown}>
        {Array.from({ length: shamsiMonthLength(year, month) }, (_, i) => {
          const at = first + i
          return (
            <button key={at} type="button" style={i ? undefined : { gridColumnStart: weekdayOf(first) + 1 }}
              tabIndex={at === day ? 0 : -1} disabled={at > today} aria-pressed={at === chosen}
              aria-current={at === today ? 'date' : undefined} aria-label={`${i + 1} ${SHAMSI_MONTHS_EN[month - 1]} ${year}`}
              onClick={() => onTake(at)}>
              {i + 1}
            </button>
          )
        })}
      </div>
      <button type="button" className="wk-cal-today" onClick={() => onTake(today)}>Today, {formatShamsiInput(today)}</button>
    </>
  )
}
