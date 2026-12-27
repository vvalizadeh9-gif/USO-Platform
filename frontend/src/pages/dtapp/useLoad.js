import { useCallback, useEffect, useRef, useState } from 'react'
import { forget, keeper, peek } from '../../lib/readMemory'

/**
 * What a page shows, read again when `key` changes and after every decision
 * (`reload`, which resolves when the new data is there). The last answer
 * asked for wins, whatever order they come in.
 *
 * @template T
 * @param {() => Promise<T>} load
 * @param {string} key  What `load` asks for; other data is never shown under a new key.
 * @param {{ keep?: boolean, memo?: string }} [options]  keep: hold the old rows
 *   while a new search runs. memo: a name, unique in the app, under which the
 *   last answer is remembered, so the page opens with it next time.
 * @returns {{ data: T | null, error: boolean, reload: () => Promise<void> }}
 */
export function useLoad(load, key, { keep = false, memo } = {}) {
  const [state, setState] = useState({ key: null, data: null, error: false })
  const turn = useRef(0)
  const now = useRef({ load, key, memo })
  now.current = { load, key, memo }
  const reload = useCallback(async () => {
    const mine = ++turn.current
    const asked = now.current
    const remember = asked.memo && keeper(asked.memo)
    try {
      const data = await asked.load()
      remember?.(data)
      if (mine === turn.current) setState({ key: asked.key, data, error: false })
    } catch {
      if (asked.memo) forget(asked.memo)
      if (mine === turn.current) setState((old) => ({ key: asked.key, data: old.key === asked.key ? old.data : null, error: true }))
    }
  }, [])
  useEffect(() => {
    reload()
    return () => { turn.current += 1 }
  }, [key, reload])
  const answered = state.key === key
  const current = keep || answered
  const seen = !answered && memo ? peek(memo) : undefined
  return { data: seen ?? (current ? state.data : null), error: current && state.error && !state.data, reload }
}
