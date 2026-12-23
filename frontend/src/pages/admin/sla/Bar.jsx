import { useRef } from 'react'
import { MAX_DAYS, Stepper } from '../kit/parts'

const within = (days) => Math.max(1, Math.min(MAX_DAYS, days))
const LATE_ON_LINE = .8
const pc = (share) => `${share * 100}%`

/** One limit as a bar that can be dragged longer or shorter. `scale` is the
 * days the whole lane stands for; it is held still while a bar is dragged. */
export default function Bar({ row, scale, was, hot, onHot, onChange, onHold, disabled, children }) {
  const track = useRef(null)
  const drag = useRef(null)
  const still = disabled || row.copy
  const move = (e) => {
    if (!drag.current) return
    const days = within(Math.round(drag.current.days + ((e.clientX - drag.current.x) / track.current.getBoundingClientRect().width) * scale))
    if (days !== row.days) onChange(days)
  }
  const stop = () => { drag.current = null; onHold(null) }
  const key = (e) => {
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]
    if (step) { e.preventDefault(); onChange(within(row.days + step)) }
  }
  const from = row.from ?? 0
  const end = from + row.days
  const tone = [(row.lane === 'extra' || row.lane === 'watch') && 'is-side', was !== row.days && 'is-changed'].filter(Boolean).join(' ')
  return (
    <li className={`adm-bar-row${hot ? ' is-hot' : ''}`} onPointerEnter={() => onHot(row.id)} onPointerLeave={() => onHot(null)}>
      <span><b>{row.name}</b><small>{row.who}</small></span>
      <div className="adm-lane" ref={track} style={{ '--weeks': scale / 7 }}>
        <i className={tone} style={{ left: pc(from / scale), width: pc(row.days / scale) }}>
          {!still && (
            <button type="button" role="slider" aria-label={`${row.name}, days`} aria-valuemin={1} aria-valuemax={MAX_DAYS} aria-valuenow={row.days} title="Drag to change" onKeyDown={key}
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, days: row.days }; onHold(scale) }} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} />
          )}
        </i>
        {row.from !== undefined && <em style={end / scale > LATE_ON_LINE ? { right: pc(1 - from / scale) } : { left: pc(end / scale) }}>day {from} to {end}</em>}
      </div>
      {row.copy ? <span className="adm-hint adm-same">Same limit</span> : <Stepper label={row.name} value={row.days} was={was} onChange={onChange} disabled={disabled} />}
      {children}
    </li>
  )
}
