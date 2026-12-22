import { useEffect, useRef } from 'react'
import api from '../../api/client'
import { useLoad } from './useLoad'

const read = async (id) => {
  const [site, events] = await Promise.all([api.get(`/hc/sites/${id}/card`), api.get(`/hc/sites/${id}/history`, { params: { start: true } })])
  return { site: site.data, events: events.data }
}

/** Where a site is and everything that happened to it, newest first. A new
 * `version` reads it again in place. */
export function useSiteHistory(workItemId, version) {
  const { data, error, reload } = useLoad(() => read(workItemId), String(workItemId))
  const seen = useRef(version)
  useEffect(() => {
    if (seen.current === version) return
    seen.current = version
    reload()
  }, [version, reload])
  return { site: data?.site ?? null, events: data?.events ?? [], error, reload }
}
