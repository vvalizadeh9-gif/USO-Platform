// Whether UEP answers, for the phone's "No connection" (UEP-93). It is judged
// by the answers themselves: navigator.onLine is also true on a network that
// cannot reach UEP.

/** @typedef {{ trouble: null | 'offline' | 'silent', at: number | null }} Connection
 *   offline: nothing came back; silent: UEP took too long, or failed.
 *   at: how old the oldest figure of the open page is. */

/** @type {Connection} */
const GOOD = Object.freeze({ trouble: null, at: null })

let state = GOOD
let failing = new Set()
/** The reads of the open page, and when each was last answered. */
let seen = new Map()
const watchers = new Set()
const waiting = new Set()

const oldest = () => {
  const times = [...seen.values()].filter(Boolean)
  return times.length ? Math.min(...times) : null
}

function set(trouble) {
  const next = trouble ? { trouble, at: oldest() } : GOOD
  if (next.trouble === state.trouble && next.at === state.at) return
  const isBack = state.trouble && !trouble
  state = next
  watchers.forEach((fn) => fn())
  if (isBack) waiting.forEach((fn) => fn())
}

export const connection = {
  get: () => state,
  watch(fn) {
    watchers.add(fn)
    return () => watchers.delete(fn)
  },
  /** Called when UEP answers again after a trouble. */
  onBack(fn) {
    waiting.add(fn)
    return () => waiting.delete(fn)
  },
  answered(key) {
    seen.set(key, Date.now())
    // One answer proves the network; a UEP that failed one read may still fail it.
    if (state.trouble === 'offline') failing.clear()
    failing.delete(key)
    if (!failing.size) set(null)
  },
  /** @param {number} [at] when this read was last answered */
  failed(key, trouble, at) {
    seen.set(key, at ?? null)
    failing.add(key)
    set(trouble)
  },
  /** Another page is open: its figures have their own age. */
  turnPage() {
    seen = new Map()
    failing = new Set()
  },
  reset() {
    this.turnPage()
    set(null)
  },
}
