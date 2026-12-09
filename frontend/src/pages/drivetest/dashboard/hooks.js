// Hooks for the Drive Test dashboard (UEP-45).
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import api from '../../../api/client'
import { scopeParams } from './model'

const reducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** Glide a list of numbers to new targets (ease-out cubic). No motion when
 * the reader asks for none, or in a test without animation frames. */
export function useTween(target, duration = 500) {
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

const THEME_KEY = 'uep-theme-dt'
const hostTheme = () =>
  window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
const readStored = () => {
  try {
    return localStorage.getItem(THEME_KEY)
  } catch {
    return null
  }
}

/** Light or dark through explicit body classes. Follows the host until the
 * reader picks one, then remembers the pick. */
export function useTheme() {
  const [theme, setTheme] = useState(() => readStored() || hostTheme())
  useLayoutEffect(() => {
    const body = document.body
    body.classList.toggle('dark', theme === 'dark')
    body.classList.toggle('light', theme !== 'dark')
    return () => body.classList.remove('dark', 'light')
  }, [theme])
  const toggle = useCallback(() => {
    setTheme((t) => {
      const next = t === 'dark' ? 'light' : 'dark'
      try {
        localStorage.setItem(THEME_KEY, next)
      } catch {
        // Storage blocked: the choice lasts for this visit.
      }
      return next
    })
  }, [])
  return [theme, toggle]
}

/** GET a dashboard endpoint whenever its params change. */
export function useFetch(path, params, enabled = true) {
  const [state, setState] = useState({ data: null, error: null, loading: enabled })
  const key = JSON.stringify(params)
  useEffect(() => {
    if (!enabled) return undefined
    let live = true
    setState((s) => ({ ...s, loading: true, error: null }))
    api
      .get(path, { params: JSON.parse(key), paramsSerializer: { indexes: null } })
      .then((res) => live && setState({ data: res.data, error: null, loading: false }))
      .catch((err) => live && setState((s) => ({ ...s, error: err, loading: false })))
    return () => {
      live = false
    }
  }, [path, key, enabled])
  return state
}

export const useDashboardData = (scope) => useFetch('/drive-test/dashboard', scopeParams(scope))
