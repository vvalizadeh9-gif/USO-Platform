import { startTransition, useLayoutEffect, useRef, useState } from 'react'
import { Router, UNSAFE_createBrowserHistory as createBrowserHistory } from 'react-router-dom'
import { canTurn, turnPage } from './pageTurn'

/**
 * React Router's `BrowserRouter`, with one addition: a change of page is drawn
 * inside a view transition (see ./pageTurn). The router's own version of that
 * needs its data router, which UEP does not use; the history it is built on is
 * exported as UNSAFE_, so SmoothRouter.test.jsx holds it to what we rely on.
 */
export default function SmoothRouter({ children }) {
  const [history] = useState(() => createBrowserHistory({ v5Compat: true }))
  const [state, setState] = useState(() => ({ action: history.action, location: history.location }))
  const path = useRef(history.location.pathname)
  const drawn = useRef(null)

  useLayoutEffect(() => {
    drawn.current?.()
    drawn.current = null
  }, [state])

  useLayoutEffect(() => history.listen((next) => {
    const from = path.current
    path.current = next.location.pathname
    // In a transition, so a page whose file is still loading keeps the old one up.
    const apply = () => startTransition(() => setState({ action: next.action, location: next.location }))
    if (!canTurn(from, path.current)) {
      apply()
      return
    }
    turnPage(() => new Promise((resolve) => {
      drawn.current = resolve
      apply()
    }))
  }), [history])

  return (
    <Router location={state.location} navigationType={state.action} navigator={history}>
      {children}
    </Router>
  )
}
