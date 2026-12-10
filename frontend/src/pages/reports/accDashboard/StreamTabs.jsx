import { useRef } from 'react'
import { STREAMS } from './model'

/** Fully accepted | ICT | CRA, the page header's inline segmented tabs
 * (UEP-47). Left and right arrow keys move between them. */
export default function StreamTabs({ value, onChange }) {
  const refs = useRef({})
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
    <div className="uep-ph-seg" role="tablist" aria-label="Acceptance streams" onKeyDown={onKey}>
      {STREAMS.map((s) => (
        <button key={s.key} ref={(el) => { refs.current[s.key] = el }} type="button" role="tab" className="uep-ph-seg-item"
          aria-selected={value === s.key} tabIndex={value === s.key ? 0 : -1} onClick={() => onChange(s.key)}>
          {s.label}
        </button>
      ))}
    </div>
  )
}
