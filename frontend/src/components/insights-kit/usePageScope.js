import { useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

const NO_PICK = { provinceId: null, contractorId: null }

/** Changes a few parameters of the address and keeps the others; null removes one.
 * @returns {[URLSearchParams, (changes: Record<string, string | null>) => void]} */
export function useAddress() {
  const [params, setParams] = useSearchParams()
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
  return [params, update]
}

/**
 * What a dashboard is showing. The year and the month stay in the address
 * (`?year=`, `?month=`), so a link and Back both work; the unit, province and
 * contractor last while the page is open.
 */
export function usePageScope(defaultUnit) {
  const [params, update] = useAddress()
  const [unit, setUnit] = useState(defaultUnit)
  const [picked, setPicked] = useState(NO_PICK)
  const year = params.get('year') ?? undefined

  const pick = useCallback((patch) => setPicked((prev) => ({ ...prev, ...patch })), [])
  const reset = useCallback(() => {
    setUnit(defaultUnit)
    setPicked(NO_PICK)
    update({ year: null, month: null })
  }, [defaultUnit, update])
  return {
    unit, scope: useMemo(() => ({ ...picked, year }), [picked, year]), month: params.get('month'),
    setYear: useCallback((value) => update({ year: value, month: null }), [update]),
    setMonth: useCallback((value) => update({ month: value }), [update]),
    setUnit, pick, reset,
  }
}
