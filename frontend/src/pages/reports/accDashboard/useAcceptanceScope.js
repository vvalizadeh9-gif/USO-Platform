import { useCallback, useMemo } from 'react'
import { useAddress, usePageScope } from '../../../components/insights-kit/usePageScope'
import { STREAMS } from './model'

const TABS = new Set(STREAMS.map((s) => s.key))
/** Which places a view can be narrowed to: ICT works by province, CRA by region. */
export const PLACES = { village: ['province', 'region'], ict: ['province'], cra: ['region'] }

/** The page's scope, and the view (`?tab=`). A place that the view does not
 * offer is not in its scope, so a filter is never on without being seen. */
export function useAcceptanceScope() {
  const { scope, ...page } = usePageScope('villages')
  const [params, update] = useAddress()
  const tab = params.get('tab')
  const stream = TABS.has(tab) ? tab : 'village'
  const { provinceId, craRegion = null, contractorId, year } = scope
  return {
    ...page,
    stream,
    scope: useMemo(() => ({
      year, contractorId,
      provinceId: PLACES[stream].includes('province') ? provinceId : null,
      craRegion: PLACES[stream].includes('region') ? craRegion : null,
    }), [year, contractorId, provinceId, craRegion, stream]),
    setStream: useCallback((value) => update({ tab: value }), [update]),
  }
}
