// Data hooks for Roles Performance.
import { useCallback, useEffect, useState } from 'react'
import api from '../../../api/client'
import { describeBlobError, filenameFrom, saveBlob } from '../../../lib/download'

function readError(err, fallback) {
  const detail = err?.response?.data?.detail
  return typeof detail === 'string' ? detail : fallback
}

/**
 * GET `path` with `params`; refetched whenever the params change, and by
 * `retry`. The last data stays on screen while the next loads, so a control
 * that triggered the fetch keeps its place (and its focus).
 */
export function useRpData(path, params) {
  const key = JSON.stringify(params ?? {})
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState({ data: null, error: '', loading: true })

  useEffect(() => {
    let live = true
    setState((s) => ({ data: s.data, error: '', loading: true }))
    api
      .get(path, { params: JSON.parse(key) })
      .then((r) => live && setState({ data: r.data, error: '', loading: false }))
      .catch((err) => live && setState({
        data: null, error: readError(err, 'Could not load this view.'), loading: false,
      }))
    return () => {
      live = false
    }
  }, [path, key, attempt])

  const retry = useCallback(() => setAttempt((n) => n + 1), [])
  return { ...state, retry }
}

/** The Excel button: the same params as the screen, so the same numbers. */
export function useExport(path, params, fallbackName, onError) {
  const [busy, setBusy] = useState(false)
  const key = JSON.stringify(params ?? {})

  const run = useCallback(async () => {
    setBusy(true)
    try {
      const response = await api.get(path, { params: JSON.parse(key), responseType: 'blob' })
      saveBlob(response.data, filenameFrom(response.headers, fallbackName))
    } catch (err) {
      onError?.(await describeBlobError(err))
    } finally {
      setBusy(false)
    }
  }, [path, key, fallbackName, onError])

  return { run, busy }
}
