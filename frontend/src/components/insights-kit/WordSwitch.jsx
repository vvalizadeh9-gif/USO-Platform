import { useLayoutEffect, useRef } from 'react'

/** Puts the ink pill under the chosen word; the stylesheet slides it there. */
function useSlidingPill(on, value) {
  const pillRef = useRef(null)
  useLayoutEffect(() => {
    const pill = pillRef.current
    if (!on || !pill) return
    const chosen = pill.parentElement.querySelector("[aria-pressed='true']")
    pill.style.width = `${chosen?.offsetWidth ?? 0}px`
    pill.style.transform = `translateX(${chosen?.offsetLeft ?? 0}px)`
  }, [on, value])
  return pillRef
}

/** A few choices, all shown as words; the chosen one is a solid ink pill.
 * `small` is the size inside a card; with `sliding` the pill moves from the
 * old choice to the new one. */
export default function WordSwitch({ label, options, value, onChange, small = false, sliding = false }) {
  const pillRef = useSlidingPill(sliding, value)
  return (
    <div className={`ik-words${small ? ' is-small' : ''}${sliding ? ' is-sliding' : ''}`} role="group" aria-label={label}>
      {sliding && <i ref={pillRef} aria-hidden="true" />}
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  )
}
