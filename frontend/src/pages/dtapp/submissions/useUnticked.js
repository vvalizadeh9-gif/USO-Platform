import { useCallback, useState } from 'react'

const idsOf = (site) => site.villages.filter((v) => v.ssv).map((v) => v.id)

/**
 * The villages of the next batch. Everything that can go is in it until
 * somebody takes it out, so what is kept is the villages taken out; a site that
 * becomes ready later is in it too.
 */
export function useUnticked() {
  const [off, setOff] = useState(() => new Set())
  const change = useCallback((ids, isOff) => setOff((old) => {
    const next = new Set(old)
    ids.forEach((id) => (isOff ? next.add(id) : next.delete(id)))
    return next
  }), [])
  const toggleVillage = useCallback((id) => setOff((old) => {
    const next = new Set(old)
    if (!next.delete(id)) next.add(id)
    return next
  }), [])
  const chosenOf = useCallback((site) => idsOf(site).filter((id) => !off.has(id)), [off])
  const isWhole = useCallback((site) => chosenOf(site).length === idsOf(site).length, [chosenOf])
  /** All villages of these sites, or none of them when all are in. */
  const toggleSites = useCallback((sites) => change(sites.flatMap(idsOf), sites.every(isWhole)), [change, isWhole])
  return { off, toggleVillage, toggleSites, chosenOf, isWhole, clear: (sites) => change(sites.flatMap(idsOf), true) }
}
