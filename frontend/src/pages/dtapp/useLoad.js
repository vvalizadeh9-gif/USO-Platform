import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * What a page shows, read again when `key` changes and after every decision
 * (`reload`, which resolves when the new data is there). The last answer
 * asked for wins, whatever order they come in.
 *
 * @template T
 * @param {() => Promise<T>} load
 * @param {string} key  What `load` asks for; other data is never shown under a new key.
 * @param {{ keep?: boolean }} [options]  keep: hold the old rows while a new search runs.
 * @returns {{ data: T | null, error: boolean, reload: () => Promise<void> }}
 */
export function useLoad(load, key, { keep = false } = {}) {
  const [state, setState] = useState({ key: null, data: null, error: false })
  const turn = useRef(0)
  const now = useRef({ load, key })
  now.current = { load, key }
  const reload = useCallback(async () => {
    const mine = ++turn.current
    const asked = now.current
    try {
      const data = await asked.load()
      if (mine === turn.current) setState({ key: asked.key, data, error: false })
    } catch {
      if (mine === turn.current) setState((old) => ({ key: asked.key, data: old.key === asked.key ? old.data : null, error: true }))
    }
  }, [])
  useEffect(() => {
    reload()
    return () => { turn.current += 1 }
  }, [key, reload])
  const current = keep || state.key === key
  return { data: current ? state.data : null, error: current && state.error && !state.data, reload }
}
