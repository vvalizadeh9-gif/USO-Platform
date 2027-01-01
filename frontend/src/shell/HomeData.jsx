import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import api from '../api/client'
import { useAuth } from '../context/AuthContext'
import { DATA_CHANGED_EVENT } from '../lib/dataChanged'
import { hasHome } from '../lib/roles'
import { BACKGROUND_HEADERS } from '../lib/session'
import { queueCounts, queueLate } from './appRegistry'

/**
 * GET /me/home, read once for the whole shell. Home, the Apps panel, the app
 * rails, the launcher and the notification badge all read this one response,
 * so a count is the same number on every surface (UEP-02 §3.6). Re-read after
 * any write anywhere in the app and on a light interval; the server caches it
 * per user for a few seconds and empties that cache on every commit.
 */
const REFRESH_MS = 60000
// Asked by the sign-in page while its curtain is up; used once, and only by the
// same person within a few seconds.
const PRIMED_MS = 10000
let primed = null

// eslint-disable-next-line react-refresh/only-export-components
export function primeHome(userId) {
  const held = { userId, at: Date.now(), data: null }
  held.answer = api.get('/me/home')
  held.answer.then((r) => { held.data = r.data }, () => {})
  primed = held
}

const primedFor = (userId) => (primed && primed.userId === userId && Date.now() - primed.at < PRIMED_MS ? primed : null)

const HomeDataContext = createContext({ data: null, error: null, readAt: null, counts: {}, late: {}, reload: () => {}, enabled: false })

export function HomeDataProvider({ children }) {
  const { user, mustChangePassword } = useAuth()
  const enabled = Boolean(user) && !mustChangePassword && hasHome(user?.role?.name)
  const [data, setData] = useState(() => primedFor(user?.id)?.data ?? null)
  const [error, setError] = useState(null)
  const [readAt, setReadAt] = useState(null)

  // `background` for the timer: a refresh nobody asked for must not keep an
  // unattended session alive (lib/session.js).
  const reload = useCallback((background = false) => {
    if (!enabled) return Promise.resolve()
    const held = background === true ? null : primedFor(user?.id)
    primed = null
    return (held?.answer ?? api.get('/me/home', background === true ? { headers: BACKGROUND_HEADERS } : undefined))
      .then((r) => {
        setData(r.data)
        setReadAt(Date.now())
        setError(null)
      })
      .catch((e) => setError(e?.response?.status === 403 ? 'forbidden' : 'failed'))
  }, [enabled, user?.id])

  useEffect(() => {
    if (!enabled) return undefined
    let pending = null
    const onChange = () => {
      clearTimeout(pending)
      pending = setTimeout(reload, 300)
    }
    reload()
    // A tab nobody is looking at asks for nothing; it catches up when shown.
    let missed = false
    const id = setInterval(() => {
      missed = document.visibilityState !== 'visible'
      if (!missed) reload(true)
    }, REFRESH_MS)
    const onShown = () => {
      if (!missed || document.visibilityState !== 'visible') return
      missed = false
      reload()
    }
    document.addEventListener('visibilitychange', onShown)
    window.addEventListener(DATA_CHANGED_EVENT, onChange)
    return () => {
      clearInterval(id)
      clearTimeout(pending)
      document.removeEventListener('visibilitychange', onShown)
      window.removeEventListener(DATA_CHANGED_EVENT, onChange)
    }
  }, [enabled, reload])

  const value = useMemo(
    () => ({ data, error, readAt, counts: queueCounts(data), late: queueLate(data), reload, enabled }),
    [data, error, readAt, reload, enabled],
  )
  return <HomeDataContext.Provider value={value}>{children}</HomeDataContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export const useHomeData = () => useContext(HomeDataContext)
