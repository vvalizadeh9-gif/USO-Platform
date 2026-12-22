import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

const GAP = 6
const EDGE = 12

/**
 * @typedef {{ label: string, value?: string, mark?: string }} TipRow  mark: a legend mark's name
 * @typedef {{ title: string, rows: TipRow[], under?: boolean }} TipContent  under: below a wide mark, not beside it
 */

const TipContext = createContext(() => {})

/** One dark tooltip for every chart under it, for the mouse and for keyboard
 * focus. It repeats what the mark's own label says, so it is hidden from
 * screen readers. */
export function TipProvider({ children }) {
  const [tip, setTip] = useState(null)
  const show = useCallback((element, content) => setTip(element ? { rect: element.getBoundingClientRect(), content } : null), [])
  return (
    <TipContext.Provider value={show}>
      {children}
      {tip && createPortal(<Tip {...tip} />, document.body)}
    </TipContext.Provider>
  )
}

function Tip({ rect, content }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const box = ref.current
    if (content.under) {
      const below = rect.bottom + GAP + box.offsetHeight + EDGE < window.innerHeight
      box.style.left = `${Math.max(EDGE, Math.min(rect.left, window.innerWidth - box.offsetWidth - EDGE))}px`
      box.style.top = `${below ? rect.bottom + GAP : rect.top - box.offsetHeight - GAP}px`
      return
    }
    const fitsRight = rect.right + GAP + box.offsetWidth + EDGE < window.innerWidth
    const left = fitsRight ? rect.right + GAP : rect.left - box.offsetWidth - GAP
    const top = Math.min(rect.top + 16, window.innerHeight - box.offsetHeight - EDGE)
    box.style.left = `${Math.max(EDGE, left)}px`
    box.style.top = `${Math.max(EDGE, top)}px`
  }, [rect, content])
  return (
    <div ref={ref} className="ik-tip" aria-hidden="true">
      <b>{content.title}</b>
      {content.rows.map((row) => (
        <p key={row.label}>
          {row.mark && <i className={`ik-key is-${row.mark}`} />}
          {row.label}
          {row.value != null && <strong>{row.value}</strong>}
        </p>
      ))}
    </div>
  )
}

/** Handlers that show `content` beside the element they are put on.
 * @returns {(content: TipContent) => object} */
export function useTip() {
  const show = useContext(TipContext)
  return useMemo(() => (content) => ({
    onMouseEnter: (e) => show(e.currentTarget, content),
    onMouseLeave: () => show(null),
    onFocus: (e) => { if (e.currentTarget.matches(':focus-visible')) show(e.currentTarget, content) },
    onBlur: () => show(null),
  }), [show])
}
