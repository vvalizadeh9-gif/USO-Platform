import { useLayoutEffect, useRef } from 'react'
import { move } from './motion'

/** A part that follows from a choice: it opens to its height once, when it
 * appears (UEP-83). */
export default function Reveal({ children }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    move(ref.current, [{ height: 0, opacity: 0 }, { height: `${ref.current.offsetHeight}px`, opacity: 1 }], 260)
  }, [])
  return <div ref={ref} className="dta-reveal">{children}</div>
}
