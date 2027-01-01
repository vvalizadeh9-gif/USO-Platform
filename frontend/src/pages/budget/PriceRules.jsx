import { useEffect, useRef, useState } from 'react'
import Glyph from '../../components/insights-kit/Glyph'
import { DATES, MOVED } from './model'

const SETS = [['date', 'Which price counts', DATES], ['moved', 'Sites that move to the next year', MOVED]]
/** The two rules of the price in one place: they are set once, not every day. */
export default function PriceRules({ date, moved, onDate, onMoved }) {
  const [open, setOpen] = useState(false), box = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const shut = (e) => { if (e.key === 'Escape' || (e.type === 'pointerdown' && !box.current?.contains(e.target))) setOpen(false) }
    document.addEventListener('pointerdown', shut); document.addEventListener('keydown', shut)
    return () => { document.removeEventListener('pointerdown', shut); document.removeEventListener('keydown', shut) }
  }, [open])
  const now = { date, moved }, set = { date: onDate, moved: onMoved }, changed = date !== 'onair' || moved !== 'new'
  return (
    <div ref={box} className={`ik-select${changed ? ' is-set' : ''}`}>
      <button type="button" className="ik-field" aria-expanded={open} onClick={() => setOpen(!open)}><span>Price rules{changed && ' changed'}</span><Glyph name="chevron" size={14} /></button>
      {open && (
        <div className="bu-rules">
          {SETS.map(([key, name, options]) => (
            <fieldset key={key}><legend>{name}</legend>
              {options.map((o) => <label key={o.value}><input type="radio" name={`rule-${key}`} checked={now[key] === o.value} onChange={() => set[key](o.value)} />{o.label}</label>)}
            </fieldset>
          ))}
        </div>
      )}
    </div>
  )
}
