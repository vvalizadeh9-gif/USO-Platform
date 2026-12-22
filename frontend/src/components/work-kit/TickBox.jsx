import { useEffect, useRef } from 'react'

/** A tick box, with the dash of "some of them". A press on it is not a press
 * on the row around it. */
export default function TickBox({ label, checked, some = false, onChange }) {
  const ref = useRef(null)
  useEffect(() => { ref.current.indeterminate = some }, [some])
  return (
    <input ref={ref} type="checkbox" className="wk-box" aria-label={label} checked={checked}
      onChange={onChange} onClick={(e) => e.stopPropagation()} />
  )
}
