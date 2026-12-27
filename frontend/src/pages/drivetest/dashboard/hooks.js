// Hooks for the Drive Test dashboard (UEP-45).
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import api from '../../../api/client'
import { forget, keeper, peek } from '../../../lib/readMemory'

const reducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** Glide a list of numbers to new targets (ease-out cubic). No motion when
 * the reader asks for none, or in a test without animation frames. */
export function useTween(target, duration = 320) {
  const [current, setCurrent] = useState(target)
  const from = useRef(target)
  const key = target.join(',')
  useEffect(() => {
    const start = from.current
    const goal = key ? key.split(',').map(Number) : []
    if (reducedMotion() || typeof requestAnimationFrame !== 'function' || start.length !== goal.length) {
      from.current = goal
      setCurrent(goal)
      return undefined
    }
    let raf = 0
    const t0 = performance.now()
    const step = (t) => {
      // A frame stamp can precede t0: clamp at 0 so the first frame never overshoots backwards.
      const p = Math.max(0, Math.min(1, (t - t0) / duration))
      const e = 1 - (1 - p) ** 3
      const next = goal.map((v, i) => start[i] + (v - start[i]) * e)
      from.current = next
      setCurrent(next)
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [key, duration])
  return current
}

/** The element's size, kept current, for the SVG charts. */
export function useSize() {
  const ref = useRef(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    read()
    if (typeof ResizeObserver !== 'function') return undefined
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, size]
}

/** The state before the server has answered: the remembered figures, if any. */
function fromMemory(path, params, key, enabled) {
  const data = enabled ? peek(path, params) : undefined
  return data === undefined ? null : { data, error: null, loading: enabled, key }
}

/** GET a dashboard endpoint whenever its params change. `data` stays while the
 * next answer loads; `fresh` says it answers the params as they are now. A read
 * made before shows its last answer at once. `reload` asks again. */
export function useFetch(path, params, enabled = true) {
  const key = JSON.stringify(params)
  const [state, setState] = useState(
    () => fromMemory(path, params, key, enabled) ?? { data: null, error: null, loading: enabled, key: null },
  )
  const [attempt, setAttempt] = useState(0)
  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  useEffect(() => {
    if (!enabled) return undefined
    let live = true
    const asked = JSON.parse(key)
    const keep = keeper(path, asked)
    setState((s) => fromMemory(path, asked, key, true) ?? { ...s, loading: true, error: null })
    api
      .get(path, { params: asked, paramsSerializer: { indexes: null } })
      .then((res) => {
        keep(res.data)
        if (live) setState({ data: res.data, error: null, loading: false, key })
      })
      .catch((err) => {
        forget(path, asked)
        if (live) setState((s) => ({ ...s, error: err, loading: false }))
      })
    return () => {
      live = false
    }
  }, [path, key, enabled, attempt])
  return { ...state, fresh: state.data != null && state.key === key, reload }
}
