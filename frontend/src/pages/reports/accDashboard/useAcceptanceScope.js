import { useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { STREAMS } from './model'

const TABS = new Set(STREAMS.map((s) => s.key))
const NO_PICK = { provinceId: null, contractorId: null }

/**
 * What the page is showing. The view, the year and the month stay in the
 * address (`?tab=`, `?year=`, `?month=`), so a link and Back both work; the
 * unit, province and contractor last while the page is open.
 */
export function useAcceptanceScope() {
  const [params, setParams] = useSearchParams()
  const [unit, setUnit] = useState('villages')
  const [picked, setPicked] = useState(NO_PICK)
  const tab = params.get('tab')
  const year = params.get('year') ?? undefined

  const update = useCallback((changes) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev)
      for (const [key, value] of Object.entries(changes)) {
        if (value == null) next.delete(key)
        else next.set(key, value)
      }
      return next
    })
  }, [setParams])
  const pick = useCallback((patch) => setPicked((prev) => ({ ...prev, ...patch })), [])
  const reset = useCallback(() => {
    setUnit('villages')
    setPicked(NO_PICK)
    update({ year: null, month: null })
  }, [update])

  const scope = useMemo(() => ({ ...picked, year }), [picked, year])
  return {
    stream: TABS.has(tab) ? tab : 'village', unit, scope, month: params.get('month'),
    setStream: useCallback((value) => update({ tab: value }), [update]),
    setYear: useCallback((value) => update({ year: value, month: null }), [update]),
    setMonth: useCallback((value) => update({ month: value }), [update]),
    setUnit, pick, reset,
  }
}
