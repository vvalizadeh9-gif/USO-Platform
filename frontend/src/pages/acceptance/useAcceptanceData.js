import { useCallback, useMemo } from 'react'
import { fetchChecks, fetchPeople, fetchReasons, fetchVillages } from './api'
import { reasonBook } from './reasonModel'
import { useLoad } from '../../components/useLoad'

/** One authority's open villages, as this person may see them. */
export function useVillages(authority, { q = '', contractor = '' } = {}, enabled = true) {
  const read = useCallback(
    () => fetchVillages({ authority, q: q.trim() || undefined, contractor_id: contractor || undefined }),
    [authority, q, contractor],
  )
  return useLoad(enabled ? read : null, enabled ? `acceptance:villages:${authority}:${q}:${contractor}` : undefined)
}

/** The authority's reasons and owners. An empty book until they are here. */
export function useReasonBook(authority) {
  const read = useCallback(() => fetchReasons(authority), [authority])
  const { data } = useLoad(read)
  return useMemo(() => reasonBook(data), [data])
}

/** Every village that waits for MTN's check: recoveries and filed letters. */
export function useChecks(authority, { q = '', contractor = '', region = '' }) {
  const read = useCallback(
    () => fetchChecks({ authority, q: q.trim() || undefined, contractor_id: contractor || undefined, region_id: region || undefined }),
    [authority, q, contractor, region],
  )
  return useLoad(read, `acceptance:checks:${authority}:${q}:${contractor}:${region}`)
}

/** Everybody who did something on this authority's villages, for the "Done by" filter. */
export function usePeople(authority, isOn) {
  const read = useCallback(() => fetchPeople(authority), [authority])
  const { data } = useLoad(isOn ? read : null)
  return data?.people ?? NOBODY
}
const NOBODY = []
