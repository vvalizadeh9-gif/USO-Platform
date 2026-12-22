// Data hooks for the Insights pages (UEP-48). Repeated query keys are
// sent as the server reads them (`f=…&f=…`), not as axios's default `f[]=`.
import { useCallback, useEffect, useState } from 'react'
import api from '../../api/client'

const SERIALIZE = { indexes: null }

function readError(err, fallback) {
  const detail = err?.response?.data?.detail
  return typeof detail === 'string' ? detail : fallback
}

/**
 * GET `path` with `params`, again whenever they change and on `retry`. The
 * last answer stays on screen while the next loads. `path` null skips.
 */
export function useInsights(path, params) {
  const key = JSON.stringify(params ?? {})
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState({ data: null, error: '', loading: Boolean(path) })

  useEffect(() => {
    if (!path) return undefined
    let live = true
    setState((s) => ({ data: s.data, error: '', loading: true }))
    api
      .get(path, { params: JSON.parse(key), paramsSerializer: SERIALIZE })
      .then((r) => live && setState({ data: r.data, error: '', loading: false }))
      .catch((err) => live && setState({ data: null, error: readError(err, 'Could not load this view.'), loading: false }))
    return () => {
      live = false
    }
  }, [path, key, attempt])

  const retry = useCallback(() => setAttempt((n) => n + 1), [])
  return { ...state, retry }
}
