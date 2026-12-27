import api from '../api/client'
import { keeper, keyOf, onClear, peek } from './readMemory'

/**
 * Page reads that share one request while it is in flight, on top of
 * ``readMemory``: a page seen before draws at once from the last answer while
 * the new one is on its way. `prefetch` warms a page before it is opened.
 */
const inFlight = new Map()
// A read sent before an emptying must not be handed to whoever asks after it.
onClear(() => inFlight.clear())

/** GET `url` with `params`; resolves to the response body and remembers it. */
export function read(url, params) {
  const key = keyOf(url, params)
  const waiting = inFlight.get(key)
  if (waiting) return waiting
  const keep = keeper(url, params)
  const pending = api.get(url, { params })
    .then((r) => {
      keep(r.data)
      return r.data
    })
    .finally(() => { if (inFlight.get(key) === pending) inFlight.delete(key) })
  inFlight.set(key, pending)
  return pending
}

/** Start a read nobody is waiting for yet, unless its answer is already here. */
export function prefetch(url, params) {
  if (peek(url, params) === undefined) read(url, params).catch(() => {})
}

export { clearReadCache, peek } from './readMemory'
