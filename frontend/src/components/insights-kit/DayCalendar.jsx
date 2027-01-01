import { useEffect, useRef, useState } from 'react'
import { dayMonth, shamsiDayMonth } from '../../lib/dayWords'
import { SHAMSI_MONTHS_EN, dayToIso, dayToShamsi, shamsiMonthLength, shamsiToDay, weekdayOf } from '../../lib/shamsi'
import Glyph from './Glyph'

const WEEK = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri']

/** The quick choices, without those the limits rule out. */
function quickOf({ first, today, most, all }) {
  const { year, month } = dayToShamsi(today)
  const start = shamsiToDay(year, month, 1)
  const before = dayToShamsi(start - 1)
  const list = [
    ['Today', today, today], ['Yesterday', today - 1, today - 1], ['Last 7 days', today - 6, today], ['Last 30 days', today - 29, today],
    ['This month', start, today], ['Last month', shamsiToDay(before.year, before.month, 1), start - 1],
  ]
  if (all) list.push([all, first, today])
  return list.map(([name, from, to]) => [name, Math.max(first, from), to]).filter(([, from, to]) => from <= to && to - from < most)
}

/**
 * Any days: a quick choice, or press the first day and the last one. Shamsi
 * months, with the Gregorian date small in every day.
 *
 * @param {{ from: number, to: number, first: number, today: number, most?: number, all?: string,
 *   onTake: (from: number, to: number) => void, onClose: () => void }} props
 *   first, today: the days there are; most: how many may be taken; all: the
 *   name of the choice that takes every day.
 */
export default function DayCalendar({ from, to, first, today, most = Infinity, all, onTake, onClose }) {
  // Until a day is pressed it follows the page, whose days may still be on their way.
  const [chosen, setRange] = useState(null)
  const range = chosen ?? [from, to]
  const [half, setHalf] = useState(false)
  const [near, setNear] = useState(null)
  const [at, setAt] = useState(() => dayToShamsi(to))
  const box = useRef(null)

  useEffect(() => { box.current.focus() }, [])
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    const onDown = (e) => !box.current?.parentElement.contains(e.target) && onClose()
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  const start = shamsiToDay(at.year, at.month, 1)
  const days = shamsiMonthLength(at.year, at.month)
  const press = (day) => {
    setRange(half ? [Math.min(range[0], day), Math.max(range[0], day)] : [day, day])
    setHalf(!half)
    setNear(null)
  }
  const [a, b] = half && near !== null ? [Math.min(range[0], near), Math.max(range[0], near)] : range
  const count = b - a + 1
  const many = count > most
  return (
    <div ref={box} className="ax-cal" role="dialog" aria-label="Choose days" tabIndex={-1}>
      <div className="ax-quick">
        {quickOf({ first, today, most, all }).map(([name, x, y]) => (
          <button key={name} type="button" aria-pressed={!half && range[0] === x && range[1] === y} onClick={() => onTake(x, y)}>{name}</button>
        ))}
      </div>
      <div className="ax-month">
        <div className="ax-turn">
          <button type="button" aria-label="Month before" disabled={start <= first} onClick={() => setAt(dayToShamsi(start - 1))}><Glyph name="left" size={16} /></button>
          <b aria-live="polite">{SHAMSI_MONTHS_EN[at.month - 1]} {at.year}<small>{dayMonth(start)} to {dayMonth(start + days - 1)}</small></b>
          <button type="button" aria-label="Month after" disabled={start + days > today} onClick={() => setAt(dayToShamsi(start + days))}><Glyph name="right" size={16} /></button>
        </div>
        <div className="ax-days" onMouseLeave={() => setNear(null)}>
          {WEEK.map((name) => <span key={name}>{name}</span>)}
          {Array.from({ length: days }, (_, i) => {
            const day = start + i
            const look = [day === a && 'is-a', day === b && 'is-b', day === today && 'is-now'].filter(Boolean).join(' ')
            return (
              <button key={day} type="button" className={look} style={i ? undefined : { gridColumnStart: weekdayOf(day) + 1 }} disabled={day < first || day > today}
                aria-pressed={day >= a && day <= b} aria-label={`${shamsiDayMonth(day)}, ${dayMonth(day)}`}
                onMouseEnter={() => half && setNear(day)} onClick={() => press(day)}>{i + 1}<small>{Number(dayToIso(day).slice(8))}</small></button>
            )
          })}
        </div>
        <footer>
          <span aria-live="polite">{half ? 'Now press the last day' : many ? `At most ${most} days` : <><b>{shamsiDayMonth(a)}{count > 1 && ` to ${shamsiDayMonth(b)}`}</b>{count} {count === 1 ? 'day' : 'days'}</>}</span>
          <button type="button" className="ik-main-button" disabled={many} onClick={() => onTake(a, b)}>Show</button>
        </footer>
      </div>
    </div>
  )
}
