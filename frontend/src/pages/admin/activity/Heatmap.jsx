import { useEffect, useRef } from 'react'
import { fmtCount } from '../../../components/insights-kit/format'
import { useShowTip, useTip } from '../../../components/insights-kit/tip'
import { longDay, shamsiDayMonth, spanWords } from '../../../lib/dayWords'
import { dayToShamsi, weekdayOf } from '../../../lib/shamsi'
import { isQuiet, levelOf, sinceText } from './model'

const FRIDAY = 6
/** With more days than this the squares are thin, and only Saturdays are named. */
const WIDE = 34
const actionsText = (n) => `${fmtCount(n)} action${n === 1 ? '' : 's'}`

/**
 * One line for each person, one square for each day. The name is the button
 * of the keyboard; a square narrows the card beside it to one day.
 *
 * @param {{ rows: object[], groups: object[] | null, days: number[], quiet: number, who?: number, day: number | null,
 *   onPick: (who: number | null, day: number | null) => void }} props
 */
export default function Heatmap({ rows, groups, days, quiet, who, day, onPick }) {
  const box = useRef(null)
  const showTip = useShowTip()
  const tight = days.length > WIDE
  useEffect(() => { showTip(null) }, [showTip, days[0], days.length]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (who) box.current?.querySelector('.is-on')?.scrollIntoView?.({ block: 'nearest' }) }, [who])
  const parts = groups
    ? groups.map((group) => ({ ...group, rows: rows.filter((row) => row.group === group.value) })).filter((group) => group.rows.length)
    : [{ value: 'one', rows }]
  const line = (row) => <Person key={row.user_id} row={row} days={days} quiet={quiet} on={row.user_id === who} day={day} onPick={onPick} />
  return (
    <div ref={box} className={`us-rows${tight ? ' is-tight' : ''}`} style={{ '--n': days.length }} role="group" aria-label="People, scrolls">
      <div className="us-row is-head">
        <span>{spanWords(days[0], days.at(-1), shamsiDayMonth)}</span><span>Last in UEP</span>
        <div aria-hidden="true">{days.map((d, i) => <span key={d} className={weekdayOf(d) === FRIDAY ? 'is-fri' : undefined}>{(!tight || weekdayOf(d) === 0) && <DayNumber day={d} first={i === 0} />}</span>)}</div>
        <span>Days</span>
      </div>
      {parts.map((part) => (
        <section key={part.value}>
          {part.label && <h3>{part.label}<small>{part.rows.filter((row) => row.used).length} of {part.rows.length} used UEP</small></h3>}
          {part.rows.map(line)}
        </section>
      ))}
      {!rows.length && <p className="ax-none">No such name here.</p>}
    </div>
  )
}

function DayNumber({ day, first }) {
  const { day: date } = dayToShamsi(day)
  return first || date === 1 ? <b>{date}</b> : date
}

function Person({ row, days, quiet, on, day, onPick }) {
  const tip = useTip()
  const press = (d) => (on && day === d ? onPick(null, null) : onPick(row.user_id, d))
  return (
    <div className={`us-row${on ? ' is-on' : ''}`}>
      <button type="button" className="us-name" aria-pressed={on && day === null} title={row.name} onClick={() => press(null)}><span dir="auto">{row.name}</span></button>
      <small className={isQuiet(row, quiet) ? 'is-late' : undefined}>{sinceText(row)}</small>
      <div>
        {days.map((d, i) => {
          const level = levelOf(row.cells[i], row.signins[i])
          const says = level === 0 ? 'Not in UEP' : level === 'in' ? 'Only signed in' : actionsText(row.cells[i])
          return (
            <button key={d} type="button" tabIndex={-1} className={`is-${level}`} aria-pressed={on && day === d}
              aria-label={`${row.name}, ${longDay(d)}: ${says}`} onClick={() => press(d)}
              {...tip({ title: row.name, rows: [{ label: `${longDay(d)}, ${shamsiDayMonth(d)}` }, { label: says }] })} />
          )
        })}
      </div>
      <b>{row.used}</b>
    </div>
  )
}
