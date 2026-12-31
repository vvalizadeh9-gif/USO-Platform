import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { measureOf, parseScope, scopeText, viewOf } from './model'

/**
 * What Status shows, kept in the URL so a view can be shared:
 * `?tab=&scope=&by=&measure=`. `?breakdown=` is the name `by` had on Against
 * national before UEP-76, so old links still group as they did.
 */
export function useStatusView(own) {
  const [params, setParams] = useSearchParams()
  const scopeParam = params.get('scope')
  const scope = useMemo(() => parseScope(scopeParam), [scopeParam])

  const change = useCallback((changes, options = { replace: true }) => {
    setParams((current) => {
      const next = new URLSearchParams(current)
      for (const [key, value] of Object.entries(changes)) {
        if (value == null) next.delete(key)
        else next.set(key, value)
      }
      return next
    }, options)
  }, [setParams])

  return {
    view: viewOf(params.get('tab')),
    scope,
    lens: params.get('lens'),
    by: params.get('by') ?? params.get('breakdown'),
    measure: measureOf(params.get('measure'), own),
    setView: (view) => change({ tab: view }, {}),
    setScope: (next) => change({ scope: scopeText(next) }),
    setBy: (by) => change({ by, breakdown: null }),
    setMeasure: (measure) => change({ measure }),
    /** A member of Against national: why is the rest of it not done? */
    openMember: (lens, key) => change({ scope: scopeText({ lens, key }), tab: 'why' }, {}),
  }
}
