import { useCallback, useEffect, useRef, useState } from 'react'
import { detailMessage } from '../../lib/apiError'

const FAILED = 'Check your connection, then try again.'

/**
 * Data that a page reads and reads again. The last request wins, and what is
 * shown stays while the next answer is on its way. Memoise `read`; null reads
 * nothing.
 * @template T @param {(() => Promise<T>) | null} read
 * @returns {{ data: T | null, error: string | null, loading: boolean, reload: () => Promise<void> }}
 */
export function useLoad(read) {
  const [state, setState] = useState({ data: null, error: null, loading: Boolean(read) })
  const turn = useRef(0)
  const reload = useCallback(async () => {
    const mine = ++turn.current
    if (!read) return
    setState((s) => ({ ...s, loading: true, error: null }))
    let next
    try {
      const data = await read()
      next = () => ({ data, error: null, loading: false })
    } catch (err) {
      next = (s) => ({ ...s, error: detailMessage(err, FAILED), loading: false })
    }
    if (mine === turn.current) setState(next)
  }, [read])
  useEffect(() => { reload() }, [reload])
  // A page that is gone takes no more answers.
  useEffect(() => () => { turn.current += 1 }, [])
  return { ...state, reload }
}
