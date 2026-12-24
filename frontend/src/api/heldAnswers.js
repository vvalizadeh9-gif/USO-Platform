// The last answers a phone was given (UEP-93), so a page already opened can be
// read in a lift or on a site without coverage. In memory only: nothing is
// written to the phone, and signing out, another user or another access
// empties it (AuthContext). A held answer is given only when there was no
// answer at all; an error UEP explains is passed on as it is.
import { isCancel } from 'axios'
import { isPhone } from '../phone/phoneOs'
import { connection } from './connection'

const MOST = 60
/** Who somebody is and what they may do is never taken from memory. */
const NEVER = /^\/(auth\/|me\/access)/
const WAIT_MS = 20_000
/** With the connection known to be down and an answer at hand. */
const SHORT_WAIT_MS = 4_000
const FILE_WAIT_MS = 120_000

/** @type {Map<string, { data: unknown, at: number }>} */
const held = new Map()
/** Counts the emptyings: an answer asked for before one is not kept after it. */
let round = 0
const alsoForget = new Set()

/** Whoever keeps something of the answers empties it at the same time. */
export const onForget = (fn) => alsoForget.add(fn)

export function forgetAnswers() {
  held.clear()
  round += 1
  connection.reset()
  alsoForget.forEach((fn) => fn())
}
export const heldCount = () => held.size

function hold(key, data) {
  held.delete(key)
  held.set(key, { data, at: Date.now() })
  if (held.size > MOST) held.delete(held.keys().next().value)
}

const isFile = (config) => config.responseType === 'blob'

function waitFor(config, key) {
  if (isFile(config)) return FILE_WAIT_MS
  return connection.get().trouble && held.has(key) ? SHORT_WAIT_MS : WAIT_MS
}

/** 'offline', 'silent', or null for an answer UEP explains. */
export function troubleOf(error) {
  if (error?.response) return error.response.status >= 500 ? 'silent' : null
  return ['ECONNABORTED', 'ETIMEDOUT'].includes(error?.code) ? 'silent' : 'offline'
}

function keep(response) {
  const asked = response.config?.asked
  if (asked) {
    connection.answered(asked.key)
    if (asked.round === round) hold(asked.key, response.data)
  }
  return response
}

function recall(error) {
  const asked = error.config?.asked
  if (!asked || isCancel(error) || asked.round !== round) return Promise.reject(error)
  const known = held.get(asked.key), trouble = troubleOf(error)
  if (!trouble) {
    connection.answered(asked.key)
    if (error.response.status === 403) held.delete(asked.key)
    return Promise.reject(error)
  }
  connection.failed(asked.key, trouble, known?.at)
  if (error.response || !known) return Promise.reject(error)
  return { data: known.data, status: 200, statusText: 'Held', headers: {}, config: error.config }
}

/** Puts the memory beside an axios client. On a computer it does nothing. */
export function holdAnswers(api) {
  api.interceptors.request.use((config) => {
    if ((config.method ?? 'get').toLowerCase() !== 'get' || !isPhone()) return config
    const key = api.getUri(config)
    config.timeout ||= waitFor(config, key)
    if (!isFile(config) && !NEVER.test(config.url)) config.asked = { key, round }
    return config
  })
  api.interceptors.response.use(keep, recall)
}
