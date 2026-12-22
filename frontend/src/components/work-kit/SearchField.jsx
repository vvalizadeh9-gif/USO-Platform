import { useId, useRef } from 'react'
import Glyph from '../insights-kit/Glyph'

/** The search of a list. `hint` says what it looks through. */
export default function SearchField({ hint, value, onChange }) {
  const id = useId()
  const ref = useRef(null)
  return (
    <div className="wk-search">
      <Glyph name="search" size={18} />
      <label htmlFor={id} className="sr-only">{hint}</label>
      <input ref={ref} id={id} type="text" autoComplete="off" placeholder={hint} value={value} onChange={(e) => onChange(e.target.value)} />
      {value && (
        <button type="button" aria-label="Clear the search" onClick={() => { onChange(''); ref.current?.focus() }}><Glyph name="close" size={16} /></button>
      )}
    </div>
  )
}
