import { useCallback, useEffect, useRef, useState } from 'react'
import { detailMessage } from '../lib/apiError'
import { forget, keeper, peek } from '../lib/readMemory'

const FAILED = 'Check your connection, then try again.'

/**
 * Data that a page reads and reads again. The last request wins, and what is
 * shown stays while the next answer is on its way. Memoise `read`; null reads
 * nothing.
 * @template T @param {(() => Promise<T>) | null} read
 * @param {string} [memo]  A name, unique in the app, under which the last
 *   answer is remembered, so the page opens with it next time.
 * @returns {{ data: T | null, error: string | null, loading: boolean, reload: () => Promise<void> }}
 */
export function useLoad(read, memo) {
  const [state, setState] = useState({ data: null, error: null, loading: Boolean(read), memo: null })
  const turn = useRef(0)
  const reload = useCallback(async () => {
    const mine = ++turn.current
    if (!read) return
    setState((s) => ({ ...s, loading: true, error: null }))
    let next
    const remember = memo && keeper(memo)
    try {
      const data = await read()
      remember?.(data)
      next = () => ({ data, error: null, loading: false, memo })
    } catch (err) {
      if (memo) forget(memo)
      next = (s) => ({ ...s, error: detailMessage(err, FAILED), loading: false, memo })
    }
    if (mine === turn.current) setState(next)
  }, [read, memo])
  useEffect(() => { reload() }, [reload])
  // A page that is gone takes no more answers.
  useEffect(() => () => { turn.current += 1 }, [])
  const seen = memo && state.memo !== memo ? peek(memo) : undefined
  return { data: seen ?? state.data, error: state.error, loading: state.loading, reload }
}
