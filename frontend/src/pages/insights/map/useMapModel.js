// What the Map shows, on the computer and on the phone.
import { useMemo } from 'react'
import { figuresOf, regionDrift, rowsFor, unplacedRows } from './coverageMap'
import iranMap from './iranMap.json'

/** What the whole is called: an account with its own area never sees the country. */
const namesOf = (scoped, isContractor) => ({
  ...(scoped ? { whole: 'Your area', national: 'Your area' } : { whole: 'Whole country', national: 'National' }),
  total: isContractor ? 'Assignment' : 'Total',
})

/** Everything the page and its files show, worked out once. */
export function useMapModel(data, view) {
  const { layer, layers, isContractor, measure, place: placeId } = view
  return useMemo(() => {
    if (!data) return null
    const { rows, scale } = rowsFor(data, layer, measure)
    const whole = figuresOf(data.total, layer.key)
    const names = namesOf(data.scoped, isContractor)
    return {
      layer, layers, measure, data, rows, scale, names,
      unplaced: unplacedRows(data, layer, measure),
      place: rows.find((r) => r.id === placeId) ?? null,
      total: { name: names.national, count: whole[measure.state], rate: measure.state === 'pending' ? whole.pendingRate : whole.rate },
    }
  }, [data, layer, layers, isContractor, measure, placeId])
}

/** Said when a province changed its CRA region after the map was drawn. */
export function driftNote(provinces) {
  const drift = regionDrift(provinces ?? [], iranMap)
  if (!drift.length) return null
  return `${drift.map((d) => `${d.name} is now in ${d.now}`).join(', ')}. The figures follow this; the borders on the map do not yet.`
}
