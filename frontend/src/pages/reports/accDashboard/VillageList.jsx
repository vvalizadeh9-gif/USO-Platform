import { useCallback, useEffect, useState } from 'react'
import api from '../../../api/client'
import { fmtCount } from '../../../components/insights-kit/format'

const PAGE = 100

/** The pages of one selection's villages. Mounted once per selection. */
function useVillages(params) {
  const [key] = useState(() => JSON.stringify(params))
  const [state, setState] = useState({ rows: [], total: null, loading: false, error: false })
  const load = useCallback(async (offset) => {
    setState((s) => ({ ...s, loading: true, error: false }))
    try {
      const { data } = await api.get('/acceptance/dashboard/villages', {
        params: { ...JSON.parse(key), limit: PAGE, offset }, paramsSerializer: { indexes: null },
      })
      setState((s) => ({ rows: offset ? [...s.rows, ...data.rows] : data.rows, total: data.total, loading: false, error: false }))
    } catch {
      setState((s) => ({ ...s, loading: false, error: true }))
    }
  }, [key])
  useEffect(() => { load(0) }, [load])
  return { ...state, more: () => load(state.rows.length) }
}

function verdict(village, stream) {
  if (stream !== 'village') return village[`${stream}_reason`] ?? village[`${stream}_status`]
  return `ICT ${village.ict_status.toLowerCase()} · CRA ${village.cra_status.toLowerCase()}`
}
const waited = ({ days_waiting: days }) => (days == null ? '' : `${fmtCount(days)} ${days === 1 ? 'day' : 'days'}`)

/** One village per line, the same rows as the Excel file. */
export default function VillageList({ params, stream }) {
  const { rows, total, loading, error, more } = useVillages(params)
  const left = total == null ? 0 : total - rows.length
  return (
    <>
      <ul className="ik-villages" aria-label="Villages">
        {rows.map((village) => (
          <li key={village.id}>
            <b dir="auto">{village.village_name || 'No name'}</b>
            <b>{village.village_code || 'No village ID'}</b>
            <span>{[village.site_code, village.province].filter(Boolean).join(' · ')}</span>
            <span>{waited(village)}</span>
            <span>{verdict(village, stream)}</span>
          </li>
        ))}
      </ul>
      {error && <p role="alert">Could not load the village list.</p>}
      {total === 0 && <p className="ik-quiet">No villages.</p>}
      {loading && <p className="ik-quiet" role="status">Loading…</p>}
      {!loading && (error || left > 0) && (
        <button type="button" className="ik-second-button" onClick={more}>{error ? 'Try again' : `Show more, ${fmtCount(left)} left`}</button>
      )}
    </>
  )
}
