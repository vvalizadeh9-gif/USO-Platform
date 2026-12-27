import { useEffect, useRef, useState } from 'react'
import Glyph from './Glyph'

/** Letters typed within this time make one word. */
const WORD_MS = 700

const clamp = (i, count) => Math.max(0, Math.min(count - 1, i))

/** Type-ahead: letters typed quickly together find a name. */
function useTypeAhead(options) {
  const word = useRef('')
  const timer = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])
  return (letter) => {
    clearTimeout(timer.current)
    word.current += letter.toLowerCase()
    timer.current = setTimeout(() => { word.current = '' }, WORD_MS)
    return options.findIndex((o) => o.label.toLowerCase().startsWith(word.current))
  }
}

/** The open list of a SelectField or a PickField: one name per line, an
 * optional `hint` at its end, and the keyboard of the ARIA listbox pattern. */
export default function OptionList({ id, label, options, chosen, onTake, onClose }) {
  const [at, setAt] = useState(Math.max(0, chosen))
  const listRef = useRef(null)
  // The list follows the keyboard only, so it never moves under the mouse.
  const byKey = useRef(true)
  const find = useTypeAhead(options)
  useEffect(() => { listRef.current?.focus({ preventScroll: true }) }, [])
  useEffect(() => {
    if (byKey.current) listRef.current?.children[at]?.scrollIntoView?.({ block: 'nearest' })
  }, [at])

  const point = (i, key) => {
    byKey.current = key
    setAt(clamp(i, options.length))
  }
  const onKeyDown = (e) => {
    const moves = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: options.length - 1 }
    if (e.key in moves) point(moves[e.key], true)
    else if (e.key === 'Enter' || e.key === ' ') onTake(at)
    else if (e.key === 'Escape') onClose(true)
    else if (e.key === 'Tab') { onClose(true); return } // focus goes on from the field
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
      const i = find(e.key)
      if (i >= 0) point(i, true)
    } else return
    e.preventDefault()
    e.stopPropagation()
  }

  return (
    <ul ref={listRef} role="listbox" id={`${id}-list`} tabIndex={0} aria-label={label}
      aria-activedescendant={`${id}-${at}`} onKeyDown={onKeyDown}>
      {options.map((o, i) => (
        <li key={o.value} id={`${id}-${i}`} role="option" aria-selected={i === chosen} className={i === at ? 'is-at' : undefined}
          onClick={() => onTake(i)} onMouseMove={() => i !== at && point(i, false)}>
          <b>{o.label}</b>
          {o.hint && <small>{o.hint}</small>}
          {i === chosen && <Glyph name="tick" size={14} />}
        </li>
      ))}
    </ul>
  )
}
