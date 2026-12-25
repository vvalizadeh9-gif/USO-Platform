import { useCallback, useEffect, useRef, useState } from 'react'
import { ViewReadyContext } from './viewReady'

/** A view that never says it is ready is shown after this long anyway. */
const AT_MOST_MS = 4000

/**
 * For tabs that are separate pages inside: the view that is there stays on
 * screen until the next one has its data, so the page never goes blank between
 * two tabs. The next view loads out of sight and says when it is ready
 * (DtAppPage does).
 *
 * @param {{ id: string, children: React.ReactNode }} props  id: the chosen view.
 */
export default function KeepViews({ id, children }) {
  const [shown, setShown] = useState(id)
  const kept = useRef({ id, view: children })
  const isWaiting = id !== shown && kept.current.id !== id
  if (!isWaiting) kept.current = { id, view: children }
  const ready = useCallback(() => setShown(id), [id])
  useEffect(() => {
    if (id === shown) return undefined
    const timer = setTimeout(ready, AT_MOST_MS)
    return () => clearTimeout(timer)
  }, [id, shown, ready])
  // The same shape for both, or React would draw the kept view anew.
  const slot = (key, view, hidden, onReady) => (
    <div key={key} className={isWaiting && !hidden ? 'dta-keep is-old' : 'dta-keep'} hidden={hidden}>
      <ViewReadyContext.Provider value={onReady}>{view}</ViewReadyContext.Provider>
    </div>
  )
  return (
    <>
      {isWaiting && slot(kept.current.id, kept.current.view, false, null)}
      {slot(id, children, isWaiting, isWaiting ? ready : null)}
    </>
  )
}
