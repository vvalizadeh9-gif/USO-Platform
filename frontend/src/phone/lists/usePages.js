import { useCallback, useEffect, useRef, useState } from 'react'
import api from '../../api/client'
import { useKept } from '../shell/memory'
import { useRefresh } from '../shell/refresh'

/** The two ways UEP pages a list. */
const PAGING = {
  page: (got, size) => ({ page: Math.floor(got / size) + 1, size }),
  offset: (got, size) => ({ limit: size, offset: got }),
}

/**
 * A list, a page at a time; coming back to it finds the same rows.
 * @param {{ path: string, params?: object, size?: number, by?: 'page' | 'offset', rowsOf?: (data: any) => any[] }} source
 * @returns {{ data: any, rows: object[], total: number, error: any, loading: boolean, fresh: boolean, more: () => void, reload: () => void }}
 *   data: the first answer, with its counts. fresh: the rows fit the filters as they are now.
 */
export function usePages({ path, params = {}, size = 50, by = 'page', rowsOf = (data) => data.rows }) {
  const key = JSON.stringify([path, params])
  const [kept, setKept] = useKept(path, null)
  const [state, setState] = useState({ loading: true, error: null })
  const asked = useRef(0), read = useRef(rowsOf), last = useRef(kept)
  read.current = rowsOf
  last.current = kept

  const load = useCallback(async (from) => {
    const mine = ++asked.current
    setState({ loading: true, error: null })
    try {
      const [url, filters] = JSON.parse(key)
      const { data } = await api.get(url, { params: { ...filters, ...PAGING[by](from, size) }, paramsSerializer: { indexes: null } })
      if (mine !== asked.current) return
      const got = read.current(data)
      setKept((prev) => ({ key, data: from ? prev.data : data, rows: from ? [...prev.rows, ...got] : got, total: data.total }))
      setState({ loading: false, error: null })
    } catch (error) {
      if (mine === asked.current) setState({ loading: false, error })
    }
  }, [key, by, size, setKept])

  // Rows that are here already, after a way back, are not asked for again.
  useEffect(() => {
    if (last.current?.key === key) setState({ loading: false, error: null })
    else load(0)
    return () => { asked.current += 1 }
  }, [key, load])
  const reload = useCallback(() => load(0), [load])
  useRefresh(reload)

  const rows = kept?.rows ?? [], total = kept?.total ?? 0
  return {
    data: kept?.data ?? null, rows, total, ...state, fresh: kept?.key === key, reload,
    more: () => { if (!state.loading && rows.length < total) load(rows.length) },
  }
}
