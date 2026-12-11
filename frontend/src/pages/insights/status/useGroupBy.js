import { useSearchParams } from 'react-router-dom'

/** Who holds it's grouping, kept in the URL (?by=; province is the default). */
export function useGroupBy() {
  const [params, setParams] = useSearchParams()
  const value = params.get('by') || 'province'
  const set = (next) => {
    const p = new URLSearchParams(params)
    if (next === 'province') p.delete('by')
    else p.set('by', next)
    setParams(p, { replace: true })
  }
  return [value, set]
}
