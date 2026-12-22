import { useEffect, useState } from 'react'

/** `value` once it has stood still, for a search that asks the server. */
export function useDebounced(value, ms = 250) {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return settled
}
