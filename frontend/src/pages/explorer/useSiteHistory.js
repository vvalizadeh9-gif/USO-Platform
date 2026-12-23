import { useEffect, useRef, useState } from 'react'
import { fetchHistory } from './api'

/** The history of a site, read when it is first asked for, and again only
 * after the site itself was read again. */
export default function useSiteHistory(record, wanted) {
  const [state, setState] = useState({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const readFor = useRef(null)
  useEffect(() => {
    if (!wanted || readFor.current === record) return undefined
    let live = true
    setState({ status: 'loading' })
    fetchHistory(record.id)
      .then((events) => {
        if (!live) return
        readFor.current = record
        setState({ status: 'ready', events })
      })
      .catch(() => live && setState({ status: 'error' }))
    return () => { live = false }
  }, [record, wanted, attempt])
  return { ...state, retry: () => setAttempt((n) => n + 1) }
}
