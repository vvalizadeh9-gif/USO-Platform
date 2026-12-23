import { useEffect, useState } from 'react'

/** `value`, once it has stood still for `ms`. */
export default function useDebounced(value, ms) {
  const [v, setV] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms)
    return () => clearTimeout(id)
  }, [value, ms])
  return v
}
