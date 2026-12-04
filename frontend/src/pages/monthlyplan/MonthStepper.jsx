import { useEffect, useRef, useState } from 'react'
import { MonthText } from '../../components/DateText'
import Icon from '../../components/Icon'
import { toPersianDigits } from '../../lib/persianDigits'
import { FIRST_SHAMSI_YEAR, LAST_SHAMSI_YEAR, SHAMSI_MONTHS, nextPeriod, previousPeriod } from '../../lib/shamsi'

const inRange = (p) => p.year >= FIRST_SHAMSI_YEAR && p.year <= LAST_SHAMSI_YEAR

function StepButton({ label, icon, target, onGo }) {
  const ok = Boolean(target && inRange(target))
  return (
    <button type="button" className="cp-step" aria-label={label} disabled={!ok} onClick={() => onGo(target)}>
      <Icon name={icon} size={16} />
    </button>
  )
}

/** Any month, one year at a time: the way to a month that closed long ago. */
function MonthList({ period, onPick }) {
  const [year, setYear] = useState(period?.year ?? FIRST_SHAMSI_YEAR)
  const first = useRef(null)
  useEffect(() => { first.current?.focus() }, [])
  return (
    <div className="cp-months" role="dialog" aria-label="Choose a month">
      <div className="cp-months-year">
        <StepButton label="Previous year" icon="chevron--left" target={{ year: year - 1 }} onGo={(p) => setYear(p.year)} />
        <b className="cp-fa" aria-live="polite">{toPersianDigits(year)}</b>
        <StepButton label="Next year" icon="chevron--right" target={{ year: year + 1 }} onGo={(p) => setYear(p.year)} />
      </div>
      <div className="cp-months-grid" dir="rtl">
        {SHAMSI_MONTHS.map((name, i) => {
          const picked = period?.year === year && period?.month === i + 1
          const focusHere = period ? period.month === i + 1 : i === 0
          return (
            <button key={name} type="button" lang="fa" className="cp-month cp-fa" ref={focusHere ? first : undefined}
              aria-pressed={picked} onClick={() => onPick({ year, month: i + 1 })}>
              {name}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** ‹ دی ۱۴۰۵ ›: the month before and after, and a list to jump by. */
export default function MonthStepper({ period, onChange }) {
  const [open, setOpen] = useState(false)
  const wrap = useRef(null)
  const trigger = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => { if (!wrap.current?.contains(e.target)) setOpen(false) }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [open])

  const close = () => { setOpen(false); trigger.current?.focus() }
  const onKeyDown = (e) => {
    if (e.key !== 'Escape' || !open) return
    e.stopPropagation()
    close()
  }

  return (
    <div className="cp-stepper" ref={wrap} onKeyDown={onKeyDown}>
      <StepButton label="Previous month" icon="chevron--left" target={period && previousPeriod(period.year, period.month)} onGo={onChange} />
      <button type="button" ref={trigger} className="cp-step-label" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>
        {period ? <MonthText year={period.year} month={period.month} /> : 'Pick a month'}
        <span className="sr-only">, choose a month</span>
      </button>
      <StepButton label="Next month" icon="chevron--right" target={period && nextPeriod(period.year, period.month)} onGo={onChange} />
      {open && <MonthList period={period} onPick={(p) => { onChange(p); close() }} />}
    </div>
  )
}
