import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

const GAP = 6
const EDGE = 12

/**
 * @typedef {{ label: string, value?: string, share?: string, mark?: string, dim?: boolean }} TipRow  mark: a legend mark's name
 * @typedef {{ title?: string, rows: TipRow[], under?: boolean }} TipContent  under: below a wide mark, not beside it
 */

const TipContext = createContext(() => {})

/** A tooltip that follows the pointer stands this far from it. */
const POINTER_GAP = 12
const pointBox = (e) => {
  const { clientX: x, clientY: y } = e
  return { left: x - POINTER_GAP, right: x + POINTER_GAP, top: y }
}

/** One dark tooltip for every chart under it, for the mouse and for keyboard
 * focus; Escape puts it away. It repeats what the mark's own label says, so it is hidden from
 * screen readers. */
export function TipProvider({ children }) {
  const [tip, setTip] = useState(null)
  const show = useCallback((element, content) => setTip(element ? { rect: element.getBoundingClientRect?.() ?? element, content } : null), [])
  const open = tip !== null
  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => e.key === 'Escape' && setTip(null)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])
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
    const view = { width: window.innerWidth, height: window.innerHeight }
    if (content.under) {
      const below = rect.bottom + GAP + box.offsetHeight + EDGE < view.height
      box.style.left = `${Math.max(EDGE, Math.min(rect.left, view.width - box.offsetWidth - EDGE))}px`
      box.style.top = `${below ? rect.bottom + GAP : rect.top - box.offsetHeight - GAP}px`
      return
    }
    const fitsRight = rect.right + GAP + box.offsetWidth + EDGE < view.width
    const left = fitsRight ? rect.right + GAP : rect.left - box.offsetWidth - GAP
    const top = Math.min(rect.top + 16, view.height - box.offsetHeight - EDGE)
    box.style.left = `${Math.max(EDGE, left)}px`
    box.style.top = `${Math.max(EDGE, top)}px`
  }, [rect, content])
  return (
    <div ref={ref} className="ik-tip" aria-hidden="true">
      {content.title && <b>{content.title}</b>}
      {content.rows.map((row) => (
        <p key={row.label} className={row.dim ? 'is-dim' : undefined}>
          {row.mark && <i className={`ik-key is-${row.mark}`} />}
          {row.label}
          {row.value != null && <strong>{row.value}</strong>}
          {row.share && <span>{row.share}</span>}
        </p>
      ))}
    </div>
  )
}

/** Shows `content` beside an element or a box, and hides it with `null`, for a
 * chart with its own rules. @returns {(at: Element | object | null, content?: TipContent) => void} */
export const useShowTip = () => useContext(TipContext)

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

/** The same tooltip beside the pointer, for large shapes such as a map's.
 * @returns {(content: TipContent) => object} */
export function usePointTip() {
  const show = useContext(TipContext)
  return useMemo(() => (content) => ({
    onMouseMove: (e) => show(pointBox(e), content),
    onMouseLeave: () => show(null),
  }), [show])
}
