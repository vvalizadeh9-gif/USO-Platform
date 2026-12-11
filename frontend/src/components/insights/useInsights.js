// Data hooks for the Insights pages (UEP-48). Repeated query keys (the Status
// panel's `f=col:dt&f=reason:…`) are sent as the server reads them, not as
// axios's default `f[]=`.
import { useCallback, useEffect, useState } from 'react'
import api from '../../api/client'
import { describeBlobError, filenameFrom, saveBlob } from '../../lib/download'

export const SERIALIZE = { indexes: null }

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

/** Download a file the server builds (Excel, PDF) with the screen's params. */
export async function download(path, params, fallbackName) {
  const response = await api.get(path, { params, paramsSerializer: SERIALIZE, responseType: 'blob' })
  saveBlob(response.data, filenameFrom(response.headers, fallbackName))
}

/** `run()` downloads; `busy` while it does; a failure goes to `onError`. */
export function useDownload(path, params, fallbackName, onError) {
  const [busy, setBusy] = useState(false)
  const key = JSON.stringify(params ?? {})
  const run = useCallback(async () => {
    setBusy(true)
    try {
      await download(path, JSON.parse(key), fallbackName)
    } catch (err) {
      onError?.(await describeBlobError(err))
    } finally {
      setBusy(false)
    }
  }, [path, key, fallbackName, onError])
  return { run, busy }
}
