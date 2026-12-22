import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import AskDialog from './AskDialog'

/** The address of a link pressed to leave this page inside the app, or null. */
function appTarget(e) {
  if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return null
  const link = e.target.closest?.('a[href]')
  if (!link || link.target === '_blank' || link.origin !== window.location.origin) return null
  return link.pathname + link.search + link.hash
}

/**
 * Typed work is never lost without a question (UEP-82). `leave(run)` runs at
 * once when nothing is typed, and asks first when `isDirty()`. Links of the
 * app ask too, and closing the tab gets the browser's own question.
 *
 * @param {() => boolean} isDirty
 * @param {{ title: string }} words
 * @returns {{ leave: (run: () => void) => void, dialog: React.ReactNode }}
 */
export function useLeaveGuard(isDirty, { title }) {
  const navigate = useNavigate()
  const [pending, setPending] = useState(null)
  const dirtyRef = useRef(isDirty)
  dirtyRef.current = isDirty

  const leave = useCallback((run) => {
    if (dirtyRef.current()) setPending({ run })
    else run()
  }, [])

  useEffect(() => {
    const onUnload = (e) => { if (dirtyRef.current()) { e.preventDefault(); e.returnValue = '' } }
    const onClick = (e) => {
      const to = dirtyRef.current() && appTarget(e)
      if (!to) return
      e.preventDefault()
      e.stopPropagation()
      setPending({ run: () => navigate(to) })
    }
    window.addEventListener('beforeunload', onUnload)
    document.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('beforeunload', onUnload)
      document.removeEventListener('click', onClick, true)
    }
  }, [navigate])

  const dialog = pending && (
    <AskDialog title={title} text="What you filled in is not saved yet." yes="Leave without saving"
      onNo={() => setPending(null)} onYes={() => { setPending(null); pending.run() }} />
  )
  return { leave, dialog }
}
