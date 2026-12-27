/**
 * The last answer of each read, kept in this tab only, so that a page seen
 * before draws at once while the new figures are on their way.
 *
 * It is emptied by every write this tab makes, by sign-out and by a change of
 * access, so a person never sees their own action undone or somebody else's
 * numbers. It never replaces a read: pages still ask the server every time.
 *
 * No imports from the API client on purpose: the hooks and the tests share
 * this without pulling a connection in with it.
 */
import { DATA_CHANGED_EVENT } from './dataChanged'

/** Figures older than this are not shown, not even for a moment. */
const MAX_AGE_MS = 30 * 60 * 1000
const MOST = 100

/** @type {Map<string, { data: unknown, at: number }>} */
const answers = new Map()
/** Counts the emptyings: an answer asked for before one is not kept after it. */
let round = 0
const emptiedToo = new Set()

/** Whoever holds something of these reads drops it at the same time. */
export const onClear = (fn) => emptiedToo.add(fn)

export const keyOf = (name, params) => `${name}?${JSON.stringify(params ?? {})}`

/** The last answer for this read, or undefined. */
export function peek(name, params) {
  const hit = answers.get(keyOf(name, params))
  return hit && Date.now() - hit.at < MAX_AGE_MS ? hit.data : undefined
}

/** Call before sending a read; the returned function keeps its answer. */
export function keeper(name, params) {
  const asked = round
  const key = keyOf(name, params)
  return (data) => {
    if (asked !== round) return
    answers.delete(key)
    answers.set(key, { data, at: Date.now() })
    if (answers.size > MOST) answers.delete(answers.keys().next().value)
  }
}

/** For a read that failed: what was kept may no longer be allowed or true. */
export function forget(name, params) {
  answers.delete(keyOf(name, params))
}

export function clearReadCache() {
  round += 1
  answers.clear()
  emptiedToo.forEach((fn) => fn())
}

globalThis.window?.addEventListener(DATA_CHANGED_EVENT, clearReadCache)
