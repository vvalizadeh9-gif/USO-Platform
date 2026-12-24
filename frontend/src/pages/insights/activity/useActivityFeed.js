// The activity list's data: the newest 30, "Show more", and the live count of
// newer activities (UEP-43b). The list is only ever replaced by the person:
// a poll counts, it never moves a row under the pointer.
import { useCallback, useEffect, useRef, useState } from 'react'
import { BACKGROUND_HEADERS } from '../../../lib/session'
import api from '../../../api/client'
import { POLL_MS } from './model'

const EMPTY = { data: null, loading: true, error: false, failure: null, fresh: new Set() }
const ask = (path, params, config) => api.get(path, { params, ...config }).then((r) => r.data)

/**
 * @param params  the period and the filter (everything the list is asked)
 * @param live    count newer activities: the period holds today
 */
export function useActivityFeed(params, live) {
  const key = JSON.stringify(params)
  const [state, setState] = useState(EMPTY)
  const [pending, setPending] = useState(0)
  const data = useRef(null)
  /** Only the answer to the newest question is shown. */
  const question = useRef(0)

  const put = useCallback((next, rest) => {
    data.current = next
    setState((s) => ({ ...s, data: next, loading: false, error: false, ...rest }))
  }, [])

  const load = useCallback(async (known) => {
    const mine = ++question.current
    setState((s) => ({ ...s, loading: true, error: false }))
    try {
      const next = await ask('/kpi/daybook/feed', JSON.parse(key))
      if (mine !== question.current) return
      setPending(0)
      put(next, { fresh: new Set(known && next.items.map((i) => i.key).filter((k) => !known.has(k))) })
    } catch (failure) {
      if (mine === question.current) setState((s) => ({ ...s, loading: false, error: true, failure }))
    }
  }, [key, put])

  // A new question starts a new list.
  useEffect(() => {
    setPending(0)
    load()
    return () => { question.current += 1 }
  }, [load])

  // Count what is newer, every minute while the page is visible and when it
  // regains focus.
  useEffect(() => {
    if (!live) return undefined
    const check = (config) => {
      if (document.visibilityState !== 'visible' || !data.current) return
      const mine = question.current
      ask('/kpi/daybook/feed/new', { ...JSON.parse(key), since: data.current.latest_key }, config)
        .then(({ count }) => mine === question.current && setPending(count))
        .catch(() => {})
    }
    // The timer's own reads must not keep an unattended session alive.
    const timer = setInterval(() => check({ headers: BACKGROUND_HEADERS }), POLL_MS)
    const back = () => check()
    window.addEventListener('focus', back)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', back)
    }
  }, [live, key])

  const more = useCallback(() => {
    const mine = question.current
    const { items } = data.current
    return ask('/kpi/daybook/feed', { ...JSON.parse(key), before: items.at(-1).key })
      .then((next) => mine === question.current
        && put({ ...data.current, items: [...items, ...next.items], has_more: next.has_more }))
      .catch(() => {})
  }, [key, put])

  /** Bring in what is new, and mark it. */
  const refresh = useCallback(() => load(data.current && new Set(data.current.items.map((i) => i.key))), [load])
  return { ...state, pending, more, refresh }
}
