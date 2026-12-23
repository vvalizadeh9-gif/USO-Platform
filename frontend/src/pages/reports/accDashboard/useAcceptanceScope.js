import { useCallback } from 'react'
import { useAddress, usePageScope } from '../../../components/insights-kit/usePageScope'
import { STREAMS } from './model'

const TABS = new Set(STREAMS.map((s) => s.key))

/** The page's scope, and the view (`?tab=`). */
export function useAcceptanceScope() {
  const page = usePageScope('villages')
  const [params, update] = useAddress()
  const tab = params.get('tab')
  return {
    ...page,
    stream: TABS.has(tab) ? tab : 'village',
    setStream: useCallback((value) => update({ tab: value }), [update]),
  }
}
