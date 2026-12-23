import { useCallback, useEffect, useRef, useState } from 'react'
import { detailMessage } from '../../lib/apiError'
import { fetchFilings } from './api'
import { appendPage } from './historyModel'

const FIRST = { rows: null, counts: null, next: null, loading: true, error: null }

/** One month of filings, read page by page as the list is scrolled. */
export function useFilings({ authority, month, status, q }) {
  const [state, setState] = useState(FIRST)
  const turn = useRef(0)

  const read = useCallback(async (cursor) => {
    const mine = cursor ? turn.current : ++turn.current
    setState((s) => ({ ...s, loading: true, error: null }))
    try {
      const page = await fetchFilings({ authority, month, status: status || 'all', q: q.trim() || undefined, cursor })
      if (mine !== turn.current) return
      setState((s) => ({
        rows: cursor ? appendPage(s.rows, page.rows) : page.rows,
        counts: page.counts, next: page.next_cursor, loading: false, error: null,
      }))
    } catch (err) {
      if (mine === turn.current) setState((s) => ({ ...s, loading: false, error: detailMessage(err, 'Check your connection, then try again.') }))
    }
  }, [authority, month, status, q])

  useEffect(() => { read() }, [read])
  useEffect(() => () => { turn.current += 1 }, [])
  const more = () => { if (state.next && !state.loading) read(state.next) }
  return { ...state, reload: () => read(), more }
}
