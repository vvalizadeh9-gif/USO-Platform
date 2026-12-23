import { useCallback, useState } from 'react'

/** The villages of a site that can go: those with an SSV report. */
const idsOf = (site) => site.villages.filter((v) => v.ssv).map((v) => v.id)

const withIds = (old, ids, isIn) => {
  const next = new Set(old)
  ids.forEach((id) => (isIn ? next.add(id) : next.delete(id)))
  return next
}

/** The villages ticked for the next batch, by site or one by one. */
export function useVillageTicks() {
  const [ticked, setTicked] = useState(() => new Set())
  const toggleVillage = useCallback((id) => setTicked((old) => withIds(old, [id], !old.has(id))), [])
  /** All villages of these sites, or none of them when all are in. */
  const toggleSites = useCallback((sites) => setTicked((old) => {
    const ids = sites.flatMap(idsOf)
    return withIds(old, ids, !ids.every((id) => old.has(id)))
  }), [])
  const chosenOf = useCallback((site) => idsOf(site).filter((id) => ticked.has(id)), [ticked])
  const isWhole = useCallback((site) => idsOf(site).every((id) => ticked.has(id)), [ticked])
  const clear = useCallback(() => setTicked(new Set()), [])
  return { ticked, toggleVillage, toggleSites, chosenOf, isWhole, clear }
}
