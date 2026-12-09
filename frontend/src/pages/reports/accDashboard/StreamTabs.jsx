import { useLayoutEffect, useRef, useState } from 'react'
import { STREAMS } from './model'

/** Fully accepted | ICT | CRA as a segmented control whose highlight slides
 * between tabs. Left and right arrow keys move between them. */
export default function StreamTabs({ value, onChange }) {
  const refs = useRef({})
  const [ind, setInd] = useState({ left: 3, width: 0 })
  useLayoutEffect(() => {
    const el = refs.current[value]
    if (el) setInd({ left: el.offsetLeft, width: el.offsetWidth })
  }, [value])
  const onKey = (e) => {
    const i = STREAMS.findIndex((s) => s.key === value)
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!d) return
    e.preventDefault()
    e.stopPropagation()
    const next = STREAMS[(i + d + STREAMS.length) % STREAMS.length].key
    onChange(next)
    refs.current[next]?.focus()
  }
  return (
    <div className="tabs" role="tablist" aria-label="Acceptance streams" onKeyDown={onKey}>
      <span className="ind" style={{ left: ind.left, width: ind.width }} aria-hidden="true" />
      {STREAMS.map((s) => (
        <button key={s.key} ref={(el) => { refs.current[s.key] = el }} role="tab" aria-selected={value === s.key}
          tabIndex={value === s.key ? 0 : -1} onClick={() => onChange(s.key)}>
          {s.label}
        </button>
      ))}
    </div>
  )
}
