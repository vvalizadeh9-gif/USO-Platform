import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../context/AuthContext'
import { DEFAULT_MEASURE, layerOf, layersFor, measureOf } from './coverageMap'

/** The address key of the chosen place, by the shape the layer is drawn in. */
const PLACE_KEYS = { province: 'province', region: 'region' }

/**
 * What the page shows, kept in the address so a link or a reload opens the
 * same view: `?tab=` the layer, `?measure=` the two switches, `?province=`
 * (Persian name) or `?region=` the chosen place.
 */
export function useMapView() {
  const [params, setParams] = useSearchParams()
  const { user } = useAuth()
  const isContractor = user?.role?.name === 'Contractor'
  const layer = layerOf(params.get('tab'), isContractor)
  const { state, form } = measureOf(params.get('measure'))
  const place = params.get(PLACE_KEYS[layer.shape])

  const write = useCallback((change) => setParams((now) => {
    const next = new URLSearchParams(now)
    change(next)
    return next
  }, { replace: true }), [setParams])

  const actions = useMemo(() => ({
    /** A place stays chosen between layers drawn in the same shapes. */
    setLayer: (key) => write((next) => {
      if (layerOf(key).shape !== layerOf(next.get('tab')).shape) Object.values(PLACE_KEYS).forEach((k) => next.delete(k))
      if (key === 'dt') next.delete('tab')
      else next.set('tab', key)
    }),
    setMeasure: (change) => write((next) => {
      const measure = { ...measureOf(next.get('measure')), ...change }
      const text = `${measure.state}_${measure.form}`
      if (text === DEFAULT_MEASURE) next.delete('measure')
      else next.set('measure', text)
    }),
    /** `null` lets go of the place. */
    choose: (id) => write((next) => {
      const key = PLACE_KEYS[layerOf(next.get('tab')).shape]
      if (id == null) next.delete(key)
      else next.set(key, id)
    }),
    /** A province from the search: leaves the CRA map when it is open. */
    showProvince: (id) => write((next) => {
      if (layerOf(next.get('tab')).shape !== 'province') next.delete('tab')
      next.delete(PLACE_KEYS.region)
      next.set(PLACE_KEYS.province, id)
    }),
  }), [write])
  const measure = useMemo(() => ({ state, form }), [state, form])
  return { layer, layers: layersFor(isContractor), isContractor, measure, place, ...actions }
}
