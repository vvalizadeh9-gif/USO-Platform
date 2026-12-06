// The Activity list's data: the newest 30, "load more", and the live count of
// newer activities (UEP-43b). The list is only ever replaced by the person:
// a poll counts, it never moves a row under the pointer.
import { useCallback, useEffect, useRef, useState } from 'react'
import api from '../../../api/client'
import { POLL_MS } from './daybookModel'

const EMPTY = { items: [], latestKey: null, hasMore: false, loading: true, error: '', fresh: [] }

/**
 * @param params  the filters and the type (everything the feed is asked)
 * @param live    poll for newer activities (Day, today)
 */
export function useDaybookFeed(params, live) {
  const key = JSON.stringify(params)
  const [state, setState] = useState(EMPTY)
  const [pending, setPending] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const latest = useRef(null)
  const seen = useRef(new Set())

  const load = useCallback((markFresh) => {
    let live_ = true
    api.get('/kpi/daybook/feed', { params: JSON.parse(key) })
      .then((r) => {
        if (!live_) return
        const { items, latest_key: latestKey, has_more: hasMore } = r.data
        const fresh = markFresh ? items.filter((i) => !seen.current.has(i.key)).map((i) => i.key) : []
        seen.current = new Set(items.map((i) => i.key))
        latest.current = latestKey
        setPending(0)
        setState({ items, latestKey, hasMore, loading: false, error: '', fresh })
      })
      .catch((err) => live_ && setState({
        ...EMPTY, loading: false,
        error: typeof err?.response?.data?.detail === 'string' ? err.response.data.detail : 'Could not load activity.',
      }))
    return () => { live_ = false }
  }, [key])

  // A new question starts a new list.
  useEffect(() => {
    setState((s) => ({ ...EMPTY, items: s.items, loading: true }))
    setPending(0)
    return load(false)
  }, [load, attempt])

  // Count what is newer, every minute while the page is visible and when it
  // regains focus.
  useEffect(() => {
    if (!live) return undefined
    const check = () => {
      if (document.visibilityState !== 'visible' || !latest.current) return
      api.get('/kpi/daybook/feed/new', { params: { ...JSON.parse(key), since: latest.current } })
        .then((r) => setPending(r.data.count))
        .catch(() => {})
    }
    const timer = setInterval(check, POLL_MS)
    window.addEventListener('focus', check)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', check)
    }
  }, [live, key])

  const more = useCallback(() => {
    const last = state.items[state.items.length - 1]
    if (!last) return
    api.get('/kpi/daybook/feed', { params: { ...JSON.parse(key), before: last.key } })
      .then((r) => setState((s) => ({ ...s, items: [...s.items, ...r.data.items], hasMore: r.data.has_more })))
      .catch(() => {})
  }, [key, state.items])

  const show = useCallback(() => load(true), [load])
  const retry = useCallback(() => setAttempt((n) => n + 1), [])
  return { ...state, pending, more, show, retry }
}
