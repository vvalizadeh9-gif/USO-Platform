import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../../api/client'
import { fmtCount } from './format'
import { provinceName } from '../../lib/provinceNames'

const PAGE = 100

/** The pages of one selection's villages. Mounted once per selection. */
function useVillages(path, params) {
  const [key] = useState(() => JSON.stringify(params))
  const [state, setState] = useState({ rows: [], total: null, loading: false, error: false })
  const load = useCallback(async (offset) => {
    setState((s) => ({ ...s, loading: true, error: false }))
    try {
      const { data } = await api.get(path, {
        params: { ...JSON.parse(key), limit: PAGE, offset }, paramsSerializer: { indexes: null },
      })
      setState((s) => ({ rows: offset ? [...s.rows, ...data.rows] : data.rows, total: data.total, loading: false, error: false }))
    } catch {
      setState((s) => ({ ...s, loading: false, error: true }))
    }
  }, [path, key])
  useEffect(() => { load(0) }, [load])
  return { ...state, more: () => load(state.rows.length) }
}

const waited = (days) => (days == null ? '' : `${fmtCount(days)} ${days === 1 ? 'day' : 'days'}`)

const focusLine = (item) => (item?.querySelector('a') ?? item)?.focus()

/**
 * One village per line, the same rows as the Excel file, a page at a time.
 *
 * @param {{ path: string, params: object, describe: (village: object) =>
 *   { code: string | null, site: string | null, days?: number | null, note?: string,
 *     place?: string, aside?: string, to?: string } }} props
 *   path answers `{ rows, total }` to `limit` and `offset`; `describe` reads one of its rows.
 *   place: beside the site, instead of the province. aside: at the right, instead of the days.
 *   to: the page the line opens.
 */
export default function VillageList({ path, params, describe }) {
  const { rows, total, loading, error, more } = useVillages(path, params)
  const left = total == null ? 0 : total - rows.length
  // Focus goes to the first new village: the button that had it may be gone.
  const listRef = useRef(null)
  const shown = useRef(0)
  useEffect(() => {
    if (shown.current > 0 && rows.length > shown.current) focusLine(listRef.current?.children[shown.current])
    shown.current = rows.length
  }, [rows.length])
  return (
    <>
      <ul ref={listRef} className="ik-villages" aria-label="Villages">
        {rows.map((village) => {
          const { code, site, days, note, place = provinceName(village.province), aside = waited(days), to } = describe(village)
          const line = (
            <>
              <b dir="auto">{village.village_name || 'No name'}</b>
              <b>{code || 'No village ID'}</b>
              <span>{[site, place].filter(Boolean).join(' · ')}</span>
              <span>{aside}</span>
              <span>{note}</span>
            </>
          )
          return to
            ? <li key={village.id}><Link to={to}>{line}</Link></li>
            : <li key={village.id} tabIndex={-1}>{line}</li>
        })}
      </ul>
      {error && <p role="alert">Could not load the village list.</p>}
      {total === 0 && <p className="ik-quiet">No villages.</p>}
      {loading && !rows.length && <p className="ik-quiet" role="status">Loading…</p>}
      {(error || left > 0) && (
        <button type="button" className="ik-second-button" aria-busy={loading} onClick={loading ? undefined : more}>
          {error ? 'Try again' : loading ? 'Loading…' : `Show more, ${fmtCount(left)} left`}
        </button>
      )}
    </>
  )
}
