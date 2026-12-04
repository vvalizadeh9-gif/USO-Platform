// ICT / CRA validation's data (UEP-32 §4): the village inbox with its counts,
// letters and filters, and which villages are held for Undo. The server
// decides what waits, what is late and who may see it.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { detailMessage } from '../../lib/apiError'
import { fetchVillages } from './api'

const SEARCH_DELAY_MS = 250
export const NO_FILTERS = Object.freeze({ letter_id: '', late: false, contractor_id: '', region_id: '' })

function useDebounced(value, delay) {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), delay)
    return () => clearTimeout(t)
  }, [value, delay])
  return settled
}

function params(authority, filters, q) {
  const out = { authority }
  for (const key of ['letter_id', 'contractor_id', 'region_id']) if (filters[key]) out[key] = filters[key]
  if (filters.late) out.late = true
  if (q.trim()) out.q = q.trim()
  return out
}

export function useVillageInbox(authority) {
  const [filters, setFilters] = useState(NO_FILTERS)
  const [withRejection, setWithRejection] = useState(false)
  const [query, setQuery] = useState('')
  const q = useDebounced(query, SEARCH_DELAY_MS)
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  /** Villages held for Undo: out of the inbox until sent or undone. */
  const [held, setHeld] = useState(() => new Set())
  const generation = useRef(0)

  const load = useCallback(async () => {
    const mine = ++generation.current
    setError(null)
    try {
      const out = await fetchVillages(params(authority, filters, q))
      if (mine === generation.current) setData(out)
    } catch (err) {
      if (mine === generation.current) setError(detailMessage(err, 'Could not load the villages'))
    }
  }, [authority, filters, q])
  useEffect(() => { load() }, [load])

  const hold = useCallback((ids) => setHeld((old) => new Set([...old, ...ids])), [])
  const release = useCallback((ids) => setHeld((old) => {
    const next = new Set(old)
    for (const id of ids) next.delete(id)
    return next
  }), [])
  const setFilter = useCallback((key, value) => setFilters((old) => ({ ...old, [key]: value })), [])
  const clearFilters = useCallback(() => { setFilters(NO_FILTERS); setWithRejection(false); setQuery('') }, [])

  // "With a rejection" narrows what the server sent; the counts follow it.
  const shown = useMemo(() => {
    if (!data || !withRejection) return data
    const rows = data.rows.filter((r) => r.has_rejection)
    return {
      ...data,
      rows,
      counts: { villages: rows.length, letters: new Set(rows.map((r) => r.letter_id)).size, late: rows.filter((r) => r.late).length },
    }
  }, [data, withRejection])

  return {
    data: shown, error, load, filters, setFilter, clearFilters, withRejection, setWithRejection, query, setQuery,
    filtered: Boolean(q.trim() || withRejection || filters.letter_id || filters.late || filters.contractor_id || filters.region_id),
    held, hold, release,
  }
}
